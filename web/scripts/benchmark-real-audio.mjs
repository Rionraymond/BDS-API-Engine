import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { FLACDecoder } from "@wasm-audio-decoders/flac";
import init, { WasmBdsStreamEncoder, WasmBdsBlockDecoder } from "../pkg/bds_core.js";
import { parseFlacMetadata, downmixFlacChannels } from "../src/flac.js";
import { patchBdsPrefix } from "../src/output.js";

const args = process.argv.slice(2);
const outputDir = resolve(args[0] || "./bds-real-audio-results");
const inputPaths = args.slice(1).map((path) => resolve(path));
if (!inputPaths.length) throw new Error("Usage: node scripts/benchmark-real-audio.mjs <output-dir> <file1.wav|flac> [more inputs]");
mkdirSync(outputDir, { recursive: true });
await init(new Uint8Array(readFileSync(new URL("../pkg/bds_core_bg.wasm", import.meta.url))));

const FFT_SIZE = 8192;
const ALIGNMENT_FRAMES = 8192;
const SPECTRAL_HOP_FRAMES = FFT_SIZE / 2;
const SPECTRUM_BANDS = [
  { lower: 0.00, upper: 0.25 },
  { lower: 0.25, upper: 0.50 },
  { lower: 0.50, upper: 0.75 },
  { lower: 0.75, upper: 0.95 },
  { lower: 0.95, upper: 1.00 },
];

function fftSpectrum(samples) {
  const n = samples.length;
  const real = new Float64Array(n);
  const imag = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    real[i] = samples[i] * hann;
  }

  let j = 0;
  for (let i = 1; i < n; i += 1) {
    let bit = n >> 1;
    while ((j & bit) !== 0) { j ^= bit; bit >>= 1; }
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
  }

  for (let size = 2; size <= n; size <<= 1) {
    const angle = (-2 * Math.PI) / size;
    const stepReal = Math.cos(angle);
    const stepImag = Math.sin(angle);
    const half = size >> 1;
    for (let base = 0; base < n; base += size) {
      let twiddleReal = 1;
      let twiddleImag = 0;
      for (let k = 0; k < half; k += 1) {
        const even = base + k;
        const odd = even + half;
        const oddReal = real[odd] * twiddleReal - imag[odd] * twiddleImag;
        const oddImag = real[odd] * twiddleImag + imag[odd] * twiddleReal;
        const evenReal = real[even];
        const evenImag = imag[even];
        real[even] = evenReal + oddReal;
        imag[even] = evenImag + oddImag;
        real[odd] = evenReal - oddReal;
        imag[odd] = evenImag - oddImag;
        const nextReal = twiddleReal * stepReal - twiddleImag * stepImag;
        twiddleImag = twiddleReal * stepImag + twiddleImag * stepReal;
        twiddleReal = nextReal;
      }
    }
  }
  return { real: real.subarray(0, n / 2 + 1), imag: imag.subarray(0, n / 2 + 1) };
}

function createBandTotals() {
  return SPECTRUM_BANDS.map(() => ({
    sourcePower: new Float64Array(FFT_SIZE / 2 + 1),
    decodedPower: new Float64Array(FFT_SIZE / 2 + 1),
    crossReal: new Float64Array(FFT_SIZE / 2 + 1),
    crossImag: new Float64Array(FFT_SIZE / 2 + 1),
    eligible: new Uint8Array(FFT_SIZE / 2 + 1),
  }));
}

