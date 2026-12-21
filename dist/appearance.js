"use strict";
// v1.0: Appearance panel. Lets people choose a theme or their own accent colour, background,
// and corner roundness. Everything is CSS variables set on <html>, saved in localStorage.
(() => {
  const KEY = "nstudioLook37";
  const THEMES = {
    teal:   { name: "NStudio teal", accent: "#0dd8dd", bg: "#191919" },
    kick:   { name: "Kick green",   accent: "#53fc18", bg: "#141414" },
    ocean:  { name: "Ocean blue",   accent: "#3d8bfd", bg: "#12161d" },
    purple: { name: "Purple",       accent: "#a970ff", bg: "#17141d" },
    sunset: { name: "Sunset",       accent: "#ff8a3d", bg: "#1b1613" },
    rose:   { name: "Rose",         accent: "#ff5e7a", bg: "#1c1417" },
    gold:   { name: "Gold",         accent: "#f3c56b", bg: "#191712" },
    midnight:{ name: "Midnight",    accent: "#7aa2ff", bg: "#0b0d12" },
  };
  const DEFAULT = { theme: "teal", accent: "#0dd8dd", bg: "#191919", round: 8 };
  const load = () => { try { return (({ scale, ...l }) => l)(Object.assign({}, DEFAULT, JSON.parse(localStorage.getItem(KEY)) || {})); } catch { return { ...DEFAULT }; } };
  let look = load();

  const hex = h => { h = h.replace("#", ""); if (h.length === 3) h = [...h].map(c => c + c).join(""); const n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const toHex = rgb => "#" + rgb.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
  const mix = (a, b, t) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t));
  const light = c => { const [r, g, b] = hex(c); return (r * 299 + g * 587 + b * 114) / 1000; };

  const PROPS = ["--blue","--blue-2","--blue-soft","--blue-ink","--clip","--clip-2","--accent37","--bg","--panel","--panel-2","--panel-3","--raise","--stroke","--stroke-2","--stroke-3","--radius","--radius-sm"];
  const isDefault = l => Object.keys(DEFAULT).every(k => l[k] === DEFAULT[k]);
  function apply(l) {
    const s = document.documentElement.style, a = l.accent, bg = l.bg;
    document.documentElement.dataset.look = l.theme;
    // The default look is exactly the stylesheet, untouched.
    if (isDefault(l)) { PROPS.forEach(p => s.removeProperty(p)); return; }
    const set = (k, v) => s.setProperty(k, v);
    // Accent (the app calls it "blue" for historic reasons).
    set("--blue", mix(a, "#000000", .32));
    set("--blue-2", a);
    set("--blue-soft", mix(bg, a, .22));
    set("--blue-ink", light(a) > 150 ? "#0b0f14" : "#ffffff");
    set("--clip", mix(a, "#000000", .45));
    set("--clip-2", a);
    set("--accent37", a);
    // Surfaces, built from the background colour.
    set("--bg", bg);
    set("--panel", mix(bg, "#ffffff", .05));
    set("--panel-2", mix(bg, "#ffffff", .09));
    set("--panel-3", mix(bg, "#ffffff", .13));
    set("--raise", mix(bg, "#ffffff", .17));
    set("--stroke", mix(bg, "#ffffff", .10));
    set("--stroke-2", mix(bg, "#ffffff", .16));
    set("--stroke-3", mix(bg, "#ffffff", .24));
    set("--radius", l.round + "px");
    set("--radius-sm", Math.max(0, Math.round(l.round * .62)) + "px");
  }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(look)); } catch {} };
  apply(look);

  // Header button.
  const btn = document.createElement("button");
  btn.id = "lookButton37"; btn.type = "button"; btn.title = "Change how NStudio looks"; btn.setAttribute("aria-label", "Appearance");
  btn.innerHTML = '<span aria-hidden="true">🎨</span> Look';
  const projects = document.getElementById("project");
  projects?.parentNode.insertBefore(btn, projects);

  const d = document.createElement("dialog");
  d.id = "look37";
  d.innerHTML = `<div class="look37">
    <div class="lookHead37"><h3>Appearance</h3><button type="button" id="lookClose37" class="quietButton" aria-label="Close">✕</button></div>
    <p class="lookHint37">Pick a theme, or make your own. Changes show straight away and are saved on this PC.</p>
    <h4>Themes</h4>
    <div id="lookThemes37" class="lookThemes37"></div>
    <h4>Make it yours</h4>
    <div class="lookGrid37">
      <label>Accent colour <input type="color" id="lookAccent37"></label>
      <label>Background <input type="color" id="lookBg37"></label>
      <label class="wide37">Rounded corners <span><input type="range" id="lookRound37" min="0" max="16" step="1"> <b id="lookRoundV37"></b></span></label>
    </div>
    <div class="lookFoot37">
      <button type="button" id="lookReset37" class="quietButton">Reset to default</button>
      <button type="button" id="lookDone37" class="primary">Done</button>
    </div>
  </div>`;
  document.body.append(d);
  const el = id => document.getElementById(id);
  const themes = el("lookThemes37");
  for (const [id, t] of Object.entries(THEMES)) {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.theme = id; b.className = "lookTheme37";
    b.innerHTML = `<i style="background:${t.bg}"><em style="background:${t.accent}"></em></i><span>${t.name}</span>`;
    b.onclick = () => { look = { ...look, theme: id, accent: t.accent, bg: t.bg }; refresh(); };
    themes.append(b);
  }
  function refresh() {
    apply(look); save();
    el("lookAccent37").value = look.accent; el("lookBg37").value = look.bg;
    el("lookRound37").value = look.round; el("lookRoundV37").textContent = look.round + "px";
    for (const b of themes.children) b.classList.toggle("on", b.dataset.theme === look.theme);
  }
  el("lookAccent37").oninput = e => { look = { ...look, theme: "custom", accent: e.target.value }; refresh(); };
  el("lookBg37").oninput = e => { look = { ...look, theme: "custom", bg: e.target.value }; refresh(); };
  el("lookRound37").oninput = e => { look = { ...look, round: +e.target.value }; refresh(); };
  el("lookReset37").onclick = () => { look = { ...DEFAULT }; refresh(); };
  el("lookDone37").onclick = el("lookClose37").onclick = () => d.close();
  d.addEventListener("click", e => { if (e.target === d) d.close(); });
  btn.onclick = () => { refresh(); d.showModal(); };
  window.nstudioLook37 = { get: () => ({ ...look }), set: l => { look = { ...look, ...l }; refresh(); }, themes: THEMES, DEFAULT };
})();
