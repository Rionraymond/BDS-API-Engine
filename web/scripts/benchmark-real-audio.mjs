import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { FLACDecoder } from "@wasm-audio-decoders/flac";
import init, { WasmBdsStreamEncoder, WasmBdsBlockDecoder } from "../pkg/bds_core.js";
import { parseFlacMetadata, downmixFlacChannels } from "../src/flac.js";
import { patchBdsPrefix } from "../src/output.js";

const args = process.argv.slice(2);
const outputDir = resolve(args[0] || "./bds-real-audio-results");
const inputPaths = args.slice(1).map((path) => resolve(path));
if (!inputPaths.length) throw new Error("Usage: node scripts/benchmark-real-audio.mjs <output-dir> <file1.flac> [file2.flac ...]");
mkdirSync(outputDir, { recursive: true });
await init(new Uint8Array(readFileSync(new URL("../pkg/bds_core_bg.wasm", import.meta.url))));

function createQualityAccumulator(sourceBlocks) {
  let blockIndex = 0, offset = 0, frames = 0, signal = 0, error = 0, peakError = 0, decodedPeak = 0;
  function add(interleaved) {
    if (interleaved.length % 2) throw new Error("Decoder returned an incomplete stereo frame.");
    for (let i = 0; i < interleaved.length; i += 2) {
      while (blockIndex < sourceBlocks.length && offset >= sourceBlocks[blockIndex].left.length) {
        blockIndex++; offset = 0;
      }
      if (blockIndex >= sourceBlocks.length) throw new Error("Decoder emitted more frames than the FLAC source.");
      const block = sourceBlocks[blockIndex];
      for (const [s, d] of [[block.left[offset], interleaved[i]], [block.right[offset], interleaved[i + 1]]]) {
        const e = s - d; signal += s * s; error += e * e;
        peakError = Math.max(peakError, Math.abs(e));
        decodedPeak = Math.max(decodedPeak, Math.abs(d));
      }
      offset++; frames++;
    }
  }
  function finish(expected) {
    if (frames !== expected) throw new Error(`Round-trip frame mismatch: expected ${expected}, got ${frames}`);
    return { frames, snr_db: error === 0 ? null : 10 * Math.log10(signal / error),
      error_rms: Math.sqrt(error / (frames * 2)), error_peak: peakError, decoded_peak: decodedPeak };
  }
  return { add, finish };
}