function addSpectralBands(source, decoded, totals) {
  const x = fftSpectrum(source);
  const y = fftSpectrum(decoded);
  let maxSourcePower = 0;
  for (let k = 1; k < x.real.length; k += 1) {
    maxSourcePower = Math.max(maxSourcePower, x.real[k] ** 2 + x.imag[k] ** 2);
  }
  // Ignore bins below -100 dB of the strongest source bin in this window.
  const sourceFloor = maxSourcePower * 1e-10;
  for (let k = 1; k < x.real.length; k += 1) {
    const sourcePower = x.real[k] ** 2 + x.imag[k] ** 2;
    if (sourcePower < sourceFloor) continue;
    const decodedPower = y.real[k] ** 2 + y.imag[k] ** 2;
    const fractionOfNyquist = (2 * k) / FFT_SIZE;
    const band = SPECTRUM_BANDS.findIndex((item) =>
      fractionOfNyquist >= item.lower && fractionOfNyquist < item.upper);
    if (band < 0) continue;
    const item = totals[band];
    item.sourcePower[k] += sourcePower;
    item.decodedPower[k] += decodedPower;
    item.crossReal[k] += x.real[k] * y.real[k] + x.imag[k] * y.imag[k];
    item.crossImag[k] += x.imag[k] * y.real[k] - x.real[k] * y.imag[k];
    item.eligible[k] = 1;
  }
}

function summarizeBand(item) {
  let sourcePower = 0, decodedPower = 0, coherentOutputPower = 0, measuredBins = 0;
  const firstBin = 1;
  for (let k = firstBin; k < item.sourcePower.length; k += 1) {
    if (!item.eligible[k] || !(item.sourcePower[k] > 0)) continue;
    const source = item.sourcePower[k];
    const decoded = item.decodedPower[k];
    const crossPower = item.crossReal[k] ** 2 + item.crossImag[k] ** 2;
    sourcePower += source;
    decodedPower += decoded;
    coherentOutputPower += crossPower / source;
    measuredBins += 1;
  }
  if (!(sourcePower > 0) || measuredBins === 0) {
    return {
      transfer_gain_db: null, coherence: null, uncorrelated_noise_to_source_db: null,
      source_energy: sourcePower, decoded_energy: decodedPower, measured_bins: measuredBins,
      coherent_output_energy: 0, residual_noise_energy: decodedPower,
    };
  }
  const residualNoisePower = Math.max(0, decodedPower - coherentOutputPower);
  const coherence = decodedPower > 0
    ? Math.max(0, Math.min(1, coherentOutputPower / decodedPower))
    : null;
  return {
    transfer_gain_db: ratioDb(coherentOutputPower, sourcePower),
    coherence,
    uncorrelated_noise_to_source_db: ratioDb(residualNoisePower, sourcePower),
    source_energy: sourcePower,
    decoded_energy: decodedPower,
    measured_bins: measuredBins,
    coherent_output_energy: coherentOutputPower,
    residual_noise_energy: residualNoisePower,
  };
}

function ratioDb(numerator, denominator) {
  if (!(denominator > 0)) return null;
  return 10 * Math.log10(Math.max(numerator, 1e-300) / denominator);
}

function parseWavePcm(input, fileName) {
  if (input.toString("ascii", 0, 4) !== "RIFF"
      || input.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("Invalid RIFF/WAVE file: " + fileName);
  }
  let offset = 12;
  let format = null;
  let dataOffset = -1;
  let dataBytes = 0;
  while (offset + 8 <= input.length) {
    const tag = input.toString("ascii", offset, offset + 4);
    const size = input.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (body + size > input.length) throw new Error("Truncated WAV chunk: " + tag);
    if (tag === "fmt ") {
      if (size < 16) throw new Error("WAV fmt chunk is too short.");
      format = {
        audioFormat: input.readUInt16LE(body),
        channels: input.readUInt16LE(body + 2),
        sampleRate: input.readUInt32LE(body + 4),
        blockAlign: input.readUInt16LE(body + 12),
        bitDepth: input.readUInt16LE(body + 14),
      };
    } else if (tag === "data") {
      dataOffset = body;
      dataBytes = size;
    }
    offset = body + size + (size & 1);
  }
  if (!format || dataOffset < 0) throw new Error("WAV is missing fmt or data chunk.");
  if (format.audioFormat !== 1 || ![1, 2].includes(format.channels)
      || ![16, 24].includes(format.bitDepth)
      || format.sampleRate < 1
      || format.blockAlign !== format.channels * (format.bitDepth / 8)
      || dataBytes % format.blockAlign !== 0) {
    throw new Error("Unsupported or inconsistent PCM WAV layout: " + fileName);
  }
  const frames = dataBytes / format.blockAlign;
  if (!Number.isSafeInteger(frames) || frames < 1) throw new Error("Invalid WAV frame count.");
  return { ...format, dataOffset, dataBytes, frames };
}

