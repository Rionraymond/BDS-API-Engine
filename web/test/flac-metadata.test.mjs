import test from "node:test";
import assert from "node:assert/strict";
import { parseFlacMetadata } from "../src/flac.js";

function u24(value) { return [(value >>> 16) & 255, (value >>> 8) & 255, value & 255]; }
function makeFlac({ rate=48_000, channels=2, depth=24, samples=100, comments=[] }={}) {
  const info = new Uint8Array(34);
  const view = new DataView(info.buffer);
  const packed = (BigInt(rate) << 44n) | (BigInt(channels-1) << 41n) |
    (BigInt(depth-1) << 36n) | BigInt(samples);
  view.setUint32(10, Number((packed >> 32n) & 0xffffffffn), false);
  view.setUint32(14, Number(packed & 0xffffffffn), false);
  const enc = new TextEncoder();
  const vendor = enc.encode("test");
  const commentBytes = comments.map(x => enc.encode(x));
  const size = 4 + vendor.length + 4 + commentBytes.reduce((n,x)=>n+4+x.length,0);
  const block = new Uint8Array(size);
  const dv = new DataView(block.buffer);
  let p=0; dv.setUint32(p,vendor.length,true); p+=4; block.set(vendor,p); p+=vendor.length;
  dv.setUint32(p,commentBytes.length,true); p+=4;
  for (const item of commentBytes) { dv.setUint32(p,item.length,true); p+=4; block.set(item,p); p+=item.length; }
  const out = [0x66,0x4c,0x61,0x43, 0x00, ...u24(34), ...info, 0x84, ...u24(size), ...block];
  return new Uint8Array(out);
}
test("parses FLAC STREAMINFO and common Vorbis comments", () => {
  const parsed = parseFlacMetadata(makeFlac({comments:["TITLE=Demo","ARTIST=Artist","TRACKNUMBER=03","GENRE=Ambient"]}));
  assert.equal(parsed.streamInfo.sample_rate, 48_000);
  assert.equal(parsed.streamInfo.channels, 2);
  assert.equal(parsed.streamInfo.bit_depth, 24);
  assert.equal(parsed.streamInfo.total_samples, 100);
  assert.equal(parsed.metadata.title, "Demo");
  assert.equal(parsed.metadata.artist, "Artist");
  assert.equal(parsed.metadata.track_number, "03");
  assert.equal(parsed.metadata.genre, "Ambient");
});
test("rejects non-FLAC input and invalid STREAMINFO geometry", () => {
  assert.throws(() => parseFlacMetadata(new Uint8Array([1,2,3,4])), /Expected native FLAC/);
  assert.throws(() => parseFlacMetadata(makeFlac({samples:0})), /STREAMINFO is missing or invalid/);
});
test("preserves repeated Vorbis comments", () => {
  const parsed = parseFlacMetadata(makeFlac({comments:["ARTIST=A","ARTIST=B"]}));
  assert.deepEqual(parsed.metadata.artist, "A");
  assert.deepEqual(parsed.metadata.flac_tags.ARTIST, ["A","B"]);
});
