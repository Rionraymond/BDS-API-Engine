# BDS16 OSR128 Validation Report

Status: **experimental / validation in progress**

## Implemented scope

- Added the BDS16 profile identifier to the BDS1 v1 OSR mapping: OSR128.
- Extended Rust FIR interpolation, ternary modulator, encoder and decoder paths to accept OSR128.
- Exposed BDS16 in the browser converter for WAV PCM and FLAC/Ogg FLAC inputs.
- Added BDS16 recognition to the browser BDS1 header parser.
- Kept the BDS1 v1 44-byte header and Radix-3 payload layout unchanged.
- Added initial OSR128 stress, encoder/decoder round-trip and browser-header regression tests.

## Profile selection

- Manual: BDS4, BDS8 or BDS16, subject to existing source-rate restrictions and runtime support.
- Automatic: BDS4 below 192 kHz; BDS8 from 192 kHz to below 384 kHz; BDS16 from 384 kHz.
- DSF conversion remains on its existing BDS8 path and does not yet honor the manual selector.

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
| Physical Windows playback | Not yet tested |
| Objective BDS4/BDS8/BDS16 audio-quality comparison | Not yet tested |

## Acceptance criteria

1. BDS16 encodes and decodes BDS1 v1 files with OSR128.
2. Metadata profile and header OSR agree.
3. CRC32, payload geometry and exact decoded frame count validate.
4. Existing BDS4/BDS8 tests remain green.
5. No overload or non-finite modulator state appears in the deterministic stress test.
6. Browser conversion works for both manual and automatic profile selection.
7. Audio-quality claims remain withheld until measured against the same source material and a defined test protocol.
