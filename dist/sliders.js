"use strict";
// v1.0 sliders: keeps each range input's filled part (--fill) in step with its value,
// whether the user drags it or NStudio sets the value in code (undo, presets, projects).
(() => {
  const paint = el => {
    if (!el || el.type !== "range") return;
    const min = +el.min || 0, max = el.max === "" ? 100 : +el.max, v = +el.value;
    const pct = max > min ? Math.min(100, Math.max(0, (v - min) / (max - min) * 100)) : 0;
    el.style.setProperty("--fill", pct.toFixed(2) + "%");
  };
  const all = () => document.querySelectorAll('input[type="range"]').forEach(paint);
  // Values set from code fire no events, so watch the value setters.
  for (const key of ["value", "valueAsNumber"]) {
    const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, key);
    if (!d?.set) continue;
    Object.defineProperty(HTMLInputElement.prototype, key, { ...d, set(v) { d.set.call(this, v); if (this.type === "range") paint(this); } });
  }
  for (const key of ["stepUp", "stepDown"]) {
    const f = HTMLInputElement.prototype[key];
    HTMLInputElement.prototype[key] = function (...a) { const r = f.apply(this, a); paint(this); return r; };
  }
  document.addEventListener("input", e => paint(e.target), true);
  document.addEventListener("change", e => paint(e.target), true);
  // min / max / value attributes changed, or new sliders added (panels built later).
  new MutationObserver(list => {
    for (const m of list) {
      if (m.type === "attributes") paint(m.target);
      else for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches?.('input[type="range"]')) paint(n); n.querySelectorAll?.('input[type="range"]').forEach(paint); }
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["min", "max", "value"] });
  all();
  window.nstudioPaintSliders = all;
})();