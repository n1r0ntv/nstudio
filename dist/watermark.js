"use strict";
// Watermark (v33): one editable text/image layer drawn in final-output coordinates,
// after footage, effects, captions and split compositing. Preview and export share
// paintWatermark(), so what you see is what exports. Default preset: N1R0NTV V3
// (12.5% of frame width, centred at 50% / 79.3% from the top, genuine RGB Overlay).
// No new dependencies: canvas text + the bundled fonts + the browser's own blend modes.
const watermark = (() => {
  const V3_ASSET = "N1R0NTV-overlay.png";            // approved V3 relief layer (1080x1920, transparent)
  const STORAGE = "nstudio.watermark.v1";
  const BLENDS = ["overlay", "normal", "soft-light", "screen", "multiply"];
  const FONTS = [["Anton", "Anton · condensed bold"], ["Lilita", "Lilita · rounded bold"], ["Barlow", "Barlow"], ["Arial", "Arial"], ["Georgia", "Georgia"], ["monospace", "Monospace"]];
  // Built-in presets. V3 is immutable; the others are editable starting points.
  const PRESETS = [
    { id: "n1r0ntv-v3", name: "N1R0NTV V3", locked: true, text: "N1R0NTV", widthFraction: 0.125, centerX: 0.5, centerY: 0.793, opacity: 1, rotation: 0,
      letterSpacing: 0, stroke: 0, strokeColor: "#000000", weight: "bold", italic: true, font: "Anton", fill: "#D1D1D1", blend: "overlay",
      shadow: { color: "#121212", opacity: 0.9, dx: 0.038, dy: 0.057, blur: 0.019 }, glow: { color: "#F5F5F5", opacity: 0.3, blur: 0.038 },
      asset: V3_ASSET, glyphAspectRatio: 135 / 39 },
    { id: "clean", name: "Clean White", text: "N1R0NTV", widthFraction: 0.125, centerX: 0.5, centerY: 0.793, opacity: 1, rotation: 0,
      letterSpacing: 0, stroke: 0, strokeColor: "#000000", weight: "bold", italic: false, font: "Anton", fill: "#FFFFFF", blend: "normal", shadow: null, glow: null },
    { id: "ghost", name: "Subtle White", text: "N1R0NTV", widthFraction: 0.125, centerX: 0.5, centerY: 0.793, opacity: 0.35, rotation: 0,
      letterSpacing: 0, stroke: 0, strokeColor: "#000000", weight: "normal", italic: false, font: "Barlow", fill: "#FFFFFF", blend: "normal", shadow: null, glow: null },
    { id: "outline", name: "Outline", text: "N1R0NTV", widthFraction: 0.125, centerX: 0.5, centerY: 0.793, opacity: 0.9, rotation: 0,
      letterSpacing: 0, stroke: 0.045, strokeColor: "#FFFFFF", weight: "bold", italic: false, font: "Anton", fill: "transparent", blend: "normal", shadow: null, glow: null },
    { id: "spaced", name: "Minimal Spaced", text: "N1R0NTV", widthFraction: 0.125, centerX: 0.5, centerY: 0.793, opacity: 0.85, rotation: 0,
      letterSpacing: 0.18, stroke: 0, strokeColor: "#000000", weight: "normal", italic: false, font: "Barlow", fill: "#FFFFFF", blend: "normal", shadow: null, glow: null },
    { id: "gold", name: "Gold Embossed", text: "N1R0NTV", widthFraction: 0.125, centerX: 0.5, centerY: 0.793, opacity: 1, rotation: 0,
      letterSpacing: 0, stroke: 0, strokeColor: "#000000", weight: "bold", italic: true, font: "Anton", fill: "#D9AB73", blend: "normal",
      shadow: { color: "#29190F", opacity: 0.8, dx: 0.04, dy: 0.07, blur: 0.025 }, glow: null },
  ];
  const clone = (o) => structuredClone(o);
  const clamp01 = (v) => Math.max(0, Math.min(1, +v || 0));

  const state = {
    enabled: false,               // new projects: default preset selected, watermark off until enabled
    presetId: "n1r0ntv-v3",
    style: clone(PRESETS[0]),     // the live, editable settings
    image: null,                  // {img, name, aspect, url} when a PNG/WebP is used instead of text
    userPresets: [],
  };
  try { // remember user presets and the last used preset across projects (browser-local, same origin)
    const saved = JSON.parse(localStorage.getItem(STORAGE) || "null");
    if (saved && Array.isArray(saved.userPresets)) state.userPresets = saved.userPresets.filter((p) => p && p.id && p.text != null).slice(0, 40);
    if (saved && typeof saved.lastPresetId === "string") state.presetId = saved.lastPresetId;
  } catch {}

  const persist = () => { try { localStorage.setItem(STORAGE, JSON.stringify({ userPresets: state.userPresets, lastPresetId: state.presetId })); } catch {} };

  function presets() { return PRESETS.concat(state.userPresets); }
  function findPreset(id) { return presets().find((p) => p.id === id) || PRESETS[0]; }

  function applyPreset(id, { keepText = false } = {}) {
    const p = findPreset(id);
    state.presetId = p.id;
    state.style = clone(p);
    delete state.style.locked;
    if (keepText) state.style.text = currentText();
    // A user preset may embed a data-URL image; built-ins never do.
    if (p.imageData) loadImage(p.imageData, p.imageName || "image").catch(() => {});
    else state.image = null;
    persist();
  }
  const currentText = () => state.style.text || "";

  // ---- Geometry: all in final-output units -----------------------------------
  // The layer box is sized by its width as a fraction of the frame width, keeping
  // the text/image aspect ratio; the centre is a fraction of the frame.
  function measure() {
    const s = state.style;
    const aspect = state.image ? state.image.aspect : textAspect(s);
    const w = Math.max(2, s.widthFraction * W);
    const h = Math.max(1, w / Math.max(0.05, aspect));
    return { w, h, cx: s.centerX * W, cy: s.centerY * H, aspect };
  }
  function fontSpec(s, px) {
    return `${s.italic ? "italic " : ""}${s.weight === "bold" ? "700" : s.weight === "normal" ? "400" : String(s.weight)} ${px}px "${s.font}", "Segoe UI", Arial, sans-serif`;
  }
  // Width/height of the rendered text, measured once per style signature (aspect = w/h).
  let aspectCache = { key: "", value: 3.46 };
  const scratch = document.createElement("canvas");
  // The V3 preset shows the approved relief layer when its wording/shape is untouched;
  // any custom wording or style edit falls back to live text with the bundled font.
  const usesV3Asset = (s = state.style) => !!s.asset && state.presetId === "n1r0ntv-v3" && !state.image && s.text === "N1R0NTV" && +s.letterSpacing === 0 && s.fill === "#D1D1D1" && !(s.stroke > 0);
  function textAspect(s) {
    if (usesV3Asset(s)) return assetImage ? assetImage.aspect : PRESETS[0].glyphAspectRatio;
    const key = JSON.stringify([s.text, s.font, s.weight, s.italic, s.letterSpacing]);
    if (aspectCache.key === key) return aspectCache.value;
    const c = scratch.getContext("2d");
    c.font = fontSpec(s, 100);
    const m = c.measureText(s.text || " ");
    const w = Math.max(1, m.width + (s.letterSpacing || 0) * 100 * Math.max(0, (s.text || " ").length - 1));
    const h = Math.max(1, (m.actualBoundingBoxAscent || 70) + (m.actualBoundingBoxDescent || 0) || 72);
    aspectCache = { key, value: w / h };
    return aspectCache.value;
  }

  // ---- Approved V3 relief layer (tiny PNG, ~23 KB) ----------------------------
  let assetImage = null, assetLoading = null;
  // The PNG is a full 1080x1920 canvas with the glyphs at the reference geometry
  // (135x39 centred at 540,1522) plus a relief margin around them. We crop the glyph
  // region + margin and draw it so the *glyphs* land at box.w x box.h; the margin
  // therefore extends slightly outside the box (as a real shadow/glow would).
  const GLYPH_W = 135, GLYPH_H = 39, MARGIN = 24;
  const ASSET_BOX = { x: 540 - GLYPH_W / 2 - MARGIN, y: 1522 - GLYPH_H / 2 - MARGIN, w: GLYPH_W + 2 * MARGIN, h: GLYPH_H + 2 * MARGIN };
  const ASSET_ASPECT = GLYPH_W / GLYPH_H;
  function loadAsset() {
    if (assetImage) return Promise.resolve(assetImage);
    if (assetLoading) return assetLoading;
    assetLoading = new Promise((ok, bad) => {
      const img = new Image();
      img.onload = () => { assetImage = { img, aspect: ASSET_ASPECT, natural: img.naturalWidth, height: img.naturalHeight }; ok(assetImage); if (typeof draw === "function") draw(); };
      img.onerror = () => bad(new Error("Watermark asset missing"));
      img.src = V3_ASSET;
    }).catch(() => null);
    return assetLoading;
  }

  async function loadImage(dataUrl, name) {
    const img = new Image();
    await new Promise((ok, bad) => { img.onload = ok; img.onerror = () => bad(new Error("Could not read this image.")); img.src = dataUrl; });
    state.image = { img, name, aspect: img.naturalWidth / img.naturalHeight, url: dataUrl };
  }
  function fileToDataUrl(file, limit = 1.5 * 1024 * 1024) {
    return new Promise((ok, bad) => {
      if (!/^image\/(png|webp)$/.test(file.type) && !/\.(png|webp)$/i.test(file.name)) return bad(new Error("Use a PNG or WebP image."));
      if (file.size > limit) return bad(new Error("Image is larger than 1.5 MB. Use a smaller PNG/WebP."));
      const r = new FileReader();
      r.onload = () => ok(String(r.result)); r.onerror = () => bad(new Error("Could not read this image."));
      r.readAsDataURL(file);
    });
  }

  // ---- Painting ----------------------------------------------------------------
  // The layer is rendered into its own small canvas (so shadows/glow/stroke and
  // rotation never bleed into the footage), then composited once with the chosen
  // blend. For 'overlay' the browser applies exactly the brief's formula per channel:
  // B<=.5 ? 2BS : 1-2(1-B)(1-S), interpolated by A*P. Transparent pixels stay untouched.
  const layerCanvas = document.createElement("canvas");
  let layerBox = null;             // last drawn box in output units (for selection + drag)
  function renderLayer(box) {
    // Render the glyph box plus a relief margin so shadows/glow are not clipped;
    // paint() then places the canvas so the glyph box sits exactly at box.
    const margin = (box.w / GLYPH_W) * MARGIN;
    const full = { w: box.w + 2 * margin, h: box.h + 2 * margin };
    const scale = Math.min(3, Math.max(1, Math.round((full.w / 135) * 3)));   // supersample for crisp relief
    layerCanvas.width = Math.max(1, Math.ceil(full.w * scale));
    layerCanvas.height = Math.max(1, Math.ceil(full.h * scale));
    const c = layerCanvas.getContext("2d");
    c.clearRect(0, 0, layerCanvas.width, layerCanvas.height);
    const s = state.style;
    if (state.image) {
      // Keep the image inside the glyph box (proportional); the margin stays transparent.
      c.drawImage(state.image.img, margin * scale, margin * scale, box.w * scale, box.h * scale);
      return { canvas: layerCanvas, scale, full };
    }
    if (usesV3Asset(s)) {
      // Source: glyph box + margin in the asset. Destination: same proportions here.
      c.drawImage(assetImage.img, ASSET_BOX.x, ASSET_BOX.y, ASSET_BOX.w, ASSET_BOX.h, 0, 0, layerCanvas.width, layerCanvas.height);
      return { canvas: layerCanvas, scale, full };
    }
    // Fit text to the glyph box width; its height follows from the measured aspect ratio.
    const fontPx = fitFontPx(s, box.w * scale, box.h * scale);
    c.font = fontSpec(s, fontPx);
    c.textAlign = "center"; c.textBaseline = "middle";
    c.letterSpacing = `${(s.letterSpacing || 0) * fontPx}px`;
    const cx = layerCanvas.width / 2, cy = layerCanvas.height / 2;
    const paintText = (fill, stroke, strokeW, blur, dx, dy, alpha) => {
      c.save();
      c.globalAlpha = alpha;
      if (blur > 0) c.filter = `blur(${blur}px)`;
      c.fillStyle = fill; c.strokeStyle = stroke || fill; c.lineWidth = strokeW || 0; c.lineJoin = "round";
      if (strokeW > 0 && stroke) c.strokeText(s.text, cx + dx, cy + dy);
      if (fill && fill !== "transparent") c.fillText(s.text, cx + dx, cy + dy);
      c.restore();
    };
    const gh = box.h * scale;   // glyph height; relative shadow/glow offsets are in glyph-height units
    if (s.shadow) paintText(s.shadow.color, null, 0, s.shadow.blur * gh, s.shadow.dx * gh, s.shadow.dy * gh, s.shadow.opacity);
    if (s.glow) paintText(s.glow.color, null, 0, s.glow.blur * gh, 0, 0, s.glow.opacity);
    paintText(s.fill, s.stroke > 0 ? s.strokeColor : null, s.stroke > 0 ? s.stroke * gh : 0, 0, 0, 0, 1);
    return { canvas: layerCanvas, scale, full };
  }
  // Largest font size whose rendered width fits the box width (height follows the aspect).
  function fitFontPx(s, maxW, maxH) {
    const c = scratch.getContext("2d");
    let lo = 4, hi = maxH * 1.2;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2; c.font = fontSpec(s, mid);
      const w = c.measureText(s.text || " ").width + (s.letterSpacing || 0) * mid * Math.max(0, (s.text || " ").length - 1);
      if (w <= maxW) lo = mid; else hi = mid;
    }
    return lo;
  }

  function paint(c) {
    // Preview paints are skipped while an export is running (the preview is inert then);
    // composition paints (paintOutput) must always go through.
    const composing = api.isComposing ? api.isComposing() : !!renderedSources;
    if (!state.enabled || (busy && !composing)) return;
    layerBox = null;
    const s = state.style;
    if (!state.image && !(s.text || "").trim()) return;
    const box = measure();
    const { canvas, full } = renderLayer(box);
    // The layer canvas is glyph box + margin; centre it on the glyph centre so the
    // glyphs land exactly in box, with relief extending slightly beyond.
    c.save();
    c.globalCompositeOperation = BLENDS.includes(s.blend) ? s.blend : "overlay";
    c.globalAlpha = clamp01(s.opacity);
    c.translate(box.cx, box.cy);
    if (s.rotation) c.rotate((s.rotation * Math.PI) / 180);
    c.drawImage(canvas, -full.w / 2, -full.h / 2, full.w, full.h);
    c.restore();
    layerBox = { x: box.cx - box.w / 2, y: box.cy - box.h / 2, w: box.w, h: box.h, cx: box.cx, cy: box.cy };
  }

  // ---- Editing ----------------------------------------------------------------
  function moveBy(dx, dy) { const s = state.style; s.centerX = clamp01(s.centerX + dx / W); s.centerY = clamp01(s.centerY + dy / H); }
  function scaleBy(f) { const s = state.style; s.widthFraction = Math.max(0.02, Math.min(0.9, s.widthFraction * f)); }
  function set(key, value) {
    const s = state.style;
    if (key === "shadow" || key === "glow") { s[key] = value ? { ...s[key], ...value } : null; return; }
    if (key in s) s[key] = value;
    if (key === "text") { s.asset = null; }   // custom wording stops using the fixed V3 relief layer
  }
  function savePreset(name) {
    const p = clone(state.style); p.id = "user-" + Date.now().toString(36); p.name = String(name || "My preset").slice(0, 40); p.user = true; p.locked = false;
    if (state.image) { p.imageData = state.image.url; p.imageName = state.image.name; }
    state.userPresets = [p, ...state.userPresets.filter((x) => x.name !== p.name)].slice(0, 40);
    state.presetId = p.id; persist(); return p;
  }
  function deletePreset(id) { state.userPresets = state.userPresets.filter((p) => p.id !== id); if (state.presetId === id) applyPreset("n1r0ntv-v3"); persist(); }
  function restoreV3() { applyPreset("n1r0ntv-v3"); state.image = null; }

  // ---- Persistence in saved projects ------------------------------------------
  // Store only plain settings (and the image as a data URL only if a custom one is used).
  function save() {
    if (!state.enabled && state.presetId === "n1r0ntv-v3" && !state.image) return null;   // watermark-free projects stay watermark-free
    return { enabled: state.enabled, presetId: state.presetId, style: clone(state.style), image: state.image ? { url: state.image.url, name: state.image.name, aspect: state.image.aspect } : null };
  }
  async function restore(v) {
    if (!v || typeof v !== "object") { state.enabled = false; state.image = null; applyPreset("n1r0ntv-v3"); return; }
    state.enabled = !!v.enabled; state.presetId = typeof v.presetId === "string" ? v.presetId : "n1r0ntv-v3";
    state.style = v.style && typeof v.style === "object" ? { ...clone(findPreset(state.presetId)), ...clone(v.style) } : clone(findPreset(state.presetId));
    state.image = null;
    if (v.image && typeof v.image.url === "string" && /^data:image\/(png|webp);base64,/.test(v.image.url)) { try { await loadImage(v.image.url, v.image.name || "image"); } catch {} }
  }

  loadAsset();
  const api = { state, PRESETS, BLENDS, FONTS, presets, findPreset, applyPreset, restoreV3, paint, measure, moveBy, scaleBy, set, savePreset, deletePreset, loadImage, fileToDataUrl,
    save, restore, get box() { return layerBox; }, textAspect, loadAsset, get asset() { return assetImage; }, ASSET_BOX, isComposing: null };
  return api;
})();
