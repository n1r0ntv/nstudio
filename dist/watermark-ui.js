"use strict";
// Watermark integration (v33). Hooks the single watermark painter into the shared
// composition so preview and export are identical, and adds it as a selectable,
// draggable, resizable layer using the editor's existing selection machinery.
(() => {
  // 1. Render: last, after footage, effects, captions and split compositing.
  //    Painted while an "in export composition" flag is set, because paintOutput's own
  //    finally block has already cleared outputTime/renderedSources by the time it returns.
  let inComposition = false;
  const basePaintOutput = paintOutput;
  paintOutput = function (c, sources, time) { inComposition = true; try { basePaintOutput(c, sources, time); watermark.paint(c); } finally { inComposition = false; } };
  const baseDraw = draw;
  draw = function () { baseDraw(); if (!inComposition) watermark.paint(previewContext); };
  watermark.isComposing = () => inComposition;
  // 2. Selection: "wm" is a layer key like bar/cap/cue/line.
  layerNames.wm = "Watermark";
  $("layerPicker").add(new Option("Watermark", "wm"));
  const baseSelectionRect = selectionRect;
  selectionRect = function (k = selectedLayer) {
    if (k !== "wm") return baseSelectionRect(k);
    if (!watermark.state.enabled) return null;
    // drawSelection runs inside the draw chain before the watermark has painted this
    // frame, so derive the box from the current style instead of the last paint.
    const b = watermark.box || watermark.measure();
    return [b.x ?? b.cx - b.w / 2, b.y ?? b.cy - b.h / 2, b.w, b.h];
  };

  const basePointerDown = cv.onpointerdown;
  cv.onpointerdown = function (e) {
    if (busy || e.button !== 0 || $("stage").classList.contains("previewFull")) return basePointerDown(e);
    if (watermark.state.enabled && watermark.box && !safeGuideEnabled) {
      // With the watermark already selected, let the (wider) resize handles win first.
      if (selectedLayer === "wm" && beginResize(e)) return;
      const [x, y] = point(e), b = watermark.box;
      // Like captions/headline: a hit on the mark selects it, above the footage below.
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        e.preventDefault();
        selectLayer("wm");
        drag = { k: "wm", x, y, dx: 0, dy: 0, geometry: null, b: [b.x, b.y, b.w, b.h], h: topH(), v: null };
        cv.setPointerCapture(e.pointerId);
        return;
      }
    }
    return basePointerDown(e);
  };
  const basePointerMove = cv.onpointermove;
  cv.onpointermove = function (e) {
    if (drag?.k !== "wm") return basePointerMove(e);
    if (drag.resize) { resizeSelected(...point(e)); return; }   // corner-handle resize
    const [x, y] = point(e), dx = x - drag.x, dy = y - drag.y;
    watermark.moveBy(dx - drag.dx, dy - drag.dy);
    drag.dx = dx; drag.dy = dy; drag.moved = true;
    clearFinished(); draw();
  };
  cv.addEventListener("pointerup", () => { if (drag?.k === "wm" && drag.moved) { showStatus("Watermark moved."); if (typeof syncWatermarkUI === "function") syncWatermarkUI(); } }, true);

  // 3. Resize through the selection handles. The stock hit radius (10 canvas px) is
  //    ~2 screen px at preview zoom, far too tight for a 135px mark; use a screen-
  //    sized radius for the watermark so the corner handles are grabable.
  const baseBeginResize = beginResize;
  beginResize = function (e) {
    if (selectedLayer !== "wm" || !watermark.state.enabled) return baseBeginResize(e);
    if (busy || previewClean() || safeGuideEnabled || previewClock()?.paused === false) return false;
    const r = selectionRect("wm"); if (!r) return false;
    const [px, py] = point(e), radius = 10 * W / Math.max(1, cv.getBoundingClientRect().width);   // 10 screen px
    const hit = handles(r, "wm").find(([a, b]) => Math.hypot(px - a, py - b) <= radius);
    if (!hit) return false;
    drag = { k: "wm", resize: true, x: px, y: py, center: [r[0] + r[2] / 2, r[1] + r[3] / 2], rect: r.slice(), widthFraction: watermark.state.style.widthFraction };
    cv.setPointerCapture(e.pointerId); e.preventDefault(); return true;
  };
  const baseResizeSelected = resizeSelected;
  resizeSelected = function (x, y) {
    const d = drag;
    if (d.k !== "wm") return baseResizeSelected(x, y);
    const [cx, cy] = d.center, scale = Math.max(.05, Math.hypot(x - cx, y - cy) / Math.max(1, Math.hypot(d.x - cx, d.y - cy)));
    watermark.state.style.widthFraction = clamp(d.widthFraction * scale, 0.02, 0.9);
    clearFinished(); draw();
    if (typeof syncWatermarkUI === "function") syncWatermarkUI();   // keep the Size readout live while dragging
  };
  cv.addEventListener("pointerup", () => { if (drag?.k === "wm" && drag.resize) { drag = null; if (typeof syncWatermarkUI === "function") syncWatermarkUI(); } }, true);

  // 4. Delete key / Delete button disables the watermark, like removing any other layer.
  //    quick-actions.js holds deleteSelection by closure, so hook the DOM handlers it bound,
  //    and keep the buttons enabled while the watermark is the selected layer.
  const syncIfAny = () => { if (typeof syncWatermarkUI === "function") syncWatermarkUI(); };
  const wrapClick = (id, guard) => { const el = $(id); if (!el) return; const prior = el.onclick; el.onclick = function (ev) { if (selectedLayer === "wm") return guard(ev); return prior?.call(this, ev); }; };
  wrapClick("deleteSegment", () => { if (busy) return; watermark.state.enabled = false; clearSelection(); clearFinished(); draw(); syncIfAny(); showStatus("Watermark removed."); });
  wrapClick("previewDelete", () => { if (busy) return; watermark.state.enabled = false; clearSelection(); clearFinished(); draw(); syncIfAny(); showStatus("Watermark removed."); });
  // 4b. Keyboard Delete: shortcuts.js routes through window.nstudioQuickAction('delete'),
  //     which calls quick-actions' own deleteSelection by closure. Intercept there.
  const baseQuick = window.nstudioQuickAction;
  if (typeof baseQuick === "function") {
    window.nstudioQuickAction = function (id) {
      if ((id === "delete" || id === "deleteAlt") && selectedLayer === "wm") { if (!busy) { watermark.state.enabled = false; clearSelection(); clearFinished(); draw(); syncIfAny(); showStatus("Watermark removed."); } return true; }
      return baseQuick.call(this, id);
    };
  }
  const baseUpdateTimeline = updateTimeline;
  updateTimeline = function () { baseUpdateTimeline(); if (selectedLayer === "wm" && watermark.state.enabled) { $("deleteSegment").disabled = !!busy; $("previewDelete").disabled = !!busy; } };

  // 5. Reset layer restores the immutable V3 preset.
  wrapClick("resetLayer", () => { watermark.restoreV3(); clearFinished(); draw(); syncIfAny(); showStatus("Watermark reset to N1R0NTV V3."); });

  // 6. Projects: saved with the snapshot, restored on open; watermark-free stays free.
  const baseSnapshot = projectSnapshot;
  projectSnapshot = function () { const s = baseSnapshot(); s.watermark = watermark.save(); return s; };
  const baseRestoreTimeline = restoreTimelineMedia;
  restoreTimelineMedia = async function (v) {
    await baseRestoreTimeline(v);
    // The project payload is not passed here; read the watermark piece from the
    // snapshot the opener stored just before restoring (see openSavedProject wrapper).
    // Legacy projects have no watermark field; restore(undefined) disables it.
    if (window.__openingProject) {
      await watermark.restore(window.__openingProject.watermark);
      if (typeof syncWatermarkUI === "function") syncWatermarkUI();
      draw();
    }
  };
  const baseOpenSaved = openSavedProject;
  openSavedProject = async function (k) {
    try { window.__openingProject = await db("get", k); } catch { window.__openingProject = null; }
    try { return await baseOpenSaved(k); } finally { window.__openingProject = null; }
  };

  // 7. Publish "current edit" previews use paintOutput too, so they pick the watermark up automatically.
  window.nstudioWatermark = watermark;
})();