async function benchmark(path) {
  const input = new Uint8Array(readFileSync(path));
  const parsed = parseFlacMetadata(input);
  const rate = parsed.streamInfo.sample_rate;
  const frames = Number(parsed.streamInfo.total_samples);
  if (!Number.isSafeInteger(frames) || frames <= 0) throw new Error("Invalid FLAC STREAMINFO total_samples: " + basename(path));
  const bitDepth = parsed.streamInfo.bit_depth <= 16 ? 16 : 24;
  const profile = "BDS16", osr = 128;
  const flac = new FLACDecoder();
  await flac.ready;
  const encoder = new WasmBdsStreamEncoder(profile, rate, bitDepth, BigInt(frames), JSON.stringify({
    ...parsed.metadata,
    source: { file_name: basename(path), container: parsed.sourceContainer, sample_rate_hz: rate,
      bit_depth: parsed.streamInfo.bit_depth, channels: parsed.streamInfo.channels, total_samples: frames },
    benchmark: { kind: "local-real-audio", profile, osr, normalization: "none" },
  }));
  const outputPath = join(outputDir, basename(path).replace(/\.(flac|fla)$/i, "") + ".BDS16.bds");
  if (existsSync(outputPath)) rmSync(outputPath);
  const prefix = encoder.prefix();
  appendFileSync(outputPath, prefix);
  const sourceBlocks = [];
  let decodedFrames = 0, inputPeak = 0;
  try {
    for (let offset = 0; offset < input.length; offset += 4096) {
      const result = await flac.decode(input.subarray(offset, Math.min(input.length, offset + 4096)));
      if (result?.errors?.length) throw new Error("FLAC decode errors: " + JSON.stringify(result.errors));
      const count = Number(result?.samplesDecoded || 0);
      if (!count) continue;
      const stereo = downmixFlacChannels(result.channelData);
      sourceBlocks.push({ left: stereo.left.slice(), right: stereo.right.slice() });
      for (let i = 0; i < count; i++) inputPeak = Math.max(inputPeak, Math.abs(stereo.left[i]), Math.abs(stereo.right[i]));
      const payload = encoder.process(stereo.left, stereo.right);
      if (payload.byteLength) appendFileSync(outputPath, payload);
      decodedFrames += count;
    }
    const tail = await flac.flush();
    if (tail?.errors?.length) throw new Error("FLAC flush errors: " + JSON.stringify(tail.errors));
    if (tail?.samplesDecoded) {
      const stereo = downmixFlacChannels(tail.channelData);
      sourceBlocks.push({ left: stereo.left.slice(), right: stereo.right.slice() });
      for (let i = 0; i < stereo.left.length; i++) inputPeak = Math.max(inputPeak, Math.abs(stereo.left[i]), Math.abs(stereo.right[i]));
      const payload = encoder.process(stereo.left, stereo.right);
      if (payload.byteLength) appendFileSync(outputPath, payload);
      decodedFrames += stereo.left.length;
    }
    if (decodedFrames !== frames) throw new Error(`FLAC frame mismatch: expected ${frames}, got ${decodedFrames}`);
    const stats = JSON.parse(encoder.stats_json());
    const dspTail = encoder.flush_dsp();
    if (dspTail.byteLength) appendFileSync(outputPath, dspTail);
    const finalParts = encoder.finalize();
    const finalPayloadTail = patchBdsPrefix(prefix, finalParts);
    if (finalPayloadTail.byteLength) appendFileSync(outputPath, finalPayloadTail);
    const fd = openSync(outputPath, "r+");
    try { writeSync(fd, prefix, 0, prefix.length, 0); } finally { closeSync(fd); }

    const readFd = openSync(outputPath, "r");
    let bdsDecoder;
    try {
      const header = Buffer.alloc(44), gotHeader = readSync(readFd, header, 0, 44, 0);
      if (gotHeader !== 44) throw new Error("Truncated BDS1 header after encode.");
      const metadataSize = header.readUInt32LE(40);
      const metadata = Buffer.alloc(metadataSize);
      if (readSync(readFd, metadata, 0, metadataSize, 44) !== metadataSize) throw new Error("Truncated BDS1 metadata.");
      bdsDecoder = new WasmBdsBlockDecoder(new Uint8Array(header), new Uint8Array(metadata));
      const quality = createQualityAccumulator(sourceBlocks);
      const fileSize = (await import("node:fs")).statSync(outputPath).size;
      const payloadStart = 44 + metadataSize;
      const chunk = Buffer.alloc(64 * 1024);
      let position = payloadStart;
      while (position < fileSize) {
        const count = readSync(readFd, chunk, 0, Math.min(chunk.length, fileSize - position), position);
        if (!count) throw new Error("Unexpected EOF in BDS1 payload.");
        quality.add(bdsDecoder.process_payload_chunk(new Uint8Array(chunk.buffer, chunk.byteOffset, count)));
        position += count;
      }
      quality.add(bdsDecoder.finish());
      const roundTrip = quality.finish(frames);
      return { file: basename(path), source_rate_hz: rate, source_bit_depth: parsed.streamInfo.bit_depth,
        channels_in: parsed.streamInfo.channels, output_bit_depth: bitDepth, profile, osr,
        frames_in: frames, frames_flac_decoded: decodedFrames, input_peak_linear: inputPeak,
        bds_file_bytes: fileSize, encoder_stats: stats, round_trip: roundTrip };
    } finally {
      bdsDecoder?.free?.();
      closeSync(readFd);
    }
  } finally {
    flac.free?.();
    encoder.free?.();
  }
}

const results = [];
for (const path of inputPaths) {
  console.log("Benchmarking", basename(path));
  results.push(await benchmark(path));
}
const reportPath = join(outputDir, "BDS16-real-audio-benchmark.json");
writeFileSync(reportPath, JSON.stringify({
  generated_at: new Date().toISOString(), profile: "BDS16", osr: 128,
  note: "Local-only benchmark. Source audio is not copied to the repository.", results,
}, null, 2));
console.log("Report:", reportPath);
for (const result of results) console.log(result.file, JSON.stringify(result.round_trip),
  "overloads L/R:", result.encoder_stats.left.overload_count, result.encoder_stats.right.overload_count);
