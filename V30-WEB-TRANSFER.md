# NStudio v30 → Web edition transfer notes
Prepared 17 December 2026 for ChatGPT Work (NStudio Web). Apply to the Web edition's own source; do not copy PC files.

## Layout changes to transfer
1. **Tool rail as grouped sections.** Replace the 2-column icon grid with a single column of icon+label buttons grouped Edit / Style / Output, with small uppercase captions on tall screens. Each button: `id="tab_<id>"`, SVG (18–20 px, stroke 1.8) + `<span>` label, `title` tooltip, blue active state (`#1a3458` background, `#5da0ff` icon, 3 px left marker). The rail scrolls only when the screen is too short; on short screens use compact icon+label rows (31 px) with captions hidden.
2. **Transport row** = current time (right-aligned to the play button) · round play/pause icon button · `/ total` · preview volume (speaker + slider). Remove the duplicate seek slider; the timeline is the scrubber. Keep the hidden `#seek` input for shortcuts/tests (`display:none`, `tabindex=-1`).
3. **Timeline header** = title + `position / total` on the left; Cover PNG, a labelled Zoom slider, icon-only jump-to-start/end buttons (SVG), a labelled track-area height slider, then Shortcuts / Reset on the right. Put the zoom slider inside a `<label id="timelineZoomLabel">Zoom <input></label>` so it reads as one control.
4. **Inspector header** on every panel (title + Reset), including Buffer which previously had none. Sliders inline with their exact-value box (`label:has(>.exactValue){display:flex;flex-wrap:nowrap}` with `#tools` specificity), glyph buttons for ratio/blur, styled sub-panels for timeline captions, caption blur and quick gameplay.
5. **One grid**: `main { grid-template-columns: <rail> minmax(0,1fr) <inspector>; grid-template-rows: 40px minmax(120px,1fr) 48px 34px <timeline-height> 26px }` with `article, aside { display: contents }` and explicit `grid-area` on `#tabs`, `#tools`, `.stageTop`, `#stage`, `.player`, `.selectionBar`, `.timeline`, `.hint`, `#msg`. Timeline and status bar span all columns.
6. **Phone:** rail flattened to one horizontal scrolling row (`.railGroup{display:contents}`), captions hidden; dock row (All tools / Timeline / Volume / Tools); tools as a split view with "Back to editing"; publishing hides the rail and shows the phone preview first; hide `#saveCover`, `#timelineZoomLabel`, `#timelineHeightLabel`, `#inspectorToggle`, `#railToggle`, `#layoutMode` on phones.
7. **Streamers browser** in full-width mode: cap `#streamers` to `max-width:1280px; margin:0 auto` so the Reset button doesn't float far right.
8. **Design tokens:** bg `#0e0f12`, panel `#16181c`, panel-2 `#1b1e23`, panel-3 `#22262c`, stroke `#2b2f36`, text `#eceef2`, muted `#8b919c`, blue `#3d8bfd`, blue-soft `#1a3458`; 8 px radius; 13 px Segoe UI/system font; thin dark scrollbars. Lanes: clip `#2f6fc4→#2b62b0`, audio `#2a7a70→#1f5e56`, captions `#8a6a2e→#6d5423`, secondary `#3b4f6b`.
9. **Phone-first (iPhone) priority:** keep 40 px minimum touch targets in the tools panel, 36 px in the dock, `env(safe-area-inset-bottom)` padding on the dock, and the `keyboardOpen` class logic from phone.js for the on-screen keyboard.

## Bug fixes to transfer
- `matchAudio` (Sync Clips): guard `scores[0]` before use so silent audio returns "No clear match. Try a manual offset." instead of a TypeError.
- Handlers that captured a base `draw`/`mix` before wrappers were installed must call through thunks (`() => draw()`), otherwise preview gain, caption rows and the clock lag one redraw behind.
- Keyboard: Space must activate focused `summary`, `a` and `[role=button]` controls outside the timeline instead of toggling playback.
- File drops outside the Main/Secondary/Audio tracks must be cancelled with a hint, never navigate away.
- Project restore: route the initial position through the seek handler (`sourceAt(0)`) so the playhead never lands in a deleted opening segment; re-apply music/SFX search filters after restoring settings.
- Deleting a caption selection must keep the selection if the delete was refused.
- Playhead, ruler and lanes must share one `--track-label` width.
- Remove the `body:has(textarea:focus)` preview-shrink rule on phones.

## Do not transfer
- DPAPI credential storage, `START-NSTUDIO.bat`, yt-dlp/FFmpeg installer paths, localhost server, Buffer key file location — PC-only.
- Keep the Web edition fully independent of the Windows PC; no PC companion or localhost dependency.
