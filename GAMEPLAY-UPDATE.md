# Gameplay source parity · v11
All cards now have Preview, Add to preview, Source / file and Watch source. The same secondary-track load path handles local, cached, bundled and downloaded gameplay. Once connected, footage is editable like other secondary videos. All twelve v10 bundled Minecraft/GTA loops remain unchanged.

PC retains the local allowlisted importer. The static ChatGPT Work site has no yt-dlp backend; the five FC27 YouTube references do not contain downloadable media assets. For those and other reference-only entries, connect a permitted direct HTTPS video URL (the host must allow browser access) or choose a permitted file once. The application immediately adds the video to the preview or opens its muted preview, and caches successful media on the device when storage permits. Direct links are saved only after successful loading. Creator permission is still required when unverified. No FC27 footage or falsely labelled replacement footage is bundled by this update. Provider availability, native iPhone/Windows playback and export remain unverified.

Tests: Node targeted gameplay flow with mocked network, decoder, storage and DOM: passed in both editions. PC Python tests: 18 passed, 1 skipped. Full browser regression runner did not finish in this environment.

Run the new test from the edition directory: `node tests/gameplay-source-test.cjs dist/gameplay.js web` (Web) or `node tests/gameplay-source-test.cjs dist/gameplay.js pc` (PC).
