# BDS16 OSR128 Validation Report

Status: **experimental; automated validation and basic user-device playback passed; extended device/audio-quality qualification remains open**

## Implemented scope

- Added BDS16 profile identifier to BDS1 v1 OSR mapping: OSR128.
- Extended Rust FIR interpolation, ternary modulator, encoder and decoder paths to accept OSR128.
- Exposed BDS16 in the browser converter for WAV PCM, FLAC/Ogg FLAC, and DSF-derived PCM inputs.
- Added profile selection to the DSF WASM block encoder, preserving the existing BDS8 default for native callers using the legacy Rust constructor.
- Added BDS16 coverage for PCM rates from 44.1 kHz through 1.536 MHz, plus DSD64/128/256/512-derived PCM mappings.
- Added BDS16 recognition to the browser BDS1 header parser and playback-integrity geometry validators.
- Kept the BDS1 v1 44-byte header and Radix-3 payload layout unchanged.
- Added encoder/decoder round-trip, rate-matrix, DSF-mapping, browser-header, coefficient-sweep, long-duration stress, frequency-sweep, chunk-boundary and playback-integrity geometry tests.
- Inspected the Windows CI artifact ZIP: it contains the portable launcher, PowerShell localhost server, player/converter HTML, JS/CSS bundles, encoder worker and WASM module.

## Profile selection

- Manual: BDS4, BDS8 or BDS16. BDS16 is intended to accept the current BDS1 PCM rate domain from 44.1 kHz through 1.536 MHz, with 16-/24-bit container support. BDS4 remains disallowed at 192 kHz and above.
- Automatic: BDS4 below 192 kHz; BDS8 from 192 kHz to below 384 kHz; BDS16 from 384 kHz.
- DSF conversion honors manual profile selection. Automatic DSF mapping selects BDS8 for DSD64-derived 192 kHz PCM and BDS16 for DSD128/256/512-derived 384 kHz, 768 kHz and 1.536 MHz PCM.

## Playback-integrity regression and fix

The reported `Invalid BDS1 playback integrity geometry` error was caused by two browser-side geometry validators that accepted only OSR32 and OSR64. Valid BDS16 OSR128 files were rejected before normal playback validation could proceed. Both allowlists now include OSR128, and dedicated regression tests cover the BDS16 geometry and streaming payload integrity path (CRC and padding).

- CI run: `52745277487`
- Fix commit: `31654e7487e6ef70acd56b4d6df1f22c9e3956cc`
- Result: **success**; all workflow steps completed.
- Artifact: `BDS-Player-Windows`, ID `18237937865`; downloaded and inspected, including the nested ZIP and bundled OSR128 player/encoder references.
- **User-device playback:** user tested the updated Windows package and confirmed the previously failing BDS16 file now plays successfully. This validates the reported regression fix on the user's Windows setup.

## Important qualification note

The current BDS16 modulator uses the BDS8 EF2 feedback coefficients as a **provisional experimental starting point**. This is not a newly optimized OSR128 modulator and does not establish better fidelity. Stability tests passed for the tested deterministic inputs, but this does not prove stability for every possible input or establish audio quality. Dedicated coefficient optimization and objective audio-quality comparison are still required before BDS16 can be called production-ready.

## Automated test record

Previous detailed test-count checkpoint: workflow `52742626661`, commit `e3b08364e39ac96aa4bce0ea7484263decaa6678`.

