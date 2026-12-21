# NStudio — local editor redesign

## Changes
- Rebranded the existing Clip Studio editor to NStudio; blue and black interface, new navigation, timeline display, larger workspace and dedicated gameplay panel. The official-style green Kick mark remains green for reference fidelity.
- Exact default and reference split: 960 + 960 pixels (50/50 at 1080 × 1920). Existing ratio slider and separate single-video headline layout remain adjustable. Added horizontal and vertical crop sliders and quick presets.
- Kick banner uses a 75-pixel black bar on a 112-pixel transparent canvas with the raised 274-pixel-wide logo. Position and vertical scale can be adjusted, with snap/reset. The split remains geometrically 50/50; the banner overlays the boundary.
- Headline width adjustment, top placement/reset, white-block default, streamer caption preset, timeline start/end jumps, keyboard playback/scrubbing, approximate social safe-area guides and current-frame PNG cover export.
- 32 catalog entries: 8 direct Minecraft segments, 2 optional YouTube Minecraft sources, 5 optional YouTube Fortnite sources, 5 GTA segments and 12 Jellevate parkour clips. Search, shuffle, thumbnails/fallback tiles, auto-mute, cache and equal output duration through looping. All media stays separate from the ZIP; a working remote source is required for first import.
- Python local server fallback for curated MP4 sources and optional allowlisted downloader, with local-origin checks, a single-download lock, size limit and timeout. It uses no user credentials or restriction bypass. Install optional dependency through the explicit in-editor consent prompt. Permission to reuse does not necessarily imply permission to download via a given service; follow source terms.
- Retains existing editor, caption, audio, export, local projects and manual publishing functionality. Buffer and RTX Fury integration remain out of scope.

## Source provenance
- Direct Minecraft/GTA segment paths and attribution: https://github.com/Prixeree/docuforge-assets (repository's stated CC BY 3.0 terms). These are segmented footage, not 13 unique original recordings. Check the source licence/rights before monetising.
- Jellevate direct clip links: https://jellevate.com/gameplay/ (publisher states use in edited monetised content is allowed; no standalone reupload/sale).
- Dope Gameplays YouTube descriptions describe reuse permission. Individual video links and attribution are in `dist/gameplay-catalog.json`. Verify permission for the actual method of downloading and publishing. Only authorised footage should be used. No guarantee of platform monetisation eligibility.

## Verification
- JavaScript syntax validation: six application scripts.
- Python server syntax compilation.
- Isolated Chromium DOM tests: exact 50/50 geometry, split canvas rendering using test frames, library category counts/search, silent playback controls, trim validation, stale export invalidation, banner placement, caption compilation, timeline looping formula, library cache/load success and failure using mock responses, headline preset, guides, mobile layout width, zero uncaught JS errors.
- Browser navigation to localhost was blocked by the execution environment, so actual network video fetching, Whisper transcription, real H.264 decoding/encoding, actual Windows launcher execution and physical iPhone tests are not verified. The MP4 exporter remains browser/hardware dependent. The optional YouTube downloader may require additional setup or fail on particular videos.

## Buffer publishing update
Added queue/draft/history filters and pagination, edit/reschedule actions, next
in queue, separate captions, cover-frame and Instagram options, and a direct
Buffer Community link (no in-app comment API). The connection persists across
browser reloads until the local server closes. API requests are tested with
mock responses, not real account credentials.

## Secure Buffer connection
- Validates the key before saving it using Windows user-scoped DPAPI outside the ZIP.
- Automatically reconnects on launch; retry and forget controls are available.
- No plaintext key is stored in projects, browser storage, or exported source.
- Windows DPAPI and actual Buffer authentication need a live Windows test.

Credential update: simulated save/restore/forget, expired-key retry and storage failure tests passed; real DPAPI test skipped on non-Windows. Existing isolated editor and mocked publishing tests passed. No live Buffer calls made.

## Buffer expiry display
- The connection summary displays the user-provided expiry date, prefilled to 15 December 2027. The date is editable when connecting a replacement key and stored in the same DPAPI-encrypted record. Previous encrypted keys are read without requiring re-entry; the legacy date is prefilled from the user-provided date. This is a reminder, not a provider-verified expiration.

## Local security maintenance
- Optional importer setup requires explicit in-editor permission; no background package installation.
- Local server rejects invalid Host and cross-origin requests, disables directory listings and framing.
- Buffer requests refuse redirects rather than forwarding authorization headers.
- No changes to Windows antivirus or existing features.


## Editor Workspace Update
- Separate Buffer account settings and per-video publishing; generated Shorts title and reset when selecting a different file.
- Kick import target dialog and direct editor import; remove repeated reminder while preserving installation consent and errors.
- Direct clip inspector, project-name rename, fullscreen preview.
- Preview-only safe zones with adjustable opacity and shared conservative area. Guidance sources: https://ads.tiktok.com/resources/help/article/tiktok-reservation-in-feed-ads-reach-frequency ; https://www.facebook.com/business/learn/lessons/create-fb-ig-reels ; https://support.google.com/google-ads/answer/9128498 . Estimates are not exact organic UI templates.
- Timeline trim start/end, undo/redo for trim operations and caption rebasing; no multi-segment NLE.
- 14 caption presets and optional Whisper Small; no synthetic whole-transcript timestamps when alignment fails. Phrase-level fallback remains approximate.
- Validation: eight application JS files passed Node syntax checks; isolated Chromium DOM and mock-media tests passed including new guide, trim/history, rename, inspector, Kick chooser and per-video publish resets. Python unit suite: 11 tests, 1 Windows-only skipped. Live download, actual speech recognition, actual video encoding, real Buffer posting and physical Windows testing were not performed in this environment.


