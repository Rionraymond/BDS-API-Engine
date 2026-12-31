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


## Coherent frequency-response and Candidate B/D comparison — 2026-12-31

- Added a reproducible 27-case coherent-tone matrix at 44.1 kHz: nine exact FFT-bin frequencies (bins 64, 512, 1024, 2048, 3072, 3500, 3900, 4000, 4090), each at amplitudes 0.30, 0.85 and 0.98. Every fixture is exactly 8192 frames, and the benchmark measures complex sinusoidal amplitude/phase directly rather than inferring tone gain from Welch band totals.
- The offline benchmark runner now reports direct coherent-tone gain/phase and counts decoded samples above |1.0|, alongside decoded peak overshoot. CI checks the coherent passband through 0.90 Nyquist to remain within +/-0.5 dB, and explicitly logs near-Nyquist qualification warnings rather than hiding them.
- Compared Candidate B (feedback 0.25/0.75; artifact from run 52775018742) and Candidate D (feedback 0/1; artifact from run 52776097767) using the same 27 coherent fixtures and identical benchmark code:
  - At bin 1024 / amplitude 0.85, D SNR 62.50 dB vs B 49.53 dB.
  - At bin 2048 / amplitude 0.85, D 56.88 dB vs B 51.10 dB.
  - At bin 3072 / amplitude 0.85, D 49.24 dB vs B 46.38 dB.
  - At bin 3900 / amplitude 0.85, D 11.77 dB vs B 11.78 dB; measured coherent gain is about +1.96 dB for both.
  - At bin 4000 / amplitude 0.85, D 4.66 dB vs B 4.62 dB; coherent gain is about +3.91 dB for both. Peak internal state is lower for D (16.439 vs 18.051).
  - At bin 4090 / amplitude 0.85, D 3.63 dB vs B 3.60 dB; coherent gain is about +4.17 dB for both. Peak internal state is lower for D (17.882 vs 20.150).
  - At bin 4090 / amplitude 0.98, D peak state is 26.711 vs B 30.248, both below the hard bound 32 but above the preferred 16 qualification target.
- Finding: Candidate D is clearly better than B through most of the lower/middle passband in these deterministic coherent tests and has lower high-level near-Nyquist state peaks. However, both candidates show a real, directly measured near-Nyquist gain rise (roughly +2 to +6 dB depending on bin/level), with decoded peaks above full scale in several stress cases. This is not merely a Welch-estimator artifact.
- The FIR design's own linear response checks are flat through the tested passband, so the remaining near-Nyquist gain/overshoot is associated with the nonlinear modulator/reconstruction round trip and needs further root-cause work. Do not clamp decoded samples or silently apply normalization; either would conceal the defect or alter source level.
- Candidate D remains provisional, not qualified. The PR remains draft and must not be merged until near-Nyquist gain/overshoot is resolved or a documented, evidence-based acceptance envelope is agreed.

- Follow-up workflow regex correction was pushed in commit 6f1999207b0bb93394a20513a1c89d84d61b7090; the in-flight run 52865772109 was triggered from the immediately preceding commit and is not sufficient to validate that correction. A fresh PR CI run is required against the current branch head.

## Additional first-order candidate screen — 2026-12-31

- Added a unity-feedback first-order candidate (`feedback_1=1.0`, `feedback_2=0.0`) to the existing 44.1 kHz / 21.5 kHz / 0.85-amplitude research grid. This candidate is mathematically distinct from the previously rejected 0.8 first-order candidate: unity feedback restores the integrator's DC error-correction condition.
- The candidate is research-only and is not selected by the production encoder. A fresh CI run is required to measure reconstructed SNR, state peaks, overloads, and full regression behavior before any promotion decision.

## Unity first-order candidate result and guard — 2026-12-31

