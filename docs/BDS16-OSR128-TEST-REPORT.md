# BDS16 OSR128 Validation Report

Status: **experimental / validation in progress**

## Implemented scope

- Added the BDS16 profile identifier to the BDS1 v1 OSR mapping: OSR128.
- Extended Rust FIR interpolation, ternary modulator, encoder and decoder paths to accept OSR128.
- Exposed BDS16 in the browser converter for WAV PCM, FLAC/Ogg FLAC, and DSF-derived PCM inputs.
- Added profile selection to the DSF WASM block encoder, preserving the existing BDS8 default for native callers that use the legacy Rust constructor.
- Added BDS16 coverage for standard PCM rates from 44.1 kHz through the maximum DSF-mapped PCM rate of 1.536 MHz, plus DSD64/128/256/512 conversions.
- Added BDS16 recognition to the browser BDS1 header parser.
- Kept the BDS1 v1 44-byte header and Radix-3 payload layout unchanged.
- Added initial OSR128 stress, encoder/decoder round-trip and browser-header regression tests.
- Added a deterministic 1,048,576-symbol multi-level/noise/transient stress test across five EF2 coefficient candidates.
- Added a 262,144-symbol frequency sweep test for the provisional BDS16 candidate.

## Profile selection

- Manual: BDS4, BDS8 or BDS16. BDS16 is intended to accept the full current BDS1 PCM rate domain from 44.1 kHz through 1.536 MHz, with 16-/24-bit container support. BDS4 remains disallowed at 192 kHz and above.
- Automatic: BDS4 below 192 kHz; BDS8 from 192 kHz to below 384 kHz; BDS16 from 384 kHz.
- DSF conversion now honors manual profile selection. Automatic DSF mapping selects BDS8 for DSD64-derived 192 kHz PCM and BDS16 for DSD128/256/512-derived 384 kHz, 768 kHz and 1.536 MHz PCM.

## Important qualification note

The current BDS16 modulator uses the BDS8 EF2 feedback coefficients as a **provisional experimental starting point**. This is not a newly optimized OSR128 modulator and does not establish better fidelity. A dedicated coefficient search, stability analysis and objective audio-quality comparison are still required before BDS16 can be called production-ready.

## Automated test record

| Check | Status |
|---|---|
| Rust unit tests | Pending CI |
| Web parser tests | Pending CI |
| WASM build | Pending CI |
| Web application build | Pending CI |
| BDS16 encoder/decoder exact-frame round trip | Pending CI |
| BDS16 PCM rate matrix (44.1 kHz–1.536 MHz) | Added; pending CI |
| Five-point BDS16 EF2 coefficient state-margin sweep | Added; pending CI |
| 1,048,576-symbol multi-level/transient stability stress | Added; pending CI |
| 262,144-symbol frequency sweep stability | Added; pending CI |
| BDS16 modulator chunk-boundary invariance | Added; pending CI |
| BDS16 DSF DSD64–DSD512 matrix | Added; pending CI |
| Manual/automatic DSF profile selector | Implemented; pending CI |
| Physical Windows playback | Not yet tested |
| Objective BDS4/BDS8/BDS16 audio-quality comparison | Not yet tested |

## Acceptance criteria

1. BDS16 encodes and decodes BDS1 v1 files with OSR128 across the supported 44.1 kHz–1.536 MHz rate range.
2. Metadata profile and header OSR agree.
3. CRC32, payload geometry and exact decoded frame count validate.
4. Existing BDS4/BDS8 tests remain green.
5. No overload or non-finite modulator state appears in the deterministic stress test.
6. Browser conversion works for both manual and automatic profile selection.
7. Audio-quality claims remain withheld until measured against the same source material and a defined test protocol.
