const MAX_METADATA_BYTES = 1024 * 1024;
const MAX_ARTWORK_BYTES = 700 * 1024;

function readU24BE(view, offset) {
  return (view.getUint8(offset) << 16) | (view.getUint8(offset + 1) << 8) | view.getUint8(offset + 2);
}
function decodeUtf8(bytes) {
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}
function readBlockString(view, bytes, cursor) {
  if (cursor + 4 > bytes.length) throw new Error("Truncated FLAC metadata string length.");
  const size = view.getUint32(cursor, true);
  cursor += 4;
  if (size > bytes.length - cursor) throw new Error("Truncated FLAC metadata string.");
  return { value: decodeUtf8(bytes.subarray(cursor, cursor + size)), next: cursor + size };
}
function parseVorbisComments(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 8) throw new Error("Truncated FLAC Vorbis comment block.");
  let cursor = 0;
  const vendor = readBlockString(view, bytes, cursor);
  cursor = vendor.next;
  if (cursor + 4 > bytes.length) throw new Error("Truncated FLAC Vorbis comment count.");
  const count = view.getUint32(cursor, true);
  cursor += 4;
  if (count > 100_000) throw new Error("FLAC contains an unreasonable number of comments.");
  const tags = {};
  for (let i = 0; i < count; i += 1) {
    const item = readBlockString(view, bytes, cursor);
    cursor = item.next;
    const split = item.value.indexOf("=");
    if (split <= 0) continue;
    const key = item.value.slice(0, split).trim().toUpperCase();
    const value = item.value.slice(split + 1);
    if (!key) continue;
    if (tags[key] === undefined) tags[key] = value;
    else if (Array.isArray(tags[key])) tags[key].push(value);
    else tags[key] = [tags[key], value];
  }
  return { vendor: vendor.value, tags };
}
function parsePicture(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let cursor = 0;
  const u32 = () => {
    if (cursor + 4 > bytes.length) throw new Error("Truncated FLAC picture block.");
    const value = view.getUint32(cursor, false); cursor += 4; return value;
  };
  const readText = () => {
    const size = u32();
    if (size > bytes.length - cursor) throw new Error("Truncated FLAC picture text.");
    const value = decodeUtf8(bytes.subarray(cursor, cursor + size)); cursor += size; return value;
  };
  const type = u32();
  const mimeType = readText();
  const description = readText();
  const width = u32(), height = u32(), colorDepth = u32(), colors = u32();
  const dataSize = u32();
  if (dataSize > bytes.length - cursor) throw new Error("Truncated FLAC picture data.");
  if (dataSize > MAX_ARTWORK_BYTES) return { omitted: true, reason: "Artwork exceeds the 700 KiB embedded metadata budget." };
  let binary = "";
  const data = bytes.subarray(cursor, cursor + dataSize);
  for (let offset = 0; offset < data.length; offset += 0x8000) {
    binary += String.fromCharCode(...data.subarray(offset, offset + 0x8000));
  }
  return {
    type, mime_type: mimeType, description, width, height, color_depth: colorDepth,
    colors, data_base64: btoa(binary),
  };
}

/** Parse FLAC metadata blocks without decoding audio. Ogg FLAC is intentionally rejected. */
export function parseFlacMetadata(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 8 || decodeUtf8(bytes.subarray(0, 4)) !== "fLaC") {
    throw new Error("Expected native FLAC stream (fLaC); Ogg FLAC is not supported by this importer.");
  }
  let cursor = 4;
  let last = false;
  let streamInfo = null;
  let comments = { vendor: "", tags: {} };
  const pictures = [];
  while (!last) {
    if (cursor + 4 > bytes.length) throw new Error("Truncated FLAC metadata block header.");
    const header = bytes[cursor++];
    last = (header & 0x80) !== 0;
    const type = header & 0x7f;
    const size = readU24BE(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), cursor);
    cursor += 3;
    if (size > bytes.length - cursor) throw new Error("FLAC metadata block extends beyond the file.");
    const block = bytes.subarray(cursor, cursor + size);
    cursor += size;
    if (type === 0) {
      if (size !== 34) throw new Error("Invalid FLAC STREAMINFO block.");
      const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
      const packed = (BigInt(view.getUint32(10, false)) << 32n) | BigInt(view.getUint32(14, false));
      streamInfo = {
        sample_rate: Number((packed >> 44n) & 0xfffffn),
        channels: Number((packed >> 41n) & 7n) + 1,
        bit_depth: Number((packed >> 36n) & 31n) + 1,
        total_samples: Number(packed & 0xfffffffffn),
      };
    } else if (type === 4) {
      comments = parseVorbisComments(block);
    } else if (type === 6) {
      pictures.push(parsePicture(block));
    }
  }
  if (!streamInfo || streamInfo.sample_rate < 1 || streamInfo.total_samples < 1) {
    throw new Error("FLAC STREAMINFO is missing or invalid.");
  }
  const tags = comments.tags;
  const first = (...keys) => {
    for (const key of keys) {
      const value = tags[key];
      if (typeof value === "string" && value.length) return value;
      if (Array.isArray(value) && value.length) return value[0];
    }
    return undefined;
  };
  const metadata = {
    title: first("TITLE"),
    artist: first("ARTIST"),
    album: first("ALBUM"),
    album_artist: first("ALBUMARTIST", "ALBUM ARTIST"),
    track_number: first("TRACKNUMBER", "TRACK"),
    disc_number: first("DISCNUMBER", "DISC"),
    date: first("DATE", "YEAR"),
    genre: tags.GENRE,
    composer: tags.COMPOSER,
    comment: tags.COMMENT,
    flac_vendor: comments.vendor,
    flac_tags: tags,
    flac_streaminfo: streamInfo,
  };
  const artwork = pictures.find(p => !p.omitted && (p.type === 3 || pictures.length === 1)) || pictures.find(p => !p.omitted);
  if (artwork) metadata.album_art = artwork;
  const omittedArtwork = pictures.filter(p => p.omitted).length;
  if (omittedArtwork) metadata.album_art_note = `${omittedArtwork} artwork block(s) omitted due to the embedded metadata size budget.`;
  const encodedSize = new TextEncoder().encode(JSON.stringify(metadata)).byteLength;
  if (encodedSize > MAX_METADATA_BYTES) {
    delete metadata.album_art;
    metadata.album_art_note = "Artwork omitted because the total BDS1 metadata would exceed 1 MiB.";
  }
  if (new TextEncoder().encode(JSON.stringify(metadata)).byteLength > MAX_METADATA_BYTES) {
    throw new Error("FLAC tags exceed the BDS1 1 MiB metadata limit.");
  }
  return { streamInfo, metadata, audioOffset: cursor };
}
