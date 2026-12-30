# BDS API Engine — Progress Log

Last updated: 2026-12-30 (UTC)
Repository: https://github.com/Rionraymond/BDS-API-Engine
Active branch: feature/bds16-osr128

## Latest validation checkpoint — BDS16 playback verified on user Windows device
- CI run `52745277487` completed successfully for commit `31654e7487e6ef70acd56b4d6df1f22c9e3956cc`.
- Fixed the reported `Invalid BDS1 playback integrity geometry` error: both browser playback-integrity geometry validators had allowlists limited to OSR32/64 and rejected valid BDS16 OSR128 files. Both now accept OSR32/64/128.
- Added dedicated regression tests for BDS16 OSR128 playback-integrity geometry and streaming payload validation, including CRC and padding checks.
- CI Rust tests, player/FLAC integration tests, Vite production build, portable Windows ZIP assembly and artifact upload all passed.
- Downloaded artifact ID `18237937865` from this exact run and inspected the nested release ZIP. It contains the portable launcher, localhost server, player/converter HTML, JS/CSS bundles, encoder worker and WASM module. OSR128 references are present in the packaged player and encoder worker bundles.
- **User-device validation:** user installed/tested the latest Windows ZIP and explicitly confirmed that the BDS16 file which previously failed now plays successfully. This verifies the reported playback regression is fixed on the user's Windows setup.
- Previous BDS16 validation checkpoint `52742626661` passed 102 Rust tests and 57 browser/Node tests, along with the full BDS16 deterministic PCM/DSF matrices and stress checks.
- Remaining qualification: long-duration playback/device memory stress, cross-browser behavior, and objective audio-fidelity comparison. BDS16 coefficients remain provisional; do not claim bit-perfect or improved fidelity.
- Browser smoke attempt in this environment did not complete within the execution limit, so it is not counted as a passed browser-launch test.

## Next engineering phase
- Begin dedicated BDS16 OSR128 coefficient research/optimization as a separate experimental candidate. Do not silently replace the currently working provisional coefficient set.
- Compare candidates using reproducible stability, overload, in-band error/noise, spectral and transient tests across multiple amplitudes and signals.
- Preserve BDS4/BDS8 behavior and BDS1 v1 container compatibility. Promote a candidate only if it beats the baseline without regressions; otherwise retain the current experimental baseline and report the limitation.

## Working rules
- Preserve BDS1 v1 and the `.bds` extension.
- Do not claim bit-perfect output or production readiness without device-level and real-audio validation.
- Keep the stateful decoder sequential; parallelize bounded file reads only.
- Run targeted tests after changes and full CI at checkpoints; repair failures and rerun before proceeding.


## BDS16 coefficient optimization checkpoint — 2026-12-30
- CI run `52747952215` for commit `8cb3012755da64544a2332954e617f44f2ce9910` completed successfully, including the new candidate-reporting step.
- Production-chain screening results: baseline 1.875/-0.875 = mean SNR 13.052 dB, minimum 11.201 dB, peak state 1.486237; 1.90/-0.90 = 13.051 dB, 11.201 dB, 1.497936; 1.925/-0.925 = 13.053 dB, 11.208 dB, 1.666507; 1.95/-0.95 = 13.053 dB, 11.207 dB, 1.972638.
- No candidate shows a material SNR gain. Higher candidates increase peak internal state, so the baseline coefficients remain in production. No fidelity-improvement claim is made.
- Full workflow passed: Rust tests (89 + 4 + 1 + 9), player/FLAC integration, production build, Windows package assembly and artifact upload.
- Remaining qualification: dedicated filter optimization, wider real-audio/objective quality comparison, long-duration playback/device memory stress and cross-browser/device checks. Automated CI cannot replace listening/physical-device qualification.
