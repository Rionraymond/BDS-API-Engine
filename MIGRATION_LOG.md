# Migration Log — BDS Player Next Engine → BDS-API-Engine

## Migration record
- Date: 2026-12-29
- Destination: https://github.com/Rionraymond/BDS-API-Engine
- Source: https://github.com/Rionraymond/BDS-player-next-engine
- Source branch: `main`
- Source commit: `91ee33e74d80ded06e29bae4668f18cc5b502917`
- Destination branch: `main`
- Method: copied tracked Git blobs into the destination repository, preserving paths and file modes. The destination's existing LICENSE was retained; its blob is identical to the source LICENSE.

## Steps performed
1. Inspected source and destination repository metadata and confirmed write permissions.
2. Inspected the source commit's complete recursive Git tree; GitHub reported it was not truncated.
3. Enumerated all tracked files in the source snapshot.
4. Retrieved each source blob and created its corresponding Git blob in the destination.
5. Preserved the existing destination LICENSE.
6. Prepared a destination tree and migration commit.
7. Updated destination `main` with a non-force fast-forward ref update.
8. Verified the destination tree contains all 49 files (48 migrated source files plus this log). The workflow is present and configured for pushes to `main`; a destination Actions run has not yet appeared in the runs listing at the time of this log update.

## Migration scope
All 48 tracked files from source commit `91ee33e74d80ded06e29bae4668f18cc5b502917` are included, including:
- GitHub Actions workflow
- Rust decoder, encoder, DSP, DSD and WASM modules
- Browser player, encoder worker, playback workers and UI assets
- Rust and browser automated tests
- Windows local-server launcher and instructions
- README, research notes, LICENSE and PROGRESS.md

## Prior validation baseline
The source project completed GitHub Actions run `52541779934` successfully and published artifact `BDS-Player-Windows` (artifact ID `18151289807`). Recorded artifact SHA-256:
`670f82a46b911e027a8252b32eb557cc57cced320da8cb74aacaaaff89872ceb`.

This is the source project's prior validation record, not a claim that the destination build has passed. A fresh destination CI run and artifact verification are required. The user had also confirmed that the source ZIP ran successfully on their Windows device; this does not replace testing the newly built destination package.

## Future activity
Append significant implementation, test, repair, and release actions to this file. Keep `PROGRESS.md` as technical project status and this file as the chronological activity log.


## Unified converter implementation — 2026-12-29
- Created feature branch `feature/unified-audio-conversion` from the migrated `main` branch.
- Added native FLAC metadata parser and automated parser tests.
- Added the WebAssembly FLAC decoder dependency and integrated FLAC-to-PCM-to-BDS conversion into the existing worker, including metadata import and explicit memory/channel limits.
- Added a Converter page to the Vite build and linked it from the existing player. Existing player entry and playback code were not replaced.
- Added README and PROGRESS documentation for supported paths and limitations.
- At the time of this initial integration entry, CI validation and end-to-end fixture conversion were still pending; later validation status is recorded below.

- CI attempt `52547127407` passed Rust tests but failed one browser test because the test still expected STREAMINFO total_samples=0 to throw after parser behavior was broadened to support unknown totals. Corrected that assertion in commit `66d284a8066be22ec00b9472c9d6179d063dc6aa`; follow-up PR CI run `52547223062` is pending/in progress. No production-code failure was reported by the first run.


## Conversion limits expanded and simulation completed — 2026-12-29
- Increased the consistent BDS1 metadata implementation budget from 1 MiB to 16 MiB in Rust and browser validation, without changing the BDS1 v1 header or extension.
- Expanded metadata parsing to native FLAC and Ogg FLAC; repeated Vorbis comments are retained, larger artwork is accepted when it fits, and large metadata blocks are validated against the shared budget.
- Replaced whole-file FLAC decode with bounded 256 KiB input chunks and incremental BDS encoding. Output uses a user-selected file or OPFS when available; the fixed 256 MiB input/output caps were removed from the converter's memory-fallback checks.
- Added mono and 1–8 channel import with an explicit Vorbis-order downmix to BDS1 stereo. LFE is omitted and fixed headroom normalization is used. BDS1 remains a stereo container.
- Added two-pass handling for FLAC streams whose STREAMINFO total sample count is unknown.
- Added tests for >1 MiB metadata in both browser parser and Rust writer/parser, 800 KiB artwork, repeated comments, Ogg FLAC metadata, 1–8 channel downmix, and full native FLAC/Ogg FLAC/5.1 FLAC → BDS4/BDS8 → BDS decoder simulation.
- Final CI run `52551482459` completed successfully. Browser suite: 54/54 passed. Rust test suite, WASM build, Vite production build and Windows ZIP assembly also passed.
- Artifact `BDS-Player-Windows` (ID `18158010580`) was retrieved and inspected. The nested portable release ZIP contains `Start-BDS.bat`, `LocalServer.ps1`, player and converter pages, encoder worker and WASM module.
- Boundaries that remain intentional and documented: 16 MiB BDS1 metadata application budget; 32 MiB FLAC metadata-prefix scan window; stereo WAV PCM 16/24-bit; stereo DSF DSD64/128/256/512 with DSD→PCM→BDS; no direct DSD modulator; no physical Windows-device playback/fidelity qualification has been completed in this turn.
