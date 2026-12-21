# NStudio v32 → Web edition transfer notes
Prepared 18 December 2026 for ChatGPT Work (NStudio Web). Apply to the Web edition's own source. Keep the Web edition independent of the Windows PC: no localhost server, no yt-dlp, no Python.

## Removed
- **Auto Edit** (`smartCuts` / `beats.js`): remove the page, its `pages`/`topTabs` entries, its chip and its `resetSection` case. Effects keeps Filters and Safe zones. Keep the defensive reads of `window.autoAccents || []` and `nstudioAutoZoom?.()` so old projects open cleanly. If the Web edition has an equivalent beat-detection panel, retire it in favour of AI Clips.

## What transfers as-is (browser code)
1. **AI Studio top tab + AI Clips page.** Add `aiClips: ["AI Clips", <icon path>]` to `pages`, `["ai", "AI Studio", ["aiClips"]]` to `topTabs`, `"aiClips"` to the `fullWidth` list in `tab()`, to the `#aiClips` exclusion in `controls()`, to the `browse` set in `phone.js`, to `keepsEditorSelection()` in `segment-editor.js`, and a `resetSection` case. `dist/ai-clips.js` builds the whole panel (link box, drop zone, settings grid, progress, clip cards) and can be copied unchanged; only the **server contract** below changes.
2. **Panel layout CSS** (`#aiClips …` block in `studio.css`, desktop + the `body:not(.large)` phone rules with the `#tools #aiClips` specificity so 42 px targets win).
3. **Edit-in-timeline handoff** (`dist/ai-clips-edit.js` → `nstudioApplyAiClip`): `captionEngine.transcribed(clip.words.map(w => [w.s, w.e, w.t]), duration)` is the reusable idea — the clip payload carries per-word timings relative to the clip, so captions and word-level styles come from the same engine the Web edition already has. Switch to single-video layout when no gameplay is loaded; set the trim; jump to Media.
4. **Follow-cam hook.** In the Web `picture()` wrapper, next to the per-frame zoom factor, read `window.nstudioFollowCam?.(time)` → `{x, y, zoom}` and apply/restore it inside the same `try/finally` as the zoom. Preview and export share that wrapper, so they stay identical. Keep `zoomScale ≈ 0.7` for the tracker-zoom → cover-zoom mapping.
5. **Batch export** (`nstudioExportAiClips`): snapshot → per clip apply + `exportVideo()` with `finish()` intercepted → restore. Reuse the Web edition's own export path and limits.
6. **Phone**: AI Clips is a "browse" page (full tool page via the dock picker), single-column cards, 42 px targets.

## What must be replaced (server contract)
The PC edition's `longform.py` / `vision.py` / `local_server.py` are **PC-only**. The Web edition needs these endpoints served by its own hosted backend (or an in-browser equivalent):

| PC route | Purpose | Web note |
|---|---|---|
| `POST /api/longform/import` `{url, permission}` → `{job}` | start a link download (yt-dlp) | Needs a server-side importer; the browser cannot download YouTube/Kick itself. Must be consent-gated and size-limited. |
| `POST /api/longform/import/file` raw body + `X-NStudio-Name` → `{job}` | file upload | Straight upload to storage; cap at the hosting plan's limit. |
| `GET /api/longform/job/<id>` → `{job:{state, progress, message, stage, result}}` | poll | Must be non-blocking (snapshot copy), never expose storage paths. |
| `POST /api/longform/analyze` `{source, count, min_len, target_len, max_len, model, language, focus, reframe}` → `{job}` | start analysis | Backend job queue; validate options server-side exactly like `_settings()`. |
| `POST /api/longform/cancel` / `delete` / `status` / `tools/install` | control | `tools/install` is PC-only (pip); drop it and report `tools.ready: true` always. |
| `GET /api/longform/sources` → `{sources:[…]}` | history | Persistent (server storage/DB), not memory. Each entry: `id, title, duration, bytes, url, dimensions, warning, started, analysis:{id, model, clips, score, language} \| null`. The Web edition must persist imports **and finished analyses** so a reload/redeploy keeps clips without re-analysis. |
| `POST /api/longform/delete` `{source}` or `{all:true}` | remove | `{all:true}` = Delete history: every video, every analysis. Refuse while a job is running. |
| `GET /api/longform/media/<id>` with HTTP Range | preview + handoff | Serve from storage with Range support so `<video #t=start>` and the File fetch work. |

**Analysis payload** (what `job.result` must contain once `state === "done"`): `source, title, duration, language, model, width, height, reframe_error, keywords[], settings{}` and `clips[]`, each clip = `{id, index, start, end, length, score (0–100), label (Strong/Good/Fair), text, hook, words[{s,e,t}] (relative to the clip), track[{t,x,y,zoom}] (normalised), parts{Pace,Energy,Hook,Focus}, titles[], hashtags[], caption}`.

**Scoring** can be ported 1:1 from `longform.py` (`score_candidates`, `energy_features`, `_drop_hallucinations`, `suggest_*`) — it is pure numpy/regex. **Transcription** must run server-side (faster-whisper on CPU int8 works) or with the browser's existing Whisper worker; the browser worker lacks word timestamps for long audio and would be slow for hours of video, so server-side is recommended. **Tracking** (`vision.py`: YuNet + YOLO11n via OpenCV DNN, 2 fps sampling, exponential smoothing, `to_editor_keyframes`) needs OpenCV on the server; the ONNX models are sha256-pinned in the file.

## Do not transfer
- `local_server.py` routes, `startup_tools.py`, the pip installer (`install_ai_tools`), `.nstudio-tools`, `.nstudio-models`, `.nstudio-longform` — PC-only. The Web edition must never depend on the user's PC (no companion, no localhost).
- The Playwright/in-app-browser test harness specifics; keep `tests/test_longform.py`'s **scorer/settings/validation** cases (pure functions) and `tests/ai_clips_ui.py`'s mocked-fetch assertions, which transfer directly since the mock is the same contract.