function decodeWaveBlock(input, format, startFrame, frameCount) {
  const left = new Float64Array(frameCount);
  const right = new Float64Array(frameCount);
  const bytesPerSample = format.bitDepth / 8;
  for (let i = 0; i < frameCount; i += 1) {
    const frameOffset = format.dataOffset + (startFrame + i) * format.blockAlign;
    const leftRaw = format.bitDepth === 16
      ? input.readInt16LE(frameOffset)
      : input.readIntLE(frameOffset, 3);
    const rightRaw = format.channels === 1
      ? leftRaw
      : format.bitDepth === 16
        ? input.readInt16LE(frameOffset + bytesPerSample)
        : input.readIntLE(frameOffset + bytesPerSample, 3);
    const scale = format.bitDepth === 16 ? 32768 : 8_388_608;
    left[i] = leftRaw / scale;
    right[i] = rightRaw / scale;
  }
  return { left, right };
}

function createQualityAccumulator(sourceBlocks, sampleRate, coherentToneBin = null) {
  let blockIndex = 0, offset = 0, frames = 0;
  let signal = 0, error = 0, peakError = 0, decodedPeak = 0;
  let decodedOverFullScaleSamples = 0;
  let sourceSumLeft = 0, sourceSumRight = 0;
  let decodedSumLeft = 0, decodedSumRight = 0;

  const coherentTone = Number.isInteger(coherentToneBin) ? {
    bin: coherentToneBin, sourceReal: 0, sourceImag: 0,
    decodedReal: 0, decodedImag: 0,
  } : null;
  const alignment = {
    sourceLeft: new Float64Array(ALIGNMENT_FRAMES),
    sourceRight: new Float64Array(ALIGNMENT_FRAMES),
    decodedLeft: new Float64Array(ALIGNMENT_FRAMES),
    decodedRight: new Float64Array(ALIGNMENT_FRAMES),
  };
  const spectral = {
    sourceLeft: new Float64Array(FFT_SIZE),
    sourceRight: new Float64Array(FFT_SIZE),
    decodedLeft: new Float64Array(FFT_SIZE),
    decodedRight: new Float64Array(FFT_SIZE),
    sourceLeftBands: createBandTotals(),
    sourceRightBands: createBandTotals(),
    windows: 0,
    nextStart: 0,
  };

  function add(interleaved) {
    if (interleaved.length % 2) throw new Error("Decoder returned an incomplete stereo frame.");
    for (let i = 0; i < interleaved.length; i += 2) {
      while (blockIndex < sourceBlocks.length && offset >= sourceBlocks[blockIndex].left.length) {
        blockIndex++; offset = 0;
      }
      if (blockIndex >= sourceBlocks.length) throw new Error("Decoder emitted more frames than the FLAC source.");
      const block = sourceBlocks[blockIndex];
      const sourceLeft = block.left[offset];
      const sourceRight = block.right[offset];
      const decodedLeft = interleaved[i];
      const decodedRight = interleaved[i + 1];
      const errorLeft = sourceLeft - decodedLeft;
      const errorRight = sourceRight - decodedRight;
      signal += sourceLeft * sourceLeft + sourceRight * sourceRight;
      error += errorLeft * errorLeft + errorRight * errorRight;
      peakError = Math.max(peakError, Math.abs(errorLeft), Math.abs(errorRight));
      decodedPeak = Math.max(decodedPeak, Math.abs(decodedLeft), Math.abs(decodedRight));
      if (Math.abs(decodedLeft) > 1) decodedOverFullScaleSamples += 1;
      if (Math.abs(decodedRight) > 1) decodedOverFullScaleSamples += 1;
      if (coherentTone) {
        const angle = 2 * Math.PI * coherentTone.bin * frames / FFT_SIZE;
        const cosine = Math.cos(angle), sine = Math.sin(angle);
        coherentTone.sourceReal += sourceLeft * cosine;
        coherentTone.sourceImag += sourceLeft * sine;
        coherentTone.decodedReal += decodedLeft * cosine;
        coherentTone.decodedImag += decodedLeft * sine;
      }
      sourceSumLeft += sourceLeft;
      sourceSumRight += sourceRight;
      decodedSumLeft += decodedLeft;
      decodedSumRight += decodedRight;

      if (frames < ALIGNMENT_FRAMES) {
        alignment.sourceLeft[frames] = sourceLeft;
        alignment.sourceRight[frames] = sourceRight;
        alignment.decodedLeft[frames] = decodedLeft;
        alignment.decodedRight[frames] = decodedRight;
      }

      const spectralIndex = frames - spectral.nextStart;
      if (spectralIndex >= 0 && spectralIndex < FFT_SIZE) {
        spectral.sourceLeft[spectralIndex] = sourceLeft;
        spectral.sourceRight[spectralIndex] = sourceRight;
        spectral.decodedLeft[spectralIndex] = decodedLeft;
        spectral.decodedRight[spectralIndex] = decodedRight;
        if (spectralIndex === FFT_SIZE - 1) {
          addSpectralBands(spectral.sourceLeft, spectral.decodedLeft, spectral.sourceLeftBands);
          addSpectralBands(spectral.sourceRight, spectral.decodedRight, spectral.sourceRightBands);
          spectral.windows += 1;
          spectral.nextStart += SPECTRAL_HOP_FRAMES;
        }
      }

      offset++;
      frames++;
    }
  }

  function finish(expected) {
    if (frames !== expected) throw new Error(`Round-trip frame mismatch: expected ${expected}, got ${frames}`);
    const dcSourceLeft = sourceSumLeft / frames;
    const dcSourceRight = sourceSumRight / frames;
    const dcDecodedLeft = decodedSumLeft / frames;
    const dcDecodedRight = decodedSumRight / frames;
    const alignmentScores = [];
    if (frames >= ALIGNMENT_FRAMES && signal > 0) {
      for (let lag = -4; lag <= 4; lag += 1) {
        const start = Math.max(0, -lag);
        const end = Math.min(ALIGNMENT_FRAMES, ALIGNMENT_FRAMES - lag);
        let windowSignal = 0, windowError = 0;
        for (let i = start; i < end; i += 1) {
          const sourceLeft = alignment.sourceLeft[i];
          const sourceRight = alignment.sourceRight[i];
          const decodedLeft = alignment.decodedLeft[i + lag];
          const decodedRight = alignment.decodedRight[i + lag];
          windowSignal += sourceLeft * sourceLeft + sourceRight * sourceRight;
          windowError += (sourceLeft - decodedLeft) ** 2 + (sourceRight - decodedRight) ** 2;
        }
        alignmentScores.push({
          lag_frames: lag,
          snr_db: windowError === 0 ? null : 10 * Math.log10(windowSignal / windowError),
          error_rms: Math.sqrt(windowError / (Math.max(1, end - start) * 2)),
        });
      }
    }
    const zeroLag = alignmentScores.find(item => item.lag_frames === 0) || null;
    const bestLag = alignmentScores.filter(item => item.snr_db !== null)
      .sort((a, b) => b.snr_db - a.snr_db)[0] || null;
    const coherentToneResponse = coherentTone && frames === FFT_SIZE ? (() => {
      const sourceAmplitude = 2 * Math.hypot(coherentTone.sourceReal, coherentTone.sourceImag) / frames;
      const decodedAmplitude = 2 * Math.hypot(coherentTone.decodedReal, coherentTone.decodedImag) / frames;
      const sourcePhase = Math.atan2(coherentTone.sourceImag, coherentTone.sourceReal);
      const decodedPhase = Math.atan2(coherentTone.decodedImag, coherentTone.decodedReal);
      const phaseRadians = Math.atan2(Math.sin(decodedPhase - sourcePhase), Math.cos(decodedPhase - sourcePhase));
      return {
        bin: coherentTone.bin,
        frequency_hz: coherentTone.bin * sampleRate / FFT_SIZE,
        source_amplitude: sourceAmplitude,
        decoded_amplitude: decodedAmplitude,
        gain_db: sourceAmplitude > 0 && decodedAmplitude > 0 ? 20 * Math.log10(decodedAmplitude / sourceAmplitude) : null,
        phase_degrees: phaseRadians * 180 / Math.PI,
        method: "single-bin complex sinusoidal projection over exactly 8192 coherent frames",
      };
    })() : null;
    const frequencyBands = SPECTRUM_BANDS.map((band, index) => {
      const left = summarizeBand(spectral.sourceLeftBands[index]);
      const right = summarizeBand(spectral.sourceRightBands[index]);
      const rightBands = spectral.sourceRightBands[index];
      const leftBands = spectral.sourceLeftBands[index];
      const combined = {
        source_energy: left.source_energy + right.source_energy,
        decoded_energy: left.decoded_energy + right.decoded_energy,
        coherent_output_energy: left.coherent_output_energy + right.coherent_output_energy,
        residual_noise_energy: left.residual_noise_energy + right.residual_noise_energy,
        measured_bins: left.measured_bins + right.measured_bins,
      };
      combined.transfer_gain_db = ratioDb(
        combined.coherent_output_energy, combined.source_energy,
      );
      combined.coherence = combined.decoded_energy > 0
        ? Math.max(0, Math.min(1, combined.coherent_output_energy / combined.decoded_energy))
        : null;
      combined.uncorrelated_noise_to_source_db = ratioDb(
        combined.residual_noise_energy, combined.source_energy,
      );
      return {
        lower_nyquist_fraction: band.lower,
        upper_nyquist_fraction: band.upper,
        left_gain_db: left.transfer_gain_db,
        right_gain_db: right.transfer_gain_db,
        combined_gain_db: combined.transfer_gain_db,
        left_coherence: left.coherence,
        right_coherence: right.coherence,
        combined_coherence: combined.coherence,
        left_noise_to_source_db: left.uncorrelated_noise_to_source_db,
        right_noise_to_source_db: right.uncorrelated_noise_to_source_db,
        combined_noise_to_source_db: combined.uncorrelated_noise_to_source_db,
        measured_bins: combined.measured_bins,
        source_energy: combined.source_energy,
        decoded_energy: combined.decoded_energy,
      };
    });
    return {
      frames,
      snr_db: error === 0 ? null : 10 * Math.log10(signal / error),
      error_rms: Math.sqrt(error / (frames * 2)),
      error_peak: peakError,
      decoded_peak: decodedPeak,
      decoded_over_full_scale_samples: decodedOverFullScaleSamples,
      decoded_over_full_scale_peak: Math.max(0, decodedPeak - 1),
      coherent_tone_response: coherentToneResponse,
      dc_offset: {
        source_left_ppm: dcSourceLeft * 1e6,
        source_right_ppm: dcSourceRight * 1e6,
        decoded_left_ppm: dcDecodedLeft * 1e6,
        decoded_right_ppm: dcDecodedRight * 1e6,
        added_left_ppm: (dcDecodedLeft - dcSourceLeft) * 1e6,
        added_right_ppm: (dcDecodedRight - dcSourceRight) * 1e6,
      },
      alignment_diagnostic: {
        method: "first 8192 stereo frames; integer lag scan from -4 to +4 frames",
        zero_lag_snr_db: zeroLag?.snr_db ?? null,
        best_lag_frames: bestLag?.lag_frames ?? null,
        best_lag_snr_db: bestLag?.snr_db ?? null,
        best_lag_error_rms: bestLag?.error_rms ?? null,
        best_lag_snr_improvement_db: zeroLag && bestLag
          ? bestLag.snr_db - zeroLag.snr_db : null,
      },
      frequency_response: {
        method: "Welch cross-spectrum; 8192-frame Hann windows, 50% overlap; per-frequency-bin coherence and residual noise; bins below -100 dB source peak omitted",
        nyquist_hz: sampleRate / 2,
        windows: spectral.windows,
        bands: frequencyBands,
      },
    };
  }
  return { add, finish };
}

