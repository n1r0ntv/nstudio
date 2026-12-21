# NStudio v30 — CapCut-style workspace redesign + bug fixes
17 December 2026. PC base: v29 (Kick-FC27). No server, provider or credential changes. All edits are in place in the NStudio folder; the original v29 source is preserved in `_backup_v29_original`.

## Layout (new)
- Rebuilt the editor as a proper NLE frame: single-column tool rail on the left, large centred preview, clean transport row, selection bar, full-width timeline with a time ruler, and a status bar. The inspector sits on the right.
- Rail: grouped sections (Edit / Style / Output) with captions on tall screens, consistent icons, blue active state with a side marker, tooltips on every button. All 18 tools stay reachable; the rail only scrolls when the screen is too short. Laptop screens get compact icon+label rows; 1080p shows every tool.
- Transport: current time · round play button · total duration · preview volume. The duplicate seek slider is gone — the timeline (ruler + lanes) is the scrubber, as in CapCut / Premiere.
- Timeline header: title + duration left; Cover PNG, Zoom, jump-to-start/end icon buttons, track-area height, Shortcuts and Reset on the right.
- Inspector: consistent header (title + Reset) on every panel including Buffer; sliders sit inline with their exact-value box; ratio and blur choices use glyph buttons; styled sub-panels (timeline captions, caption blur, quick gameplay).
- Header: logo + "Made by n1r0ntv", centred editable project name, Reset settings / Projects / Export.
- Streamers browser takes the full workspace with a capped content column. Publishing: composer left, sticky phone preview right, sticky "Create post" header.
- Phone: preview, transport, selection bar, timeline, dock (All tools / Timeline / Volume / Tools), single scrolling tool row; tools open as a split view with Back to editing; publishing shows the phone preview first with the rail hidden.

## Bugs fixed (found in this session's audit)
- **engine.js — Sync Clips crashed on silent audio.** `matchAudio` dereferenced `scores[0]` before checking it existed, so a quiet section produced `Cannot read properties of undefined` instead of the intended "No clear match. Try a manual offset." Verified in-browser.
- **Stale `draw`/`mix` handler references** (edit.js, captions.js, manual-editor.js). Several `oninput`/`onchange` handlers captured the base `draw`/`mix` before later scripts wrapped them, so those controls skipped the preview-gain, caption-row refresh, clock and numeric-pair updates until the next full redraw. They now call through thunks. Affects: thickness/span/power, bandY, ratio, headline size/text/style/border/banner/width, clean view, intro, banner scale, headline width, caption cues/accents/emoji, guide outline, split-ratio overlay, main/second volume and mute.
- **segment-editor.js — dead selector** `#audioClipFields` (never existed) meant the audio-selection keep-alive branch never fired; it now targets `#mixer`.
- **studio.js — project restore could park the playhead inside a deleted opening segment** (it jumped to raw `start()`); it now routes through the seek handler (`sourceAt(0)`) after validating the trim.
- **shortcuts.js — Space hijacked `<summary>` and `[role=button]` controls** (Crop & rotate, Advanced timing, Headline colours, Platform options) and toggled playback instead of opening them. Space now activates the focused control outside the timeline. Verified in-browser.
- **manual-editor.js — dropping a file on the caption lane, ruler, preview or inspector navigated the tab away**, losing the edit (only the three original tracks had handlers). A document-level guard now cancels those drops and shows "Drop the file onto the Main, Secondary or Audio track." Verified in-browser on caption lane, ruler, stage, body and document.
- **studio.js — restored search boxes didn't re-render their lists** (Audio panel could show a filter string with an unfiltered list). The music/SFX filters re-apply after restore.
- **quick-actions.js — deleting a caption selection cleared the selection even when the delete was refused** (busy or invalid timing). The selection is now kept if the caption still exists.
- **Stylesheet debt:** studio.css was 1032 lines of stacked overrides from earlier versions (four `:root` blocks, six competing `main` grids, ~15 dead rule groups, unused classes). Replaced by one token set and one layout.
- **Playhead/ruler alignment:** lanes used a 98px label column while the playhead/ruler used 104px (3px on phones); both now share `--track-label`.
- **Old `body:has(textarea:focus)` rule** shrank the phone preview to 30% when typing; the keyboard-open class handles that now.
- Inline `style=` attributes that fought the stylesheet moved into CSS (blur controls, preset button, neon colour inputs, second-audio grid).

## Verification (this session, on the HP ENVY x360 — Ryzen 5 4500U, integrated Radeon, 8 GB)
- Python: **41/41 tests pass** in 2.8 s on Windows, including the real DPAPI round-trip and the Kick media tests (the previous "did not finish" was a Linux environment limitation).
- Browser (Chromium, in-app) at 1920×1080, 1600×960, 1366×768 and 393×852 with **zero page errors**: load main + gameplay; split at 3 s; select segment; ripple delete (12 s → 3 s); undo/redo; ruler ticks; clock; all 13 inspector tabs show exactly one section; shortcuts dialog (38 rows) opens/closes; layer picker; clear selection; 4 timeline lanes incl. captions; publishing workspace; streamers full-width browser; phone tools split view; phone publishing view.
- **Real MP4 export** (two runs): a 1.5 s split-screen clip and a 2 s edited timeline (split + delete) each rendered to a valid `NStudio-720p.mp4` (720×1280, 30 fps, ~7 Mbps) in ~2 s; `busy` reset, overlay closed, Publish tab opened with the file attached.
- Audit fixes verified in-browser: Sync Clips error message, Space on summary vs body, drop guard on five targets.

## Not verified / limitations
- The bundled test loop is video-only, so the **export audio path was not exercised with real audio** in this session (the editor's audio code is unchanged except for the stale-handler fix).
- Whisper caption generation, live Kick downloads and live Buffer posting were not run on this build (no network/credentials used during testing; nothing was published).
- NVIDIA hardware acceleration (RTX 3050) was not tested — this machine has integrated AMD graphics only. The 1080p layout was simulated by viewport size, not run on the gaming PC.
- Physical iPhone/touch hardware not tested; phone layout verified at a 393×852 viewport only.
- `_backup_v29_original` is a full copy of the previous `dist`, Python files and tests kept as the source backup; delete it once v30 is confirmed on both PCs.