CI Run #123 completed successfully. The newly added `first-1.00-integrator` candidate was rejected by the 44.1 kHz, 21.5 kHz, amplitude-0.85 near-Nyquist screen: peak state reached 31.409434 and the state-limit-16 research counter recorded 76,845 overload events; reconstructed SNR was 4.802 dB. It is therefore not a safe replacement for the current provisional second-order candidate. A regression assertion now explicitly prevents this unity first-order candidate from being treated as a passing state-screen candidate. Production coefficients remain unchanged.

The current evidence points away from a simple coefficient-only fix: the unity first-order candidate is unstable in the high-level near-Nyquist case, while stable lower-loop-gain candidates trade away DC-noise shaping. The +dB near-Nyquist reconstruction anomaly remains unresolved. Next investigation should isolate interpolation, quantizer/modulator, and reconstruction/decimation stages independently, including quantization-noise alias rejection, before changing the production DSP chain. Do not apply clipping, normalization, or a source-bandwidth reduction as a workaround.


## Anti-alias reconstruction experiment and full CI revalidation — 2026-12-31

- Commit `bfe3772c4323814f76212d7be7bc900427542e52` added a research-only reconstruction-filter candidate; no production DSP coefficients, BDS1 layout, BDS4/BDS8 behavior, or player behavior were changed.
- PR CI Run #128 (`52869862140`) completed successfully for the PR merge checkout containing this commit. All 23 main workflow steps passed: Rust tests, coefficient/stability screens, stage-isolation diagnostic, FLAC/player integration, offline benchmark kit assembly and smoke test, 34-case synthetic/coherent benchmark, web build, Windows package assembly and artifact upload. Rust test groups reported 92, 4, and 9 passing tests; the six ignored research qualification tests were explicitly run and passed, and the additional stage-isolation test passed.
- The stage-isolation output for the existing 21.5 kHz / 44.1 kHz / 0.85-amplitude tone remains: interpolator amplitude 0.850665 vs source 0.851610; ternary-symbol fundamental 0.737603 (-1.2387 dB); original reconstruction FIR response +0.0006 dB; end-to-end decoded amplitude 1.326512 (+3.8494 dB); modulator peak state 15.951995; zero overloads.
- Research anti-alias candidate: 14,337 taps; FIR response at 0.90 Nyquist = -0.0006 dB; response at 1.05 Nyquist = -90.8684 dB. However, the test tone at 21.5 kHz is 97.5% of Nyquist, beyond the candidate's 0.91-Nyquist passband and inside its transition band. It was attenuated to 0.075127 (-21.0889 dB end-to-end). This is an intentional bandwidth tradeoff, not evidence that the aliasing cause has been fixed. Candidate is rejected for production use as configured because it does not preserve the required upper source band. Do not mistake the reduced decoded amplitude for a successful fix.
- The diagnostic artifact only confirms that the test ran; the authoritative numeric measurement is the CI job log line beginning `BDS16_STAGE_ISOLATION`. The complete run is linked at https://github.com/Rionraymond/BDS-API-Engine/actions/runs/52869862140.
- CI #128's 34-case benchmark confirms the existing limitations: stereo tone 43.37 dB SNR; pink noise 23.57 dB; hot multitone 59.56 dB; near-Nyquist multitone 7.59 dB; high-level near-Nyquist 6.01 dB with decoded peak 1.2878 and 74,607 samples above full scale; silence exact zero; transient 33.38 dB. Coherent tones remain essentially flat through 0.90 Nyquist, but gain rises to +1.955 dB at bin 3900, +3.906 dB at bin 4000, and +4.170 dB at bin 4090 for amplitude 0.85. At these levels, decoded peaks reach 1.153, 1.289, and 1.221 respectively, with many samples above full scale. The benchmark does not justify clipping or normalization.
- Candidate D remains the better provisional modulator candidate in the lower/mid passband, but its near-Nyquist response is still unacceptable. No production promotion is made. The 14,337-tap filter is also not accepted: its transition sacrifices the upper 9% of Nyquist and its computational cost needs profiling.
- Artifacts from run #128: Windows package ID `18289827584`; quality report ID `18290391420`; offline benchmark kit ID `18290236863`; stage-isolation diagnostic ID `18290670711`.