async function benchmark(path) {
  const input = readFileSync(path);
  const isWave = /\.wav$/i.test(path);
  let parsed = null;
  let wave = null;
  let rate, frames, sourceBitDepth, channelsIn, sourceMetadata;
  if (isWave) {
    wave = parseWavePcm(input, basename(path));
    rate = wave.sampleRate;
    frames = wave.frames;
    sourceBitDepth = wave.bitDepth;
    channelsIn = wave.channels;
    sourceMetadata = {};
  } else {
    parsed = parseFlacMetadata(new Uint8Array(input));
    rate = parsed.streamInfo.sample_rate;
    frames = Number(parsed.streamInfo.total_samples);
    sourceBitDepth = parsed.streamInfo.bit_depth;
    channelsIn = parsed.streamInfo.channels;
    sourceMetadata = parsed.metadata;
  }
  if (!Number.isSafeInteger(frames) || frames <= 0) {
    throw new Error("Invalid source frame count: " + basename(path));
  }
  const bitDepth = sourceBitDepth <= 16 ? 16 : 24;
  const profile = "BDS16", osr = 128;
  const flac = isWave ? null : new FLACDecoder();
  if (flac) await flac.ready;
  const encoder = new WasmBdsStreamEncoder(profile, rate, bitDepth, BigInt(frames), JSON.stringify({
    ...sourceMetadata,
    source: { file_name: basename(path), container: isWave ? "WAV" : parsed.sourceContainer,
      sample_rate_hz: rate, bit_depth: sourceBitDepth, channels: channelsIn, total_samples: frames },
    benchmark: { kind: isWave ? "synthetic-pcm-fixture" : "local-real-audio",
      profile, osr, normalization: "none" },
  }));
  const outputPath = join(outputDir, basename(path).replace(/\.(flac|fla|wav)$/i, "") + ".BDS16.bds");
  if (existsSync(outputPath)) rmSync(outputPath);
  const prefix = encoder.prefix();
  appendFileSync(outputPath, prefix);
  const sourceBlocks = [];
  let decodedFrames = 0, inputPeak = 0;
  try {
    if (isWave) {
      for (let start = 0; start < frames; start += 4096) {
        const count = Math.min(4096, frames - start);
        const stereo = decodeWaveBlock(input, wave, start, count);
        sourceBlocks.push({ left: stereo.left.slice(), right: stereo.right.slice() });
        for (let i = 0; i < count; i += 1) {
          inputPeak = Math.max(inputPeak, Math.abs(stereo.left[i]), Math.abs(stereo.right[i]));
        }
        const payload = encoder.process(stereo.left, stereo.right);
        if (payload.byteLength) appendFileSync(outputPath, payload);
        decodedFrames += count;
      }
    } else {
      for (let offset = 0; offset < input.length; offset += 4096) {
        const result = await flac.decode(input.subarray(offset, Math.min(input.length, offset + 4096)));
        if (result?.errors?.length) throw new Error("FLAC decode errors: " + JSON.stringify(result.errors));
        const count = Number(result?.samplesDecoded || 0);
        if (!count) continue;
        const stereo = downmixFlacChannels(result.channelData);
        sourceBlocks.push({ left: stereo.left.slice(), right: stereo.right.slice() });
        for (let i = 0; i < count; i += 1) {
          inputPeak = Math.max(inputPeak, Math.abs(stereo.left[i]), Math.abs(stereo.right[i]));
        }
        const payload = encoder.process(stereo.left, stereo.right);
        if (payload.byteLength) appendFileSync(outputPath, payload);
        decodedFrames += count;
      }
      const tail = await flac.flush();
      if (tail?.errors?.length) throw new Error("FLAC flush errors: " + JSON.stringify(tail.errors));
      if (tail?.samplesDecoded) {
        const stereo = downmixFlacChannels(tail.channelData);
        sourceBlocks.push({ left: stereo.left.slice(), right: stereo.right.slice() });
        for (let i = 0; i < stereo.left.length; i += 1) {
          inputPeak = Math.max(inputPeak, Math.abs(stereo.left[i]), Math.abs(stereo.right[i]));
        }
        const payload = encoder.process(stereo.left, stereo.right);
        if (payload.byteLength) appendFileSync(outputPath, payload);
        decodedFrames += stereo.left.length;
      }
    }
    if (decodedFrames !== frames) {
      throw new Error(`Source frame mismatch: expected \${frames}, got \${decodedFrames}`);
    }
    // Include the final DSP drain in the encoder telemetry.
    const dspTail = encoder.flush_dsp();
    if (dspTail.byteLength) appendFileSync(outputPath, dspTail);
    const stats = JSON.parse(encoder.stats_json());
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
      if (readSync(readFd, metadata, 0, metadataSize, 44) !== metadataSize) {
        throw new Error("Truncated BDS1 metadata.");
      }
      bdsDecoder = new WasmBdsBlockDecoder(new Uint8Array(header), new Uint8Array(metadata));
      const coherentMatch = basename(path).match(/^coherent-tone-bin-(\d+)-amp-(\d+)\.wav$/i);
      const coherentToneBin = coherentMatch ? Number(coherentMatch[1]) : null;
      const quality = createQualityAccumulator(sourceBlocks, rate, coherentToneBin);
      const fileSize = (await import("node:fs")).statSync(outputPath).size;
      const payloadStart = 44 + metadataSize;
      const chunk = Buffer.alloc(64 * 1024);
      let position = payloadStart;
      while (position < fileSize) {
        const count = readSync(readFd, chunk, 0, Math.min(chunk.length, fileSize - position), position);
        if (!count) throw new Error("Unexpected EOF in BDS1 payload.");
        quality.add(bdsDecoder.process_payload_chunk(new Uint8Array(
          chunk.buffer, chunk.byteOffset, count,
        )));
        position += count;
      }
      quality.add(bdsDecoder.finish());
      const roundTrip = quality.finish(frames);
      return {
        file: basename(path), source_rate_hz: rate, source_bit_depth: sourceBitDepth,
        channels_in: channelsIn, output_bit_depth: bitDepth, profile, osr,
        frames_in: frames, frames_source_decoded: decodedFrames, input_peak_linear: inputPeak,
        bds_file_bytes: fileSize, encoder_stats: stats, round_trip: roundTrip,
      };
    } finally {
      bdsDecoder?.free?.();
      closeSync(readFd);
    }
  } finally {
    flac?.free?.();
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
  "overloads L/R:", result.encoder_stats.left.overload_count, result.encoder_stats.right.overload_count,
  "state peaks L/R:",
  result.encoder_stats.left.peak_state_1, result.encoder_stats.left.peak_state_2,
  result.encoder_stats.right.peak_state_1, result.encoder_stats.right.peak_state_2);
