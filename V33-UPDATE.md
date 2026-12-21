# NStudio v33 - Watermark

19 December 2026. Windows PC edition, based on v32. Start with the existing `START-NSTUDIO.bat`; no new setup or dependencies for the watermark. The independent Web edition is not deployed by this update; see `V33-WEB-TRANSFER.md`.

## Feature

Open **Text > Watermark**. New projects show **N1R0NTV V3** selected but disabled. Enable **Show watermark** to apply one editable layer over the entire output, after footage, effects, captions and split-screen composition. With the default disabled, the watermark adds nothing to the video.

- V3: N1R0NTV (digit 1 and digit 0, no @), 12.5% of frame width, centre X 50%, centre Y 79.3% from the top, 100% opacity, genuine RGB Overlay. At 1080 x 1920 the nominal glyph box is 135 x 39 pixels, centre (540, 1522.56); the relief extends beyond that box. The approved neutral embossed PNG supplies the default appearance.
- Five optional presets: Clean White, Subtle White, Outline, Minimal Spaced and Gold Embossed.
- Custom text, PNG/WebP image import (1.5 MiB maximum), size, opacity and position. Advanced style: font, weight, italic, spacing, fill, outline, glow, shadow, rotation and Overlay, Normal, Soft Light, Screen and Multiply blending.
- Click the mark in the preview to select it; drag to move or drag a corner handle to resize. The same numeric position/size controls stay available in the panel. Delete disables the layer, Reset or Restore N1R0NTV V3 restores the immutable default style. Save/delete custom presets.
- Project snapshots restore the watermark state; a new or pre-v33 project without a watermark remains watermark-free. Presets are remembered locally in the browser. The PC phone layout uses two-column preset chips and 42 px touch targets.

## Rendering

The same watermark painter runs in preview and the existing output composition pass. The canvas Overlay operation uses the normalised RGB formula per channel: `O = 2*B*S` for backdrop B <= 0.5; otherwise `O = 1-2*(1-B)*(1-S)`. Source alpha A and layer opacity P interpolate from B to O by A*P. A neutral 50% source leaves B unchanged; transparent pixels do not change the backdrop. The layer is not baked into imported footage or rendered into a full-length intermediate. No export profile, resolution, FPS, quality or audio setting was intentionally changed.

## Validation

**Verified during the preceding v33 implementation (recorded in the handoff):**

- In-app Chromium: Overlay formula within 1/255, 50% neutral unchanged, alpha interpolation and transparent pixels untouched; adaptive appearance on dark, light and coloured footage.
- Default measured rendered region: approximately 137 x 44 pixels centred at (541, 1523.5) on the 1080 x 1920 canvas, consistent with the nominal 135 x 39 glyph geometry plus relief.
- Real MP4 exports decoded with the editor's existing `openInput` / `CanvasSink`: watermark present at both 30 and 60 FPS, 9:16 and 16:9, and split-screen. The measured watermark region matched preview and export.
- Real mouse drag, corner-handle resize, save/reopen; phone-sized layout (not physical iPhone).
- The implementation corrected enabled-state access, percentage slider scaling, export composition detection, selection geometry before the first paint, resize pointer handling, and Delete/Reset integration with the quick-actions handlers.

**Verified in the finishing pass:**

- All **107 Python tests passed, 0 failures / 0 errors** using `python -m unittest discover -s tests -p "test_*.py"` (on this test sandbox the process-only `LOCALAPPDATA` value needed to point to the real Windows Local AppData directory so the existing FFmpeg CMD wrapper could find Python; no machine settings were changed).
- Preset fixture regenerated from the live source's actual JavaScript initializer using JavaScript evaluation; V3 now exposes `glyphAspectRatio` (135/39) rather than the unused `assetAspect` key. Fixture geometry and the full PNG signature and SHA-256 are tested. The bundled PNG SHA-256 matches the approved file from the reference ZIP byte-for-byte: `a5a12d8f45334096b3fd48621464a089220e00e8064d4ac8d6bf4ef5782eda0b`.
- Corrected the project-restore hook to disable the mark when a legacy project lacks a watermark field entirely (rather than inheriting the previous project's mark).
- Added `tests/watermark_ui.py`: a real-server Playwright regression at 1440 x 900 and 393 x 852. It checks registration under Text, default-off/default chip, exact live preset-fixture equality, painted 135 x 39 box, custom text, preset switching, snapshot and restore, V3 restore, disable and missing-field legacy restore. Syntax checked; execution pending because Playwright is not installed. With an already-installed Playwright and compatible Chrome/Chromium, run `python tests/watermark_ui.py` while port 8766 is free. It starts/stops its own actual loopback server; set `CHROMIUM` only to select an existing browser executable.
- The requested temporary server was started on 8766 and shut down. The in-app browser could not reach it from this sandbox (connection timed out), so no new browser/export run is claimed for this finishing pass. No changes to the running 8765 server.

## Installed size

Actual sizes of the four new runtime files, as installed:

| File | Bytes |
|---|---:|
| `dist/N1R0NTV-overlay.png` | 23,528 |
| `dist/watermark.js` | 16,285 |
| `dist/watermark-ui.js` | 7,971 |
| `dist/watermark-panel.js` | 14,768 |
| **Total** | **62,552 (61.09 KiB)** |

This is well below the 2 MiB budget; the small edits to existing app files and development tests/docs are separate. **0 new downloads, 0 new runtime dependencies, 0 paid tools.** Only the approved PNG is shipped from the reference archive. Reuses the browser canvas and bundled fonts; no models, extra render engine, or full-video watermark intermediate.

## Limitations

- Lemon Milk is not bundled; the approved V3 PNG provides the default look and editable text uses the existing Anton italic/skew approximation. Neither exact Lemon Milk identity nor exact CapCut slider/render equivalence is claimed.
- The previous implementation found a pre-existing sub-level footage antialiasing difference between preview and export; the watermark region itself matched. The entire frame is not asserted to be byte-identical after encoding.
- Physical iPhone / Safari, all possible user media and style combinations, and the independent hosted Web edition remain unverified. The new Playwright UI test, including the legacy restore correction, is not yet run.