## Next research actions

1. Replace the misleading single-tone anti-alias comparison with a frequency sweep that explicitly measures passband gain at 0.90, 0.95, 0.975 and 0.99 Nyquist, transition/stopband rejection, phase/group delay, tap count, and processing cost. A filter candidate must not be judged from an out-of-passband tone.
2. Measure the symbol-stream spectrum and the decimated output error spectrum directly to verify whether shaped out-of-band quantization noise is folding into the PCM band. Include a controlled ideal-symbol input and compare predicted FIR/decimator output against the implementation to validate alignment and phase.
3. Explore a multistage/polyphase reconstruction-decimation architecture that preserves the source-rate-relative passband while rejecting the first alias bands; benchmark CPU, memory, latency, and group delay. Do not use a fixed 20 kHz cap or accept a passband cut as a hidden workaround.
4. Keep BDS16 experimental and Candidate D provisional until the near-Nyquist gain, overshoot, and full-scale output behavior are resolved by objective tests. Preserve BDS4/BDS8 and BDS1 v1 compatibility; do not merge PR #2 without explicit user authorization and completed acceptance criteria.


## Reconstruction stopband comparison — CI Run #130 — 2026-12-31

- Commit `34fd240a0a746417f1cf45d4313538b693363d8e` extended the ignored stage-isolation diagnostic to compare the existing reconstruction FIR against the research anti-alias candidate. CI Run #130 (`52870563260`) completed successfully; all 23 main workflow steps passed, including Rust tests, all six ignored research qualification tests plus the dedicated diagnostic, FLAC/player integration, the 34-case benchmark, web build and Windows ZIP package.
- New direct FIR measurement at 44.1 kHz: existing reconstruction design response at 1.05×Nyquist is -6.0206 dB, because its transition band intentionally begins at Nyquist and ends at 1.10×Nyquist. The research candidate (14,337 taps) is -19.7844 dB at 0.975×Nyquist, -0.0006 dB at 0.90×Nyquist, and -90.8684 dB at 1.05×Nyquist.
- This supports the hypothesis that the current reconstruction filter's transition is too late for decimation: energy immediately above PCM Nyquist is only partially rejected and can fold into the output band. It does not yet prove the complete alias path; direct symbol/output spectra and an ideal-symbol decimator comparison are still required.
- The 0.91-Nyquist candidate does reduce the high-frequency content, but it also attenuates the 21.5 kHz test tone by about 21.09 dB end-to-end. It is not acceptable as a production replacement under the full-band requirement. Keep production unchanged.
- Narrowing the single-stage FIR transition has a severe length/cost tradeoff under the current Kaiser design: approximate tap counts are 14,337 for 0.91→1.00 Nyquist, 25,857 for 0.95→1.00, 51,457 for 0.975→1.00, and 128,513 for 0.99→1.00 (80 dB target, OSR128, rounded to the existing alignment quantum). These are design-size estimates, not measured runtime benchmarks. A multi-stage/polyphase strategy or another carefully validated filter family is therefore the next research direction.
- Run #130: https://github.com/Rionraymond/BDS-API-Engine/actions/runs/52870563260.


## Non-fundamental reconstruction excess diagnostic — CI Run #132 — 2026-12-31

