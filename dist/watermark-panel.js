"use strict";
// Watermark panel (v33): simple by default — on/off, preset, text, size, position —
// with advanced styling and image import folded away. Lives in #watermark.
(() => {
  const section = $("watermark");
  if (!section) return;
  const wm = watermark;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (id, label, fn, cls) => { const b = el("button", cls, label); b.type = "button"; if (id) b.id = id; b.onclick = fn; return b; };
  const touch = () => { clearFinished(); draw(); };

  // ---- Skeleton --------------------------------------------------------------
  const heading = section.querySelector(".panelHeading") || section.querySelector("h2");
  const intro = el("p", "panelIntro", "One small mark over the whole video, drawn after everything else so it adapts to the footage. Preview and export match.");
  const top = el("div", "wmTop");
  const toggleLabel = el("label", "checkRow wmToggle"); const toggle = el("input"); toggle.type = "checkbox"; toggle.id = "wmEnabled";
  toggleLabel.append(toggle, document.createTextNode(" Show watermark"));
  const presetSelect = el("select"); presetSelect.id = "wmPreset"; presetSelect.setAttribute("aria-label", "Watermark preset");
  top.append(toggleLabel, presetSelect);

  // Preset chips with small live previews (drawn on tiny canvases).
  const chips = el("div", "wmPresets"); chips.setAttribute("role", "list");

  const body = el("div", "wmBody");
  const grid = el("div", "wmGrid");
  const field = (id, label, type, min, max, step, value) => { const l = el("label", null, label); const i = el("input"); i.type = type; i.id = id; if (min != null) i.min = min; if (max != null) i.max = max; if (step != null) i.step = step; i.value = value; l.append(i); return l; };
  const textLabel = el("label", "wmWide", "Text"); const textInput = el("input"); textInput.type = "text"; textInput.id = "wmText"; textInput.maxLength = 40; textInput.autocomplete = "off"; textLabel.append(textInput);
  const sizeRange = field("wmSize", "Size · % of frame width", "range", 2, 90, 0.5, 12.5);
  const sizeOut = el("output"); sizeRange.append(sizeOut);
  const opRange = field("wmOpacity", "Opacity", "range", 0, 100, 1, 100);
  const opOut = el("output"); opRange.append(opOut);
  const xRange = field("wmX", "Position · horizontal", "range", 0, 100, 0.1, 50);
  const yRange = field("wmY", "Position · vertical", "range", 0, 100, 0.1, 79.3);
  grid.append(textLabel, sizeRange, opRange, xRange, yRange);
  body.append(grid);

  const imageRow = el("div", "row wmImage");
  const imagePick = el("label", "pick", "Use a PNG / WebP image instead of text"); const imageInput = el("input"); imageInput.type = "file"; imageInput.id = "wmImageFile"; imageInput.accept = "image/png,image/webp"; imagePick.append(imageInput);
  const imageClear = btn("wmImageClear", "Back to text", () => { wm.state.image = null; touch(); sync(); }, "quietButton"); imageClear.hidden = true;
  imageRow.append(imagePick, imageClear);
  body.append(imageRow);

  // Advanced (folded away by default).
  const adv = el("details", "wmAdvanced"); adv.append(el("summary", null, "Advanced style"));
  const advGrid = el("div", "wmGrid");
  const fontLabel = el("label", null, "Font"); const fontSelect = el("select"); fontSelect.id = "wmFont"; for (const [f, label] of wm.FONTS) fontSelect.add(new Option(label, f)); fontLabel.append(fontSelect);
  const blendLabel = el("label", null, "Blend"); const blendSelect = el("select"); blendSelect.id = "wmBlend";
  for (const [v, l] of [["overlay", "Overlay · adapts to footage"], ["normal", "Normal"], ["soft-light", "Soft Light"], ["screen", "Screen"], ["multiply", "Multiply"]]) blendSelect.add(new Option(l, v));
  blendLabel.append(blendSelect);
  const weightLabel = el("label", null, "Weight"); const weightSelect = el("select"); weightSelect.id = "wmWeight"; weightSelect.add(new Option("Bold", "bold")); weightSelect.add(new Option("Normal", "normal")); weightLabel.append(weightSelect);
  const italicLabel = el("label", "checkRow"); const italicBox = el("input"); italicBox.type = "checkbox"; italicBox.id = "wmItalic"; italicLabel.append(italicBox, document.createTextNode(" Italic"));
  const spacingRange = field("wmSpacing", "Letter spacing", "range", -0.1, 0.6, 0.01, 0);
  const rotRange = field("wmRotation", "Rotation · degrees", "range", -180, 180, 1, 0);
  const fillLabel = el("label", null, "Fill colour"); const fillInput = el("input"); fillInput.type = "color"; fillInput.id = "wmFill"; fillLabel.append(fillInput);
  const strokeRange = field("wmStroke", "Outline width", "range", 0, 0.2, 0.005, 0);
  const strokeLabel = el("label", null, "Outline colour"); const strokeInput = el("input"); strokeInput.type = "color"; strokeInput.id = "wmStrokeColor"; strokeLabel.append(strokeInput);
  const glowLabel = el("label", "checkRow"); const glowBox = el("input"); glowBox.type = "checkbox"; glowBox.id = "wmGlowOn"; glowLabel.append(glowBox, document.createTextNode(" Glow"));
  const glowColorLabel = el("label", null, "Glow colour"); const glowColor = el("input"); glowColor.type = "color"; glowColor.id = "wmGlowColor"; glowColorLabel.append(glowColor);
  const glowOpRange = field("wmGlowOpacity", "Glow strength", "range", 0, 100, 1, 30);
  const shadowLabel = el("label", "checkRow"); const shadowBox = el("input"); shadowBox.type = "checkbox"; shadowBox.id = "wmShadowOn"; shadowLabel.append(shadowBox, document.createTextNode(" Shadow"));
  const shadowColorLabel = el("label", null, "Shadow colour"); const shadowColor = el("input"); shadowColor.type = "color"; shadowColor.id = "wmShadowColor"; shadowColorLabel.append(shadowColor);
  const shadowOpRange = field("wmShadowOpacity", "Shadow strength", "range", 0, 100, 1, 90);
  advGrid.append(fontLabel, blendLabel, weightLabel, italicLabel, spacingRange, rotRange, fillLabel, strokeRange, strokeLabel, glowLabel, glowColorLabel, glowOpRange, shadowLabel, shadowColorLabel, shadowOpRange);
  adv.append(advGrid);

  const presetRow = el("div", "row wmPresetRow");
  const saveName = el("input"); saveName.type = "text"; saveName.id = "wmSaveName"; saveName.placeholder = "Preset name"; saveName.maxLength = 40;
  const saveBtn = btn("wmSavePreset", "Save as preset", () => { const p = wm.savePreset(saveName.value.trim() || "My preset"); saveName.value = ""; rebuildPresets(); sync(); showStatus('Saved preset "' + p.name + '".'); });
  const delBtn = btn("wmDeletePreset", "Delete preset", async () => { const p = wm.findPreset(wm.state.presetId); if (!p.user) return showStatus("Built-in presets cannot be deleted."); if (!await nConfirm('Delete preset "' + p.name + '"?')) return; wm.deletePreset(p.id); rebuildPresets(); sync(); showStatus("Preset deleted."); }, "quietButton");
  const restoreBtn = btn("wmRestoreV3", "Restore N1R0NTV V3", () => { wm.restoreV3(); rebuildPresets(); sync(); touch(); showStatus("Watermark reset to N1R0NTV V3."); }, "quietButton");
  presetRow.append(saveName, saveBtn, delBtn, restoreBtn);

  section.replaceChildren(heading, intro, top, chips, body, adv, presetRow);

  // ---- Preset chips with live previews -------------------------------------------
  const previews = new Map();
  function drawPreview(canvas, p) {
    const c = canvas.getContext("2d"); const w = canvas.width, h = canvas.height;
    // A split dark / warm / coloured backdrop shows how the blend adapts.
    c.fillStyle = "#1c2740"; c.fillRect(0, 0, w, h / 2);
    c.fillStyle = "#c9a27a"; c.fillRect(0, h / 2, w, h / 2);
    c.fillStyle = "#6e2b2b"; c.fillRect(w * 0.66, 0, w * 0.34, h);
    // Fit the text to ~62% of the chip width, centred, like the reference thumbnail.
    const s = p, targetW = w * 0.62, gh0 = 40;
    c.save();
    c.font = `${s.italic ? "italic " : ""}${s.weight === "bold" ? "700" : "400"} ${gh0}px "${s.font}", Arial, sans-serif`;
    c.letterSpacing = `${(s.letterSpacing || 0) * gh0}px`;
    const m = c.measureText(s.text || " "), fit = targetW / Math.max(1, m.width);
    const gh = gh0 * fit, cx = w / 2, cy = h * 0.55;
    c.font = `${s.italic ? "italic " : ""}${s.weight === "bold" ? "700" : "400"} ${gh}px "${s.font}", Arial, sans-serif`;
    c.letterSpacing = `${(s.letterSpacing || 0) * gh}px`;
    c.textAlign = "center"; c.textBaseline = "middle";
    const op = s.opacity ?? 1;
    c.globalCompositeOperation = s.blend || "overlay"; c.globalAlpha = op;
    if (s.shadow) { c.save(); c.globalAlpha = op * s.shadow.opacity; c.filter = `blur(${Math.max(0.4, s.shadow.blur * gh)}px)`; c.fillStyle = s.shadow.color; c.fillText(s.text, cx + s.shadow.dx * gh, cy + s.shadow.dy * gh); c.restore(); }
    if (s.glow) { c.save(); c.globalAlpha = op * s.glow.opacity; c.filter = `blur(${Math.max(0.6, s.glow.blur * gh)}px)`; c.fillStyle = s.glow.color; c.fillText(s.text, cx, cy); c.restore(); }
    if (s.stroke > 0) { c.lineWidth = s.stroke * gh; c.strokeStyle = s.strokeColor || "#fff"; c.lineJoin = "round"; c.strokeText(s.text, cx, cy); }
    if (s.fill !== "transparent") { c.fillStyle = s.fill || "#fff"; c.fillText(s.text, cx, cy); }
    c.restore();
  }
  function rebuildPresets() {
    chips.replaceChildren(); presetSelect.replaceChildren();
    for (const p of wm.presets()) {
      const chip = el("button", "wmChip"); chip.type = "button"; chip.dataset.preset = p.id; chip.setAttribute("role", "listitem");
      chip.title = p.locked ? p.name + " · default" : p.name + (p.user ? " · your preset" : "");
      const cv = el("canvas", "wmChipPreview"); cv.width = 150; cv.height = 40; drawPreview(cv, p);
      chip.append(cv, el("span", "wmChipName", p.name + (p.id === "n1r0ntv-v3" ? " · default" : "")));
      chip.onclick = () => { wm.applyPreset(p.id); touch(); sync(); };
      chips.append(chip);
      presetSelect.add(new Option(p.name, p.id));
    }
  }

  // ---- Sync controls <-> state ------------------------------------------------
  const pct = (v) => Math.round(v * 100) + "%";
  function sync() {
    const s = wm.state.style, on = wm.state.enabled;
    toggle.checked = on; presetSelect.value = wm.state.presetId;
    for (const c of chips.children) c.classList.toggle("active", c.dataset.preset === wm.state.presetId);
    textInput.value = s.text || "";
    sizeRange.querySelector("input").value = +(s.widthFraction * 100).toFixed(1); sizeOut.value = (s.widthFraction * 100).toFixed(1) + "%";
    opRange.querySelector("input").value = Math.round(s.opacity * 100); opOut.value = pct(s.opacity);
    xRange.querySelector("input").value = +(s.centerX * 100).toFixed(1); yRange.querySelector("input").value = +(s.centerY * 100).toFixed(1);
    imageClear.hidden = !wm.state.image; imagePick.classList.toggle("hasImage", !!wm.state.image);
    fontSelect.value = s.font; blendSelect.value = s.blend; weightSelect.value = s.weight; italicBox.checked = !!s.italic;
    spacingRange.querySelector("input").value = s.letterSpacing; rotRange.querySelector("input").value = s.rotation;
    fillInput.value = /^#[0-9a-f]{6}$/i.test(s.fill) ? s.fill : "#ffffff";
    strokeRange.querySelector("input").value = s.stroke; strokeInput.value = s.strokeColor || "#000000";
    glowBox.checked = !!s.glow; glowColor.value = s.glow?.color || "#ffffff"; glowOpRange.querySelector("input").value = Math.round((s.glow?.opacity ?? 0.3) * 100);
    shadowBox.checked = !!s.shadow; shadowColor.value = s.shadow?.color || "#121212"; shadowOpRange.querySelector("input").value = Math.round((s.shadow?.opacity ?? 0.9) * 100);
    const p = wm.findPreset(wm.state.presetId); delBtn.hidden = !p.user;
    for (const i of section.querySelectorAll("input,select,button")) if (i !== toggle && i.id !== "wmRestoreV3" && i.id !== "wmSavePreset" && i.id !== "wmSaveName") i.disabled = false;
    body.classList.toggle("disabled", !on); adv.classList.toggle("disabled", !on); chips.classList.toggle("disabled", !on);
  }
  window.syncWatermarkUI = sync;

  // ---- Events --------------------------------------------------------------------
  toggle.onchange = () => { wm.state.enabled = toggle.checked; if (toggle.checked && !wm.asset) wm.loadAsset(); touch(); sync(); if (toggle.checked) selectLayer("wm"); };
  presetSelect.onchange = () => { wm.applyPreset(presetSelect.value); touch(); sync(); };
  textInput.oninput = () => { wm.set("text", textInput.value); touch(); };
  sizeRange.querySelector("input").oninput = (e) => { s().widthFraction = +e.target.value / 100; sizeOut.value = (+e.target.value).toFixed(1) + "%"; touch(); };
  opRange.querySelector("input").oninput = (e) => { s().opacity = +e.target.value / 100; opOut.value = e.target.value + "%"; touch(); };
  xRange.querySelector("input").oninput = (e) => { s().centerX = +e.target.value / 100; touch(); };
  yRange.querySelector("input").oninput = (e) => { s().centerY = +e.target.value / 100; touch(); };
  fontSelect.oninput = () => { s().font = fontSelect.value; touch(); };
  blendSelect.oninput = () => { s().blend = blendSelect.value; touch(); };
  weightSelect.oninput = () => { s().weight = weightSelect.value; touch(); };
  italicBox.onchange = () => { s().italic = italicBox.checked; touch(); };
  spacingRange.querySelector("input").oninput = (e) => { s().letterSpacing = +e.target.value; touch(); };
  rotRange.querySelector("input").oninput = (e) => { s().rotation = +e.target.value; touch(); };
  fillInput.oninput = () => { s().fill = fillInput.value; touch(); };
  strokeRange.querySelector("input").oninput = (e) => { s().stroke = +e.target.value; touch(); };
  strokeInput.oninput = () => { s().strokeColor = strokeInput.value; touch(); };
  glowBox.onchange = () => { s().glow = glowBox.checked ? { color: "#F5F5F5", opacity: 0.3, blur: 0.038 } : null; sync(); touch(); };
  glowColor.oninput = () => { if (s().glow) { s().glow.color = glowColor.value; touch(); } };
  glowOpRange.querySelector("input").oninput = (e) => { if (s().glow) { s().glow.opacity = +e.target.value / 100; touch(); } };
  shadowBox.onchange = () => { s().shadow = shadowBox.checked ? { color: "#121212", opacity: 0.9, dx: 0.038, dy: 0.057, blur: 0.019 } : null; sync(); touch(); };
  shadowColor.oninput = () => { if (s().shadow) { s().shadow.color = shadowColor.value; touch(); } };
  shadowOpRange.querySelector("input").oninput = (e) => { if (s().shadow) { s().shadow.opacity = +e.target.value / 100; touch(); } };
  imageInput.onchange = async () => { const f = imageInput.files[0]; imageInput.value = ""; if (!f) return; try { const url = await wm.fileToDataUrl(f); await wm.loadImage(url, f.name); touch(); sync(); showStatus("Watermark image loaded."); } catch (err) { showStatus(err.message); } };
  function s() { return wm.state.style; }

  rebuildPresets(); sync();
})();
