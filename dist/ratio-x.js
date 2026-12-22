"use strict";
// v1.0: "X · 1:1" preset in the aspect-ratio tools. X (Twitter) clips are square: one video,
// banner along the bottom edge (KICK logo + kick.com/name), like Kick's square watermark guide.
// TikTok / Reels / Shorts stay 9:16, where the banner sits on the split line.
(() => {
  const select = $("canvasRatio");
  if (!select) return;
  let xMode = false, before = null;   // what the layout was before X, so 9:16 can put it back
  const opt = new Option("X (Twitter) · 1:1 · banner at bottom", "x");
  select.insertBefore(opt, select.querySelector('option[value="1:1"]'));

  function applyX() {
    if (busy) return;
    if (!xMode) before = { split, views: views.map(v => v.slice()), width: $("width").value, bannerScale: $("bannerScale").value };
    if (split) mode(false);                 // square X clips use one video, not a split screen
    setCanvasRatio("1:1", { refresh: false });
    $("width").value = W;                   // banner spans the full width
    $("bannerScale").value = 100;
    // Fill the square with the video (no blurred bands or black bars), like Kick's square clips.
    setBlur(false);
    views[0] = [.5, .5, 1];
    bar = null;                             // default spot: bottom edge alone, split line once a split screen is on (edit.js layers)
    xMode = true; select.value = "x"; syncButtons();
    clearFinished(); estimate(); draw();
    if (typeof showStatus === "function") showStatus("X layout: square 1:1 with the banner along the bottom.");
  }
  function leaveX(key) {
    const was = xMode; xMode = false;
    setCanvasRatio(key);
    // Back to a vertical format: let the banner snap to the split line again.
    if (was && key !== "1:1") restoreBefore();
    syncButtons();
  }
  // Leaving X for a vertical format: bring back the split screen (gameplay) and sizes the user had.
  function restoreBefore() {
    const b = before; before = null; bar = null;
    if (b) {
      if (b.split && media[1] && !split) mode(true);
      b.views.forEach((v, i) => { if (views[i]) views[i] = v; });
      $("width").value = b.width; $("bannerScale").value = b.bannerScale;
      if (typeof estimate === "function") estimate();
    }
    clearFinished(); draw();
  }
  function syncButtons() {
    document.querySelectorAll("#clipRatioChoices button[data-ratio]").forEach(b => b.classList.toggle("active", xMode ? b.dataset.ratio === "x" : b.dataset.ratio === canvasRatio));
  }

  select.onchange = () => { if (busy) return; select.value === "x" ? applyX() : leaveX(select.value); };

  // Button in the Edit clip ratio grid too.
  const grid = $("clipRatioChoices");
  if (grid) {
    const b = document.createElement("button"), shape = document.createElement("span");
    b.type = "button"; b.dataset.ratio = "x"; b.title = "Square 1:1 for X, banner at the bottom";
    shape.className = "ratioGlyph"; shape.style.width = shape.style.height = "24px";
    b.append(shape, document.createTextNode("X 1:1"));
    b.onclick = applyX;
    grid.insertBefore(b, grid.querySelector('button[data-ratio="1:1"]'));
    for (const other of grid.querySelectorAll("button[data-ratio]")) if (other !== b) other.addEventListener("click", () => { if (xMode) { xMode = false; if (other.dataset.ratio !== "1:1") restoreBefore(); } syncButtons(); });
  }

  // Keep the label honest when the ratio changes somewhere else (reset, project load, presets).
  const base = window.setCanvasRatio;
  window.setCanvasRatio = function (key, opts) {
    const r = base.call(this, key, opts);
    if (key !== "1:1") xMode = false;
    if (xMode && select.value !== "x") select.value = "x";
    syncButtons();
    return r;
  };
  window.nstudioXLayout37 = { apply: applyX, get on() { return xMode; } };
})();