- Commit `f51eb8c0957fd57dab5593adcee2cdc363e39906` added a diagnostic comparison between the ternary-symbol stream's fundamental and the reconstructed PCM fundamental after the measured FIR gain. CI Run #132 (`52871094472`) completed successfully with all 23 main workflow steps green, including Rust tests, the six ignored research screens plus stage-isolation, player/FLAC integration, the 34-case benchmark, Vite build and Windows ZIP assembly/upload.
- For the 21.5 kHz / 44.1 kHz / 0.85 input: source fundamental 0.851610; interpolated fundamental 0.850665; ternary symbol-stream fundamental 0.737603; reconstruction FIR gain +0.0006 dB; decoded fundamental 1.326512 (+3.8494 dB relative to source). The symbol fundamental passed through the measured linear FIR would predict approximately 0.73765 amplitude, while the decoded fundamental is 1.326512. The reconstructed output therefore contains a +5.0972 dB fundamental excess beyond the symbol stream's own fundamental.
- This excess strongly supports contributions from non-fundamental symbol-stream energy that land at the same PCM frequency after decimation (alias folding is the leading hypothesis). It is not yet a complete proof of which alias bands contribute; a complex alias-sum prediction from measured high-rate symbol spectra and an ideal-symbol comparison are still required. No production changes are justified by this diagnostic alone.
- Run #132: https://github.com/Rionraymond/BDS-API-Engine/actions/runs/52871094472.


## Alias-sum confirmation and real-music BDS16 excerpt benchmark — 2026-12-31

- CI Run #135 (`52872124334`) completed successfully for commit `5c56c2e1a42017f0e0325dc21bcc5eed0ccb32bc`; all 23 main workflow steps passed, including Rust tests, coefficient/stability screens, stage-isolation diagnostic, FLAC/player integration, offline benchmark-kit smoke test, the 34-case synthetic/coherent suite, web build, Windows package assembly and artifact upload.
- The corrected high-rate alias-sum diagnostic now predicts the measured 21.5 kHz decoded fundamental: predicted amplitude 1.326299 vs decoded amplitude 1.326512, with alias-sum prediction error `-68.0132 dB`. This is strong quantitative confirmation that the excess reconstructed fundamental is explained by folded non-fundamental symbol-stream components under the measured phase alignment. It does not by itself provide a production fix; the existing decimator/reconstruction chain still needs redesign.
- Ran the exact offline Rust/WASM BDS16 OSR128 benchmark on three original user FLAC files, using each track's loudest 5-second excerpt. No normalization was applied. Excerpts were selected from the original FLAC PCM and encoded as source-bit-depth PCM WAV for the benchmark runner. Results:
  - `AISURU YOUNI (Cover) - kotoha.flac` (48 kHz / 24-bit): SNR 49.421 dB; error RMS 0.00108055; peak error 0.0185555; decoded peak 0.93149; zero decoded samples above full scale; zero encoder overloads; added DC +0.0206 / +0.0201 ppm.
  - `Beyond Dimension - J.Fla.flac` (44.1 kHz / 16-bit): SNR 55.041 dB; error RMS 0.00089087; peak error 0.0156674; decoded peak 1.00416; 183 decoded samples above full scale (maximum +0.00416); zero encoder overloads; added DC +0.0107 / -0.0321 ppm. The source itself contains full-scale samples and +0.385 dBTP inter-sample true peak, so the decoded over-range samples must be treated as a real peak/headroom warning, not silently clipped or normalized.
  - `コトノハ - Kotonoha - tuki.flac` (48 kHz / 24-bit): SNR 52.190 dB; error RMS 0.00097117; peak error 0.0158000; decoded peak 0.98879; zero decoded samples above full scale; zero encoder overloads; added DC -0.0238 / -0.0110 ppm.
- Band analysis shows the lower three quarters of Nyquist remain close to unity gain in these excerpts. The upper bands remain problematic: combined gain / uncorrelated-noise-to-source for 0.75–0.95 Nyquist was respectively +0.012 dB / -7.70 dB (AISURU), +0.003 dB / -21.81 dB (Beyond Dimension), and +0.040 dB / -14.89 dB (Kotonoha). For 0.95–1.00 Nyquist the corresponding values were +0.060 dB / -2.09 dB, +0.304 dB / -7.08 dB, and -0.056 dB / -6.34 dB. These results reinforce that the high-frequency error/noise issue is still audible-risk territory and is not solved by a good whole-excerpt SNR number.
- A first combined 5-second multi-file invocation exceeded the five-minute execution window; rerunning each original-music excerpt individually completed and produced the metrics above. A full-track attempt also exceeded the execution window, so no full-track round-trip result is claimed. The 5-second excerpt measurements are diagnostic evidence, not full-track qualification or listening-test results.
- The previously supplied `Aitakatta 2026 - AKB48.flac` was not present in the accessible Library during this run; three original FLACs were recovered and tested. No audio files were uploaded to GitHub.
- Candidate D remains provisional and BDS16 remains experimental. Do not promote the DSP chain or merge PR #2 yet. Next: design and benchmark a multistage/polyphase alias-rejection path that preserves the full source-relative passband, then repeat these real-music comparisons and perform full-track/playback qualification.

