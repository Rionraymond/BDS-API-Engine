# BDS API Engine — Progress Log

Last updated: 2026-12-30 (UTC)
Repository: https://github.com/Rionraymond/BDS-API-Engine
Active branch: feature/bds16-osr128

## Earlier validation checkpoint — BDS16 playback verified on user Windows device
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


## Latest validation checkpoint — FFmpeg, embedded cover art, and BDS16 real-audio qualification (2026-12-30)

- CI run `52771631322` passed for commit `5354e93fce4a864e77e6554ce6299996334ff275`. Rust tests (92), the four ignored OSR128 quality/stability qualification tests, format/integration tests (9), player/FLAC tests, WASM/Vite build, Windows ZIP assembly and artifact uploads all passed.
- FFmpeg is now explicitly installed/verified before FLAC integration tests; the previous `spawnSync ffmpeg ENOENT` failure is resolved.
- Added a FLAC-with-embedded-picture integration fixture. The test verifies FLAC PICTURE metadata survives FLAC → BDS1 metadata conversion. The player reads `metadata.album_art`, displays supported JPEG/PNG/WebP/GIF/AVIF images, falls back to the disc graphic, clears stale artwork on track/queue changes, and guards against late image-load events. The playback status now labels OSR128 as BDS16.
- Fixed signed full-scale FLAC decoder rounding: the decoder can return `-1.0000305` for the minimum signed 16-bit sample. The downmix path now clamps only out-of-range decoder samples to [-1, 1], while leaving already-valid sample buffers unchanged. A regression test covers stereo and mono inputs.
- Current BDS16 experimental profile: EF2 candidate B, feedback 0.25 / 0.75, state guard 32.0. A two-second 44.1 kHz near-Nyquist stress matrix at amplitudes 0.85, 0.98 and 0.999 passed without overload; maximum observed state was 28.83. This is a bounded-state result for the tested matrix, not a universal stability proof.
- Seven-signal synthetic benchmark passed: stereo tone 43.12 dB SNR, pink noise 23.71 dB, hot multitone 54.15 dB, near-Nyquist multitone 7.69 dB, high-level near-Nyquist 5.98 dB, digital silence exact zero, transient 33.39 dB. Near-Nyquist quality remains a clear limitation; BDS16 is still experimental and no fidelity-superiority claim is made.
- Recovered three of the four previously supplied FLAC files from the Library. Five-second loudest-window excerpts were round-tripped locally with SNR: AISURU YOUNI 41.25 dB, Beyond Dimension 46.65 dB, and Kotonoha 46.70 dB. All three had zero encoder overloads and very small added DC. The AISURU excerpt retained its JPEG cover art in BDS1 metadata. These are five-second excerpts, not full-track qualification; the Aitakatta 2026 FLAC was not present in the accessible Library.
- The Beyond Dimension 16-bit source exposed the full-scale decoder-rounding issue; after the clamp fix it encoded successfully. Its decoded sample peak reached 1.019 due to reconstruction overshoot, so playback headroom and peak behavior still warrant attention.
- Added an offline benchmark kit artifact so longer FLAC/WAV tests can run locally without rebuilding Rust/WASM or installing npm dependencies (Node.js 20+ still required). The kit smoke test passed.
- Artifacts from run `52771631322`: Windows package `18249881905`, benchmark kit `18250615114`, synthetic quality report `18250406450`.
- A 30-second local excerpt run exceeded the five-minute execution window; performance optimization of the OSR128 conversion path remains outstanding. A browser UI smoke test could not be completed here because the browser runtime blocked localhost navigation, so it is not counted as a visual browser pass. The Windows ZIP is available for device-side verification.

## Next engineering phase

1. Run the new offline benchmark kit on longer sections or full source tracks, including the missing Aitakatta file if it becomes available.
2. Profile and optimize OSR128 interpolation/encoding throughput without weakening passband or stopband requirements.
3. Investigate near-Nyquist reconstruction error and decoded peaks above 0 dBFS; retain BDS16 as experimental until quality is improved and measured.
4. Verify cover-art display and BDS16 status on the user's Windows browser with the latest ZIP; then perform long-duration playback and cross-browser checks.
5. Preserve BDS4/BDS8 behavior and BDS1 v1 header/payload compatibility. Do not merge PR #2 until acceptance criteria are met.


## Final code revalidation note — 2026-12-30

- Full CI run `52774457073` passed with the release-mode coefficient screen, FFmpeg integration, cover-art round-trip, offline benchmark kit, seven-signal benchmark and Windows packaging.
- A polyphase interpolation SIMD-accumulator experiment was measured against the previous ordered accumulator: the one-second smoke benchmark changed from 4.25 s to 4.22 s with identical SNR, so there was no meaningful throughput gain. The experiment was reverted in commit `d88bcce1211acc7cd2a737f95257187365c3dcb9` to preserve ordered accumulation semantics. Final revalidation passed: Actions run `52775018742` completed with all steps green. Final artifacts: Windows package `18250188554`, offline benchmark kit `18251780752`, synthetic quality report `18250258530`. Subsequent branch commits update documentation only.
- The quality-candidate CI screen now runs in Cargo release mode, matching the optimized production path and reducing test runtime.
