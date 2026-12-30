# BDS API Engine — Progress Log

Last updated: 2026-12-30 (UTC)
Repository: https://github.com/Rionraymond/BDS-API-Engine
Active branch: feature/bds16-osr128

## Latest validation checkpoint — BDS16 playback geometry regression
- CI run `52745277487` completed successfully for commit `31654e7487e6ef70acd56b4d6df1f22c9e3956cc`.
- Fixed the reported `Invalid BDS1 playback integrity geometry` error: both browser playback-integrity geometry validators had allowlists limited to OSR32/64 and rejected valid BDS16 OSR128 files. Both now accept OSR32/64/128.
- Added dedicated regression tests for BDS16 OSR128 playback-integrity geometry and streaming payload validation, including CRC and padding checks.
- CI Rust tests, player/FLAC integration tests, Vite production build, portable Windows ZIP assembly and artifact upload all passed.
- Downloaded artifact ID `18237937865` from this exact run and inspected the nested release ZIP. It contains the portable launcher, localhost server, player/converter HTML, JS/CSS bundles, encoder worker and WASM module. OSR128 references are present in the packaged player and encoder worker bundles.
- Previous BDS16 validation checkpoint `52742626661` passed 102 Rust tests and 57 browser/Node tests, along with the full BDS16 deterministic PCM/DSF matrices and stress checks. The new run re-ran the workflow after the two playback-geometry fixes.
- Still not qualified: physical playback on a Windows device, long-duration browser/device memory stress, cross-browser output, and objective audio-fidelity comparison. BDS16 coefficients remain provisional; do not claim bit-perfect or improved fidelity.
- Browser smoke attempt in this environment did not complete within the execution limit, so it is not counted as a passed browser-launch test.

## Working rules
- Preserve BDS1 v1 and the `.bds` extension.
- Do not claim bit-perfect output or production readiness without device-level and real-audio validation.
- Keep the stateful decoder sequential; parallelize bounded file reads only.
- Run targeted tests after changes and full CI at checkpoints; repair failures and rerun before proceeding.
