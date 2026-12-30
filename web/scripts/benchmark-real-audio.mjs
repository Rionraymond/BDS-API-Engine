import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, writeSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { FLACDecoder } from "@wasm-audio-decoders/flac";
import init, { WasmBdsStreamEncoder, WasmBdsBlockDecoder } from "../pkg/bds_core.js";
import { parseFlacMetadata, downmixFlacChannels } from "../src/flac.js";
import { patchBdsPrefix } from "../src/output.js";

const args = process.argv.slice(2);
const outputDir = resolve(args[0] || "./bds-real-audio-results");
const inputPaths = args.slice(1).length ? args.slice(1).map(resolve) : [];
if (!inputPaths.length) {
  throw new Error("Usage: node scripts/benchmark-real-audio.mjs <output-dir> <file1.flac> [file2.flac ...]");
}
mkdirSync(outputDir, { recursive: true });
await init(new Uint8Array(readFileSync(new URL("../pkg/bds_core_bg.wasm", import.meta.url))));

function metrics(sourceL, sourceR, decodedL, decodedR) {
  if (sourceL.length !== decodedL.length || sourceR.length !== decodedR.length) {
    throw new Error("Round-trip frame count mismatch.");
  }
  let signal = 0, error = 0, peak = 0, maxAbs = 0;
  for (let i = 0; i < sourceL.length; i++) {
    for (const [s, d] of [[sourceL[i], decodedL[i]], [sourceR[i], decodedR[i]]]) {
      const e = s - d;
      signal += s * s;
      error += e * e;
      peak = Math.max(peak, Math.abs(e));
      maxAbs = Math.max(maxAbs, Math.abs(d));
    }
  }
  return {
    frames: sourceL.length,
    snr_db: error === 0 ? null : 10 * Math.log10(signal / error),
    error_rms: Math.sqrt(error / (sourceL.length * 2)),
    error_peak: peak,
    decoded_peak: maxAbs,
  };
}

async function benchmark(path) {
  const input = new Uint8Array(readFileSync(path));
  const parsed = parseFlacMetadata(input);
  const rate = parsed.streamInfo.sample_rate;
  const frames = Number(parsed.streamInfo.total_samples);
  if (!Number.isSafeInteger(frames) || frames <= 0) {
    throw new Error("A valid STREAMINFO total_samples value is required: " + basename(path));
  }
  const bitDepth = parsed.streamInfo.bit_depth <= 16 ? 16 : 24;
  const profile = "BDS16";
  const osr = 128;
  const decoder = new FLACDecoder();
  await decoder.ready;
  const encoder = new WasmBdsStreamEncoder(profile, rate, bitDepth, BigInt(frames), JSON.stringify({
    ...parsed.metadata,
    source: {
      file_name: basename(path),
      container: parsed.sourceContainer,
      sample_rate_hz: rate,
      bit_depth: parsed.streamInfo.bit_depth,
      channels: parsed.streamInfo.channels,
      total_samples: frames,
    },
    benchmark: { kind: "local-real-audio", profile, osr, normalization: "none" },
  }));
  const outputPath = join(outputDir, basename(path).replace(/\\.(flac|fla)$/i, "") + ".BDS16.bds");
  if (existsSync(outputPath)) rmSync(outputPath);
  const prefix = encoder.prefix();
  appendFileSync(outputPath, prefix);
  const sourceL = [], sourceR = [];
  let decodedFrames = 0;
  let maxInputAbs = 0;
  const consume = (result) => {
    if (!result) return;
    if (result.errors?.length) throw new Error("FLAC decode errors: " + JSON.stringify(result.errors));
    const count = Number(result.samplesDecoded || 0);
    if (!count) return;
    const stereo = downmixFlacChannels(result.channelData);
    for (let i = 0; i < count; i++) {
      sourceL.push(stereo.left[i]);
      sourceR.push(stereo.right[i]);
      maxInputAbs = Math.max(maxInputAbs, Math.abs(stereo.left[i]), Math.abs(stereo.right[i]));
    }
    const payload = encoder.process(stereo.left, stereo.right);
    if (payload.byteLength) appendFileSync(outputPath, payload);
    decodedFrames += count;
  };
  try {
    for (let offset = 0; offset < input.length; offset += 4096) {
      consume(await decoder.decode(input.subarray(offset, Math.min(input.length, offset + 4096))));
    }
    consume(await decoder.flush());
    if (decodedFrames !== frames) throw new Error(`FLAC frame count mismatch: expected ${frames}, got ${decodedFrames}`);
    const stats = JSON.parse(encoder.stats_json());
    const dspTail = encoder.flush_dsp();
    if (dspTail.byteLength) appendFileSync(outputPath, dspTail);
    const finalParts = encoder.finalize();
    const finalTail = patchBdsPrefix(prefix, finalParts);
    if (finalTail.byteLength) appendFileSync(outputPath, finalTail);
    const fd = openSync(outputPath, "r+");
    try { writeSync(fd, finalParts.subarray(0, 44), 0, 44, 0); } finally { closeSync(fd); }

    const bds = new Uint8Array(readFileSync(outputPath));
    const view = new DataView(bds.buffer, bds.byteOffset, bds.byteLength);
    const metadataBytes = view.getUint32(40, true);
    const payloadOffset = 44 + metadataBytes;
    const bdsDecoder = new WasmBdsBlockDecoder(bds.subarray(0, 44), bds.subarray(44, payloadOffset));
    const outL = [], outR = [];
    const collect = (interleaved) => {
      if (interleaved.length % 2) throw new Error("Decoder returned an incomplete stereo frame.");
      for (let i = 0; i < interleaved.length; i += 2) {
        outL.push(interleaved[i]);
        outR.push(interleaved[i + 1]);
      }
    };
    for (let offset = payloadOffset; offset < bds.length; offset += 64 * 1024) {
      collect(bdsDecoder.process_payload_chunk(bds.subarray(offset, Math.min(bds.length, offset + 64 * 1024))));
    }
    collect(bdsDecoder.finish());
    const quality = metrics(sourceL, sourceR, outL, outR);
    const report = {
      file: basename(path), source_rate_hz: rate, source_bit_depth: parsed.streamInfo.bit_depth,
      channels_in: parsed.streamInfo.channels, output_bit_depth: bitDepth, profile, osr,
      frames_in: frames, frames_flac_decoded: decodedFrames,
      input_peak_linear: maxInputAbs, bds_file_bytes: bds.length,
      encoder_stats: stats, round_trip: quality,
    };
    bdsDecoder.free?.();
    decoder.free?.();
    encoder.free?.();
    return report;
  } catch (error) {
    decoder.free?.();
    encoder.free?.();
    throw error;
  }
}

const reports = [];
for (const path of inputPaths) {
  console.log("Benchmarking", basename(path));
  reports.push(await benchmark(path));
}
const reportPath = join(outputDir, "BDS16-real-audio-benchmark.json");
const { writeFileSync } = await import("node:fs");
writeFileSync(reportPath, JSON.stringify({
  generated_at: new Date().toISOString(),
  profile: "BDS16", osr: 128,
  note: "Local-only benchmark. Source audio is not copied to the repository.",
  results: reports,
}, null, 2));
console.log("Report:", reportPath);
for (const item of reports) {
  console.log(item.file, JSON.stringify(item.round_trip), "overloads L/R:",
    item.encoder_stats.left.overload_count, item.encoder_stats.right.overload_count);
}