Banner presets update: 72 curated Kick channels. Open Banner, search a streamer, then select their name to apply the banner. Custom usernames and PNGs still work. The picker works offline and is not a live ranking.


15 December 2026: Buffer shows a live days/hours/minutes/seconds countdown to the start of the saved expiration date, local time. The exact API expiry time is unknown. Date warnings update automatically. Kick banner presets were rechecked against Kick-specific sources (see BANNER-SOURCES.md); Jynxzi and Stable Ronaldo are excluded.

## Creator editor update
- New compact three-column editor with a full-width timeline; main/secondary/audio rows, split and ripple delete on the main track, undo/redo, and source-to-output time mapping. Independent multi-clip secondary editing and CapCut-style unrestricted multi-track editing are not implemented.
- 26 caption presets; 18 original synthesized sound effects, 12 original instrumental beds and 10 Kevin MacLeod creator-track selections (source links and CC BY 4.0 attribution). Import MP3/WAV, preview and place audio. No direct TikTok music catalogue API. Claims cannot be guaranteed away; check source terms.
- Auto Edit: Whisper transcription, simple mood keyword classification, audio-peak timed punch-ins/effects, selectable mood music, editable result. No advanced semantic/video understanding or guarantee of performance.
- 40 gameplay selections: Minecraft 10, Fortnite parkour 7, Fortnite gameplay 3, GTA 5 7, Jelly parkour 12, Rocket League 1. Some entries are segments from a single recording; some source permissions and media URLs require verification. Jelly thumbnails are source world previews, not necessarily exact frames. No invented entries to meet a quota. Cached gameplay loads without repeated downloads where available; network speed still depends on source and no benchmark was run.
- Kick thumbnail cards and newest-first sort, duration and views, fallback if no image returned. Full-canvas approximate platform guides; platform-specific publishing options. Existing Windows-encrypted Buffer key unchanged.
- Tests: isolated Chromium UI regression, split/delete/source mapping, generated audio decoding, mood/Auto Edit with mock speech, thumbnail/fallback, syntax and Python unit tests. Real media downloads, end-to-end H.264 exports, Whisper inference, Windows DPAPI and live publishing not verified.

## Manual Editor update — 15 December 2026
- Auto Edit removed from the UI; manual filters, visual effects and cut fades are available.
- Drop local video or audio on named timeline tracks; select a segment and press Delete; drag audio and trim segment edges. Main footage remains ripple-ordered and secondary footage remains matched to the edited duration.
- Music starts at zero and loops by default; preview stop is shared and cancels pending creator-music preview requests. TikTok music browsing links and user audio import are available, not a complete TikTok sound catalogue.
- Optional live Main / Secondary split percentages and presets (50/50, 65/35, 35/65), preview-only. The two proportions always sum to 100%.
- Compact icon play/pause transport, full-width desktop timeline, clearer preview guides with optional safe-area outline.
- Known limitations: not a full CapCut/After Effects clone; no arbitrary reordering of main segments or independent secondary segment trimming. Actual online media and Windows-specific/export tests require a real PC.

## Custom shortcuts and Kick feed update
- Timeline Shortcuts dialog: click an action's key, press the new combination, and save automatically. Per-action reset/unassign and reset all. Browser-reserved combinations and duplicate assignments are rejected. Preferences are in localStorage for the browser and local server origin; close old instances before starting so the normal port is reused.
- Kick feed defaults to newest / all time, with day/week/month filters and Load more to 60, 100, 150 when available. Supports canonical and query-string clip links, deduplicates results, and reports when the provider returns fewer than requested. No live provider test was performed.
- Isolated interface regressions, shortcut capture/dispatch/storage tests, and simulated 30/60-clip feed checks passed. Python suite: 12 tests run, one Windows-specific test skipped. No real publishing or encoding test.

## Playback and clip inspector update
- Fullscreen X control, play-click serialization, independent clip effect selection from the clip inspector.
- 4K-look colour and contrast preset (not real resolution enhancement).
- Text-only caption editor with explicit Save; original timing retained.
- Optional TikTok audio link import, using the existing opt-in local importer. Only use authorised sources; direct sound pages and live downloads may fail.
- F11 fullscreen preference (browser may intercept); Ctrl+Y redo, Ctrl+Shift+Z alternate.
- Reset settings keeps project name, media, saved credentials and custom shortcuts.
- Conservative safe zones: https://prelap.io/tools/safe-zone-checker and https://www.solidlabs.com/social-safe-zones (ads-derived approximations).
- Validation: application JS syntax and Python unit suite (11 passed, 1 Windows-specific skipped); isolated Chromium suite did not complete in this environment. No live TikTok download or MP4 encode verified.
