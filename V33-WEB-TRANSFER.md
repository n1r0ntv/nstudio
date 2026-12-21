# NStudio v33 - Web edition transfer

19 December 2026. Transfer the applicable watermark feature into the separate hosted Web edition's own codebase. The Web edition must remain independent of the Windows PC; it cannot use a PC companion or loopback endpoints. These are transfer instructions, not a deployed update.

## Browser code and asset

1. Transfer `dist/watermark.js`, `dist/watermark-ui.js`, `dist/watermark-panel.js` and the approved `dist/N1R0NTV-overlay.png` (23,528 bytes). Keep the V3 preset, five optional presets, disabled-by-default state, immutable restore, image limits and user preset persistence. Reuse the Web edition's existing licensed bundled fonts; Lemon Milk is not provided.
2. In the Web equivalent of `index.html`, add the `#watermark` panel section and script references with version 33 (or its cache-busting equivalent). Load engine, integration and panel in that order **after** the existing render, selection, project, shortcut and quick-action handlers.
3. In the Web equivalent of `studio.js`, register Watermark in `pages` and under the Text tab. Exclude its inputs from generic `controls()` project settings because its own snapshot stores them. Map `wm` to Watermark in the selection-panel map (PC `segment-editor.js`); add the reset case (PC `workspace.js`) and retain the `watermark-ui.js` Delete/reset bindings.
4. Port the `.wm*` CSS, including 42 px touch targets and two-column chips for phone widths. Use the existing phone tool picker and verify panel scrolling, direct touch drag/resize and accessible controls on iPhone.

## Composition and storage

- Adapt the integration hooks to the Web edition's real `paintOutput` and `draw` equivalents, using its existing final-output dimensions and composition pipeline. Paint once after footage, colour/effects, captions and split compositing, during both preview and export. Preserve the explicit composition flag so busy export frames do not skip the mark. Do not hard-code export FPS, bitrate, codec or resolution.
- Canvas `globalCompositeOperation` implements the RGB blend (Overlay uses `"overlay"`, Normal uses the standard source-over operation when adapting another renderer). Blend each normalised backdrop channel B and source channel S as `O = 2*B*S` when B <= .5, otherwise `O = 1-2*(1-B)*(1-S)`. Interpolate the output from B toward O by source alpha A times layer opacity P. Neutral S=.5 leaves B unchanged; A=0 leaves the pixel untouched. Apply layer opacity just once, and restore canvas context after painting. Retain the same compositing formula if the hosted exporter is not canvas-based; do not replace it with an ordinary opacity overlay.
- Measure V3 glyph width as 12.5% of output frame width, centre at (50%, 79.3% from top), glyph aspect ratio 135/39, proportion-preserving scaling, full output duration. Include the small relief margin. No watermark is applied when disabled.
- Preserve the Web edition's own project persistence and storage. Store plain watermark settings in its project snapshot (and image data only for user-imported images); an old project with a missing field must restore to disabled. Browser-local user presets are origin-specific. No reference archive or duplicate fonts, dependencies, or extra media intermediates are required.

## Verification checklist before releasing Web v33

- Check the approved PNG digest and preset fixture, geometry and compositing math; test dark/mid/light/coloured footage, transparent regions and neutral source values.
- Test preview and decoded real MP4 outputs at 30 and 60 FPS, portrait/landscape and split/single layouts. Check disabled output, custom text/image, advanced styles, selection drag/resize, Delete/Reset and saved-project persistence, including pre-v33 projects.
- Port the same unit assertions and real UI test to the Web runner; verify phone-sized targets and scroll layout on a physical iPhone/Safari where possible.
- Keep the Web release separate and report actual verification and deployment status. Do not claim exact CapCut or Lemon Milk equivalence.

## Do not transfer

PC-only `local_server.py`, Python launchers, installed tools, model/cache folders, the 8766 test server or its temporary reference extraction. No Windows filesystem paths, local API routes, new downloads or paid services belong in the hosted edition.
