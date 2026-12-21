# NStudio v16 — Timeline, captions and publishing status

- Global pointer deselection outside clips and their relevant editing controls.
- Playback and preview seek positions now use edited time, not source duration. Minute:second displays.
- Whisper uses overlapping windows over the full main audio trim, including the final short window; quiet windows are normalized and phrase timing is a fallback. Actual speech-model accuracy is not guaranteed.
- Emoji catalogue retained; searches include common emotional and topic aliases.
- Publishing tabs control both settings and social preview, with distinct destination selection. Full-screen simulated social previews.
- PC transfer ETA estimates from accepted bytes; Buffer status polls for up to two minutes after submission and shows platform links when available. Published tab shows Buffer history per platform, including failed/scheduled posts, not the complete social account. No remote delete/private toggle.
- Web includes equivalent editor/preview and history interface, but the static site has no secure Buffer backend; automatic publishing and connected history are unavailable there. Do not put keys in the browser.

Tests: both v16 targeted Chromium UI tests, both v13 and v15 browser regressions, mocked speech-window tests, 20 PC Python tests passed and one skipped. Browser tests use synthetic media and mocked APIs, not a live social post. No real Whisper recognition accuracy, live Buffer delivery, full MP4 export or physical Windows/iPhone checks.