| Check | Result |
|---|---|
| Rust test suite | Passed: 102 tests across test binaries (89 + 4 + 9); 0 failed |
| Browser/Node test suite | Passed: 57 tests; 0 failed |
| BDS16 encoder/decoder exact-frame round trip | Passed in Rust suite |
| BDS16 PCM rate matrix (44.1 kHz–1.536 MHz) | Passed in Rust suite |
| Five-point BDS16 EF2 coefficient state-margin sweep | Passed in Rust suite |
| 1,048,576-symbol multi-level/transient stability stress | Passed in Rust suite |
| 262,144-symbol frequency sweep stability | Passed in Rust suite |
| BDS16 modulator chunk-boundary invariance | Passed in Rust suite |
| BDS16 DSF DSD64–DSD512 matrix | Passed in Rust suite |
| Browser parser and player/FLAC integration tests | Passed in browser suite |
| New OSR128 playback-integrity geometry regression tests | Passed in CI run `52745277487` |
| WASM preparation/build and Vite production build | Passed in CI |
| Portable Windows ZIP assembly and artifact upload | Passed; artifact ID `18237937865` |
| Extracted package contents inspection | Passed; expected launcher, server, web pages, bundles, worker and WASM present |
| Basic BDS16 playback on user's Windows setup | **User-confirmed passed** |
| Long-duration playback/device memory stress | Not yet tested |
| Cross-browser behavior | Not yet tested |
| Objective BDS4/BDS8/BDS16 audio-quality comparison | Not yet tested |

## Next engineering phase

1. Keep the current BDS16 coefficients as the known working experimental baseline.
2. Develop separate OSR128 coefficient candidates and evaluate them against the baseline with reproducible tests.
3. Measure stability, overload behavior, in-band reconstruction error/noise, spectral behavior and transient response across multiple input classes and amplitudes.
4. Do not promote any candidate solely because it survives stress tests. Require measurable signal-quality improvement and no regression in the existing supported rate matrix.
5. Preserve BDS4/BDS8 behavior and BDS1 v1 header/payload compatibility.

## Acceptance criteria and boundaries

1. BDS16 OSR128 rate-domain and metadata geometry regression tests pass in CI.
2. Metadata profile and header OSR consistency tests pass.
3. Existing BDS4/BDS8 regression coverage remains green.
4. Deterministic modulator stress tests show no overload or non-finite state for tested inputs.
5. Browser integration tests, WASM build, production build and package assembly pass.
6. Basic user-device playback regression is confirmed fixed; extended device, browser and audio-quality qualification remain outstanding.
7. No bit-perfect, transparent-output or fidelity-superiority claim is made.


## OSR128 coefficient screening results — 2026-12-30

The reproducible production-chain candidate screen was run in CI with `--nocapture` (workflow run `52747952215`, commit `8cb3012755da64544a2332954e617f44f2ce9910`). It exercises the production FIR interpolation, ternary modulation and reconstruction path.

| Candidate | a1 | a2 | Mean SNR (dB) | Minimum SNR (dB) | Peak internal state |
|---|---:|---:|---:|---:|---:|
| Baseline | 1.875 | -0.875 | 13.052 | 11.201 | 1.486237 |
| near-1.90 | 1.900 | -0.900 | 13.051 | 11.201 | 1.497936 |
| near-1.925 | 1.925 | -0.925 | 13.053 | 11.208 | 1.666507 |
| near-1.95 | 1.950 | -0.950 | 13.053 | 11.207 | 1.972638 |

Interpretation: the candidates provide no material SNR improvement over the baseline in this screen. The 1.925 and 1.95 candidates also increase peak internal state, reducing margin. Therefore **no candidate was promoted at that checkpoint**; 1.875/-0.875 remained the then-current experimental baseline. This was an early screen and is superseded by the later candidate-B checkpoint below. These measurements are a deterministic engineering screen, not a perceptual listening test or proof of transparency.

- Workflow `52747952215`: success.
- Rust suite: 89 unit tests + 4 BDS16 stress tests + 1 coefficient screen + 9 format/integration tests; all passed.
- Player/FLAC integration tests: passed.
- Production build and portable Windows package assembly/upload: passed.
- This CI run does not replace extended long-duration physical-device playback or cross-browser qualification.

## Optimization disposition

