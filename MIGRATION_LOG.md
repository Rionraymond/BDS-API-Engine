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
- Next: run CI, fix any failures, inspect resulting workflow artifact, then request review/merge after tests pass.

- CI attempt `52547127407` passed Rust tests but failed one browser test because the test still expected STREAMINFO total_samples=0 to throw after parser behavior was broadened to support unknown totals. Corrected that assertion in commit `66d284a8066be22ec00b9472c9d6179d063dc6aa`; follow-up PR CI run `52547223062` is pending/in progress. No production-code failure was reported by the first run.
