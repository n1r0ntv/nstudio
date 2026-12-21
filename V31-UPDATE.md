# NStudio v31 — CapCut desktop layout + gameplay fix
17 December 2026. Base: v30. All edits in place in the NStudio folder; `_backup_v29_original` untouched. No ZIP created.

## Layout — real CapCut desktop arrangement (replaces the v30 left rail)
- **Top tabs**: Media · Text · Audio · Effects · AI Studio · Export, with a blue underline on the active tab. Project name and Reset / Projects / Export stay on the right of the header.
- **Left panel (320px)**: a **Start here** card with two big tiles — **Main video** and **Gameplay** — showing what's loaded, plus Swap and ratio buttons. Under it, sub-nav **chips** for the active tab (Media: Layout · Gameplay · Streamers · Trim · Clip · Projects; Text: Captions · Headline · Banner · Neon; Effects: Filters · Auto Edit · Safe zones; Export: Export · Publish · Published · Buffer), then that page's tools.
- **Centre**: large preview (1280px wide at 1600) with the stage header (ratio, Blur, Safe zones, Enlarge, fullscreen), transport (time · round play · total · volume) and the selection bar.
- **Contextual inspector**: double-click a clip (or Edit clip) opens the **Clip** panel on the **right** (360px) and the preview shrinks to fit; deselecting returns to the Media tab and the preview expands again. No manual show/hide toggles any more.
- **Timeline**: taller (30vh default, resizable), 40px lanes, 12px bold clip labels, visible drag bars, 2px playhead with a larger head, icon jump buttons, Cover PNG / Zoom / track-height on the right.
- **Full-width pages**: Streamers and Publish span the area next to the left panel; publishing keeps its composer + phone preview.
- **Phone**: top tabs hidden; preview (42vh), transport, selection bar, timeline, compact Main/Gameplay tiles, chips, dock. Tools open as a split sheet with Back to editing.
- **Laptop (1366×768)**: left panel 280px, all four timeline lanes visible without scrolling.

## Bug fixed
- **Gameplay went to the Main track when no main clip existed yet.** The Gameplay destination defaulted to Main on an empty editor, so the first gameplay landed on Main and was then wiped when you added your reaction clip. Now: the destination always defaults to **Secondary**; if you add gameplay before a main clip, it is held and placed **behind the main clip automatically** the moment one is added ("Gameplay ready. Now add your main clip"). Verified on every path (quick tile, dropdown, Preview dialog, staged placement).
- **YouTube gameplay clips (FC 27, Fortnite, Rocket League…) showed a scary "paste an MP4 URL" dialog when the download failed.** Root cause: YouTube answers yt-dlp with "Sign in to confirm you're not a bot" on this network; the server dropped that reason (any message mentioning "cookies" was discarded) and returned a bare "exit 1", then the UI opened the web-edition URL dialog. Fixed on both sides: the server now classifies the bot-check (`integrations.py`), and the UI shows a clear **"YouTube blocked this download"** headline with **Retry / Update importer / Choose video file** buttons — no URL dialog, no "web edition" text. The 12 bundled Minecraft/GTA loops still work offline. (Browser-cookie import was tested: Chrome locks its cookie DB and Edge uses app-bound encryption, so it is not a clean fix and was not added.)
- **Banner, Captions and Publish were hard to find.** They are now one click away as buttons in the Start-here card; the header **Export** button opens Publish when a finished MP4 exists.

## Preserved
All 19 pages are still reachable by id through `tab()` (verified one by one): every programmatic jump (double-click → Clip, export done → Publish, audio selection → Audio, Kick browser, shortcuts, reset) works unchanged. Project save/restore (`controls()` reads `#tools`), Buffer settings, AI Studio panel and publishing are untouched.

## Verification (on the HP ENVY x360, Ryzen 5 4500U, 8 GB)
- Browser, zero page errors at 1600×960, 1366×768 and 393×852: quick-start tiles; gameplay-first flow lands on Secondary; all 6 top tabs with the right chips; sub-chip navigation; contextual inspector open/close (320|1280|0 → 320|920|360 → back); Streamers and Publish full-width; split → select → delete → undo/redo; all 19 pages via `tab()`; shortcuts dialog (38 rows); real MP4 export (720p, 1.4 MB) landing on Publish; phone tools sheet.
- Python: **47/47 tests pass** (41 existing + 6 new AI tests added in parallel work).

## Not verified
- Export audio (bundled test loop is video-only), NVIDIA hardware path (integrated GPU here), Whisper captions, live Kick/Buffer, physical iPhone.
- The **CapCut Pro feature set** (keyframes, speed curves, masks, chroma key, stickers, etc.) is not part of this release — it needs new engine code; see the prioritised list in the chat summary.