The earlier coefficient screen ended with a **retain-baseline** decision. The later candidate-B section below supersedes that early baseline choice; candidate B is the current experimental profile, with a widened 32.0 state guard and further quality limitations documented. Filter optimization and broad objective audio-quality qualification remain incomplete.


## Latest BDS16 candidate and real-audio checkpoint — 2026-12-30

The current experimental profile is **EF2 candidate B** (feedback 0.25 / 0.75, state guard 32.0). Candidate D (0.0 / 1.0) was screened as a DC-preserving alternative, but showed materially lower SNR on ordinary tone/multitone fixtures and was not retained. Candidate C (0.8 / 0.0) was rejected because it failed the DC symbol-balance test. Candidate B is retained for continued qualification, not promoted as a production-quality codec.

### Full-duration near-Nyquist stability matrix

CI workflow `52770201615` passed a two-second, 44.1 kHz production-chain stress test at input amplitudes 0.85, 0.98 and 0.999. No overloads were recorded with the 32.0 state guard. Peak states:

| Amplitude | Left peak state | Right peak state | Overloads |
|---:|---:|---:|---:|
| 0.85 | 17.9464 | 12.3645 | 0 |
| 0.98 | 27.5200 | 20.5295 | 0 |
| 0.999 | 28.8297 | 21.7628 | 0 |

This only establishes bounded behavior for this tested matrix and duration. It is not a universal stability proof.

### Synthetic BDS16 round-trip results

CI workflow `52770201615`:

| Signal | SNR |
|---|---:|
| Stereo tone, 48 kHz | 43.12 dB |
| Pink noise, mono 44.1 kHz | 23.71 dB |
| Hot multitone, 96 kHz | 54.15 dB |
| Near-Nyquist multitone, 44.1 kHz | 7.69 dB |
| High-level near-Nyquist, 44.1 kHz | 5.98 dB |
| Digital silence, 192 kHz | Exact zero error |
| Transient, stereo 48 kHz | 33.39 dB |

The very low near-Nyquist SNR is an unresolved quality limitation. No fidelity-superiority claim is justified.

### User-source excerpt measurements

Three accessible FLACs were tested using five-second loudest-window excerpts, no normalization:

| Source | Rate | SNR | Encoder overloads | Added DC |
|---|---:|---:|---:|---:|
| AISURU YOUNI (Cover) — kotoha | 48 kHz | 41.25 dB | 0 | below 0.008 ppm |
| Beyond Dimension — J.Fla | 44.1 kHz | 46.65 dB | 0 | below 0.121 ppm |
| コトノハ — Kotonoha — tuki | 48 kHz | 46.70 dB | 0 | below 0.034 ppm |

These are short excerpts, not full-track validation. The accessible Library did not contain the fourth Aitakatta 2026 FLAC. Beyond Dimension's decoded sample peak reached 1.019 due to reconstruction overshoot; this should be evaluated for playback headroom.

### Player, FLAC and tooling fixes

- FFmpeg is installed and verified before FLAC integration tests; the previous `spawnSync ffmpeg ENOENT` error is resolved.
- FLAC PICTURE metadata is now covered by an integration fixture and is verified to survive FLAC → BDS1 conversion.
- The player displays embedded cover art from BDS1 metadata and falls back safely when it is absent/unsupported. Stale image-load events are ignored during track switching.
- The FLAC decoder's signed full-scale normalization can return `-1.0000305` for the minimum signed 16-bit sample. The FLAC downmix path clamps only out-of-range decoder rounding values to [-1, 1] and leaves valid buffers unchanged.
- Offline real-audio benchmark kit smoke test passed; artifact ID `18250615114`. Windows package artifact ID `18249881905`. Synthetic quality report artifact ID `18250406450`.
- Full local 30-second excerpt benchmarking exceeded the five-minute runtime limit. OSR128 conversion performance still needs optimization. A visual browser smoke test was blocked by the local browser environment's localhost policy and is not counted as passed.
