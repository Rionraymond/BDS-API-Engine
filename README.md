# BDS API Engine

Unified local browser application and Rust/WASM engine for BDS1 v1. The migrated player remains available, with an integrated converter page for WAV, DSF, FLAC, and BDS workflows.

## Current integrated conversion paths
- WAV integer PCM stereo (16/24-bit) → BDS4/BDS8.
- DSF stereo DSD64/128/256/512 → mapped PCM → BDS8.
- Native FLAC and Ogg FLAC (mono/stereo/up to 8 source channels) → streaming WASM FLAC decoder → stereo PCM mix → BDS4/BDS8; imports repeated Vorbis comments and embedded picture metadata where it fits.
- BDS1 v1 → PCM WAV.

Open `converter.html` for conversion or `player.html` for playback. FLAC audio is decoded in bounded chunks. Large output is streamed to a user-selected file or temporary OPFS storage when available; the app no longer imposes the former 256 MiB conversion cap. BDS1 metadata has a unified 16 MiB application budget. Mono and multichannel FLAC sources are mapped to stereo using the decoder's documented Vorbis channel order; center/surround terms are weighted, LFE is omitted, and fixed headroom normalization is applied. This is a downmix, not discrete multichannel BDS storage. DSD remains DSD→PCM→BDS; a direct DSD-to-ternary path remains research-only.

# BDS Player Next Engine

A standalone browser-based player for BDS1 v1 `.bds` files. This repository separates playback from the broader BDS Studio application while retaining the Rust/WASM decoder and the original container implementation.

## Features
- Local multi-file queue with search, per-track removal, clear queue, drag-and-drop, shuffle, repeat, keyboard shortcuts, and pause/resume controls.
- Streaming BDS1 playback with incremental CRC32 accumulation during sequential decode; final payload verification completes after the final block.
- Stateful Rust/WASM decoding in a dedicated Worker.
- Current supported player input: BDS1 v1 `.bds`; WAV/DSF conversion is handled by the separate encoder worker. Other codecs are not yet available in the player.
- Up to four concurrent 512 KiB payload prefetch reads, delivered to the decoder in file order.
- Ten-second playback buffer target and two-second startup prebuffer.
- AudioWorklet output with a ScriptProcessor compatibility fallback.
- Volume applied after decoding; BDS payload bytes are not modified.

## Build
Requirements: Node.js 20+, Rust stable, the `wasm32-unknown-unknown` target, and `wasm-pack`.

```sh
cd web
npm install
npm run dev
```

Open `/player.html`. For production, run `npm run build` and `npm run preview`.

## Validation status
This is an experimental development player. CI covers automated tests, Rust/WASM compilation, and the production web build. Real-device playback, long-duration browser stress, cross-browser compatibility, and audio-fidelity qualification remain outstanding. Because CRC32 is finalized after the final payload block, corrupted data late in a file may already have reached playback before the final integrity result is known. It is not advertised as bit-perfect device output.


## Local Windows package
The CI workflow assembles a portable Windows ZIP with a loopback-only PowerShell static server. It serves the Vite production build from `127.0.0.1:5173`; no hosting or Node.js installation is needed on the target Windows machine.