## BDS16 multistage decimator research checkpoint — 2026-12-31

- CI runs `52967150484`, `52968069554`, and `52968173972` completed successfully. The runs include the Rust regression suite, the six coefficient/stability checks, near-Nyquist stage isolation, the multistage frequency sweep, FLAC/player integration, 34-case synthetic benchmark, WASM/player build, and portable Windows ZIP assembly.
- Corrected the original seven-stage experiment's acceptance metric. The failed assertion compared decoded source amplitude directly to the original PCM and therefore mixed the decimator response with the modulator's own transfer. The revised diagnostic measures (a) source-to-symbol fundamental gain, (b) symbol-to-decimated gain, and (c) end-to-end gain independently.
- Seven-stage decimator diagnostic: 64 coherent cases (eight frequencies through 97.7% Nyquist, two amplitudes, four feedback candidates) passed the decimator-only ±0.25 dB gate. Worst symbol-to-output error was 0.0026 dB. The modulator response is not flat at the extreme top band: at 21,533.2 Hz / 44.1 kHz / amplitude 0.85, candidate D measured -1.283 dB and candidate B -1.279 dB; D's maximum state was 16.44 with zero overloads. This remains a separate modulator-quality issue.
- Reduced the research decimator from seven ×2 stages to three stages (8×8×2). The 64-case sweep passed with worst decimator error 0.0026 dB, 2,255 total taps, and an estimated 15,241,216 MACs per 4,096 PCM frames, versus 20,402,176 MACs for the seven-stage design (about 25.3% fewer). This is an operation-count estimate, not a measured real-time CPU benchmark.
- Offline real-music reference comparison was run on five-second loudest-window excerpts from the three accessible FLACs. The Python reference reproduced the CI coherent-tone result within roughly 0.002 dB; it is useful exploratory evidence but is not the official Rust/WASM benchmark runner or full-track qualification.
  - AISURU YOUNI, 48 kHz: multistage SNR 50.43 / 50.46 dB versus single-stage 49.46 / 49.52 dB (left/right). Added DC was below 0.001 ppm in magnitude.
  - Beyond Dimension, 44.1 kHz: multistage SNR 54.42 / 53.71 dB versus single-stage 54.91 / 55.16 dB. This track regressed by approximately 0.49 / 1.46 dB; it prevents an unconditional quality promotion.
  - Kotonoha, 48 kHz: multistage SNR 52.57 / 52.72 dB versus single-stage 52.34 / 52.20 dB. Added DC remained below 0.002 ppm in magnitude.
  - All six channel excerpts completed without modulator overload. Peak error was lower with the multistage candidate on all six channel comparisons. Beyond Dimension's decoded sample peak remained slightly above 1.0 (about 1.004); do not clip or normalize it silently.
- Conclusion: the 8×8×2 chain is a promising anti-alias decimator research candidate and has a lower estimated operation count than the seven-stage design, but real-music SNR is mixed and near-Nyquist modulator fidelity remains unresolved. It is **not integrated into the production decoder**, and BDS16 remains experimental.
- Next: retain the 8×8×2 test as a research gate, investigate the near-Nyquist modulator transfer and real-time performance, then rerun the official Rust/WASM real-audio benchmark on the original FLACs before any production wiring or qualification.
