import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const outputDir = resolve(process.argv[2] || "/tmp/bds16-benchmark-fixture");
mkdirSync(outputDir, { recursive: true });

function makeWave(filename, sampleRate, channels, seconds, sampleAt) {
  const frames = Math.round(sampleRate * seconds);
  const bitsPerSample = 24;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = channels * bytesPerSample;
  const dataBytes = frames * blockAlign;
  const wav = Buffer.alloc(44 + dataBytes);

  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + dataBytes, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // Integer PCM
  wav.writeUInt16LE(channels, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * blockAlign, 28);
  wav.writeUInt16LE(blockAlign, 32);
  wav.writeUInt16LE(bitsPerSample, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(dataBytes, 40);

  let offset = 44;
  for (let frame = 0; frame < frames; frame += 1) {
    for (let channel = 0; channel < channels; channel += 1) {
      const sample = Math.max(-1, Math.min(1, sampleAt(frame, channel, sampleRate)));
      const quantized = Math.max(-8_388_608, Math.min(8_388_607, Math.round(sample * 8_388_607)));
      wav.writeIntLE(quantized, offset, 3);
      offset += 3;
    }
  }
  writeFileSync(join(outputDir, filename), wav);
  console.log(filename, sampleRate, "Hz", channels, "ch", frames, "frames");
}

makeWave("stereo-tone-48k.wav", 48_000, 2, 4, (frame, channel, rate) =>
  0.2 * Math.sin(2 * Math.PI * (channel === 0 ? 440 : 660) * frame / rate));

let rng = 0x12345678;
let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0;
const pinkFrames = 44_100 * 3;
const pinkSamples = new Float64Array(pinkFrames);
let pinkSum = 0;
for (let frame = 0; frame < pinkFrames; frame += 1) {
  rng = (Math.imul(rng, 1_664_525) + 1_013_904_223) >>> 0;
  const white = (rng / 0x80000000) - 1;
  b0 = 0.99886 * b0 + white * 0.0555179;
  b1 = 0.99332 * b1 + white * 0.0750759;
  b2 = 0.96900 * b2 + white * 0.1538520;
  b3 = 0.86650 * b3 + white * 0.3104856;
  b4 = 0.55 * b4 + white * 0.5329522;
  b5 = -0.7616 * b5 - white * 0.0168980;
  const sample = 0.15 * (b0 + b1 + b2 + b3 + b4 + b5 + white * 0.5362);
  pinkSamples[frame] = sample;
  pinkSum += sample;
}
const pinkMean = pinkSum / pinkFrames;
for (let frame = 0; frame < pinkFrames; frame += 1) pinkSamples[frame] -= pinkMean;
makeWave("pink-noise-mono-44k.wav", 44_100, 1, 3, (frame) => pinkSamples[frame]);

makeWave("hot-multitone-96k.wav", 96_000, 2, 3, (frame, channel, rate) =>
  (channel === 0 ? 0.82 * Math.sin(2 * Math.PI * 997 * frame / rate)
    : 0.78 * Math.sin(2 * Math.PI * 1301 * frame / rate)));

makeWave("near-nyquist-multitone-44k.wav", 44_100, 2, 4, (frame, channel, rate) => {
  const frequencies = channel === 0 ? [18_000, 20_000, 21_500] : [17_500, 19_500, 21_200];
  return frequencies.reduce((sum, frequency) =>
    sum + 0.2 * Math.sin(2 * Math.PI * frequency * frame / rate), 0);
});

makeWave("high-level-near-nyquist-44k.wav", 44_100, 2, 2, (frame, channel, rate) =>
  0.85 * Math.sin(2 * Math.PI * (channel === 0 ? 21_500 : 21_200) * frame / rate));

makeWave("digital-silence-192k.wav", 192_000, 2, 2, () => 0);

makeWave("transient-stereo-48k.wav", 48_000, 2, 3, (frame, channel, rate) => {
  const phase = (frame % rate) / rate;
  const positive = phase < 0.001;
  const negative = phase >= 0.001 && phase < 0.002;
  const polarity = channel === 0 ? 1 : -1;
  return positive ? 0.7 * polarity : negative ? -0.7 * polarity : 0;
});

// Exact 8192-frame coherent tones for direct gain/phase measurement.
const coherentBins = [64, 512, 1024, 2048, 3072, 3500, 3900, 4000, 4090];
for (const bin of coherentBins) {
  for (const amplitude of [0.30, 0.85, 0.98]) {
    const filename = `coherent-tone-bin-${bin}-amp-${Math.round(amplitude * 100)}.wav`;
    makeWave(filename, 44_100, 2, 8192 / 44_100, (frame) =>
      amplitude * Math.sin(2 * Math.PI * bin * frame / 8192));
  }
}
