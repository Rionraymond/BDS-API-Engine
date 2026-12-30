# BDS API Engine

Unified local browser application and Rust/WASM engine for BDS1 v1. The migrated player remains available, with an integrated converter page for WAV, DSF, FLAC, and BDS workflows.

## Current integrated conversion paths
- WAV integer PCM stereo (16/24-bit) → BDS4/BDS8/BDS16.
- DSF stereo DSD64/128/256/512 → mapped PCM → BDS8/BDS16 (automatic profile mapping; manual BDS4/BDS8/BDS16 selection is subject to rate restrictions).
- Native FLAC and Ogg FLAC (mono/stereo/up to 8 source channels) → streaming WASM FLAC decoder → stereo PCM mix → BDS4/BDS8/BDS16; imports repeated Vorbis comments and embedded picture metadata where it fits. The FLAC path corrects only decoder rounding overshoot at signed PCM full scale; it does not normalize valid samples.
- BDS1 v1 → PCM WAV.

BDS profile policy: automatic selection uses BDS4 below 192 kHz, BDS8 from 192 kHz to below 384 kHz, and BDS16 from 384 kHz. BDS16 is experimental and uses provisional OSR128 modulator coefficients; passing deterministic stress tests does not establish audio fidelity. BDS1 v1 remains stereo and its 44-byte header/Radix-3 payload layout is unchanged.

Open `converter.html` for conversion or `player.html` for playback. FLAC audio is decoded in bounded chunks. Large output is streamed to a user-selected file or temporary OPFS storage when available; the app no longer imposes the former 256 MiB conversion cap. BDS1 metadata has a unified 16 MiB application budget. Mono and multichannel FLAC sources are mapped to stereo using the decoder's documented Vorbis channel order; center/surround terms are weighted, LFE is omitted, and fixed headroom normalization is applied. This is a downmix, not discrete multichannel BDS storage. DSD remains DSD→PCM→BDS; a direct DSD-to-ternary path remains research-only.

# BDS Player Next Engine

A standalone browser-based player for BDS1 v1 `.bds` files. This repository separates playback from the broader BDS Studio application while retaining the Rust/WASM decoder and the original container implementation.

## Features
- Local multi-file queue with search, per-track removal, clear queue, drag-and-drop, shuffle, repeat, keyboard shortcuts, and pause/resume controls.
- Streaming BDS1 playback with incremental CRC32 accumulation during sequential decode; final payload verification completes after the final block.
- Stateful Rust/WASM decoding in a dedicated Worker.
- Current supported player input: BDS1 v1 `.bds`; WAV/DSF/FLAC conversion is handled by the separate encoder worker. Other codecs are not yet available in the player.
- Up to four concurrent 512 KiB payload prefetch reads, delivered to the decoder in file order.
- Ten-second playback buffer target and two-second startup prebuffer.
- AudioWorklet output with a ScriptProcessor compatibility fallback.
- Volume applied after decoding; BDS payload bytes are not modified.
- Displays embedded FLAC cover art carried in BDS1 metadata during playback, with a fallback graphic when artwork is missing or unsupported.
- OSR128 playback status is labelled BDS16.

## Build
Requirements: Node.js 20+, Rust stable, the `wasm32-unknown-unknown` target, and `wasm-pack`.

```sh
cd web
npm install
npm run dev
```

Open `/player.html`. For production, run `npm run build:web`.

## Offline real-audio benchmark kit

The CI artifact `BDS16-Real-Audio-Benchmark-Kit` contains the prebuilt Rust/WASM encoder/decoder and FLAC decoder dependencies for local `.flac` / `.wav` benchmarking. Extract it and run `Run-Benchmark.bat` or `node scripts/benchmark-real-audio.mjs results "C:\\Audio\\track.flac"`. Node.js 20+ is required; the kit does not need npm install, Rust, wasm-pack, or an internet connection after download. Source audio stays local.

## Validation status
Latest CI run `52745277487` passed for commit `31654e7487e6ef70acd56b4d6df1f22c9e3956cc`, including Rust tests, player/FLAC integration tests, production build, and Windows ZIP packaging. The regression fix adds OSR128 to both playback-integrity geometry validators; the Windows artifact was downloaded, its nested ZIP extracted, and expected launcher, server, player/converter pages, JS/CSS bundles, encoder worker and WASM module inspected. See `docs/BDS16-OSR128-TEST-REPORT.md` for the earlier detailed BDS16 test counts and the latest geometry regression record. Real Windows playback on user hardware, long-duration device stress, cross-browser compatibility, and objective audio-fidelity qualification remain outstanding. BDS16 coefficients are provisional; the app is not advertised as bit-perfect device output.

## Local Windows package
The CI workflow assembles a portable Windows ZIP with a loopback-only PowerShell static server. It serves the Vite production build from `127.0.0.1:5173`; no hosting or Node.js installation is needed on the target Windows machine.
