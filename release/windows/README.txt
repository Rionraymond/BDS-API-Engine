BDS PLAYER + CONVERTER — WINDOWS LOCAL PACKAGE

1. Extract the entire ZIP to a normal folder.
2. Double-click Start-BDS.bat.
3. Open http://127.0.0.1:5173/player.html for playback.
4. Open http://127.0.0.1:5173/converter.html for audio conversion.
5. Keep the black PowerShell window open while using the app.
6. Press Ctrl+C in that window to stop the server.

LOCAL-ONLY: The server binds to 127.0.0.1 (this computer), not your
Wi-Fi/LAN address. It does not upload music or host the app publicly.
Your browser reads and processes the files you choose locally.

CONVERTER INPUTS
- WAV: stereo integer PCM 16-bit or 24-bit → BDS.
- DSF: stereo DSD64/128/256/512 → PCM → BDS.
- Native FLAC and Ogg FLAC: mono, stereo or up to 8 channels → stereo BDS.
  Multichannel input is downmixed to stereo because BDS1 v1 stores two
  channels.
- BDS1 v1 (.bds) → PCM WAV.
- FLAC tags and embedded artwork are imported when they fit the
  16 MiB BDS1 metadata budget.

REQUIREMENTS
- Windows 10/11 with Windows PowerShell 5.1 or newer.
- A modern browser with WebAssembly and AudioWorklet support.
- No Node.js, npm, Rust, or internet connection is required after the
  package has been downloaded and extracted.

NOTES
- This is an experimental BDS1 v1 player and converter.
- Automated tests and production compilation do not replace playback
  testing on every Windows/browser/audio-device combination.
- CRC32 is finalized after the final payload block; late-file corruption
  may have reached playback before the final integrity result is known.
- Audio fidelity has not been qualified as bit-perfect or transparent.
- Direct DSD-to-ternary conversion is not enabled; DSF conversion uses
  the PCM intermediate path.

If port 5173 is already in use, close the other local server and retry.
