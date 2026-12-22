"use strict";
// v1.0: Appearance panel. Lets people choose a theme or their own accent colour, background,
// and corner roundness. Everything is CSS variables set on <html>, saved in localStorage.
(() => {
  const KEY = "nstudioLook37";
  // Each theme restyles the whole program: surfaces, text, accent, corners, fonts and effects
  // (theme CSS lives in themes.css under html[data-look=...]). "teal" is the original look, untouched.
  const THEMES = {
    teal:    { name: "NStudio",        accent: "#0dd8dd", bg: "#191919", round: 8,  note: "Original dark" },
    light:   { name: "Light",          accent: "#0a9ea4", bg: "#eef0f3", round: 8,  note: "Bright, for daytime" },
    kick:    { name: "Kick",           accent: "#53fc18", bg: "#0b0b0b", round: 0,  note: "Black, square, bold" },
    glass:   { name: "Midnight Glass", accent: "#7aa2ff", bg: "#0b1020", round: 14, note: "Frosted glass panels" },
    neon:    { name: "Neon",           accent: "#ff3fbf", accent2: "#8f6bff", bg: "#0a0910", round: 8,  note: "Pink and violet" },
    minimal: { name: "Minimal",        accent: "#e8e8e8", bg: "#1b1b1b", round: 3,  note: "Flat, no borders" },
    pro:     { name: "Pro Studio",     accent: "#2d8cff", bg: "#232323", round: 2,  note: "Compact, more room" },
    sunset:  { name: "Sunset",         accent: "#ff8a3d", accent2: "#ff3d6e", bg: "#1a1310", round: 12, note: "Warm, soft" },
  };
  const DEFAULT = { theme: "teal", accent: "#0dd8dd", bg: "#191919", round: 8, accent2: "", text: "" };
  const load = () => { try { const l = (({ scale, ...l }) => l)(Object.assign({}, DEFAULT, JSON.parse(localStorage.getItem(KEY)) || {})); if (!THEMES[l.theme] && l.theme !== "custom") l.theme = "custom"; return l; } catch { return { ...DEFAULT }; } };
  let look = load();

  const hex = h => { h = h.replace("#", ""); if (h.length === 3) h = [...h].map(c => c + c).join(""); const n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const toHex = rgb => "#" + rgb.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
  const mix = (a, b, t) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t));
  const light = c => { const [r, g, b] = hex(c); return (r * 299 + g * 587 + b * 114) / 1000; };

  // Readable text whatever colour is picked: contrast, and a shade that can be read on every given background.
  const lum = c => { const f = hex(c).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const readable = (c, toward, ...on) => { for (let t = 0; t <= 1; t += .05) { const k = t ? mix(c, toward, t) : c; if (on.every(b => contrast(k, b) >= 4)) return k; } return toward; };

  const PROPS = ["--on-blue","--blue","--blue-2","--blue-soft","--blue-ink","--clip","--clip-2","--accent37","--bg","--panel","--panel-2","--panel-3","--raise","--stroke","--stroke-2","--stroke-3","--radius","--radius-sm","--text","--text-2","--muted","--faint",
    "--t37-bg0","--t37-bg","--t37-p1","--t37-p2","--t37-p3","--t37-line","--t37-muted","--t37-text2","--t37-text","--t37-white","--t37-round","--accent2"];
  const isDefault = l => Object.keys(DEFAULT).every(k => l[k] === DEFAULT[k]);
  function apply(l) {
    const root = document.documentElement, s = root.style, a = l.accent, bg = l.bg;
    root.dataset.theme37 = l.theme;
    // The default look is exactly the stylesheet, untouched.
    if (isDefault(l)) { PROPS.forEach(p => s.removeProperty(p)); root.classList.remove("themed37", "lightTheme37");
      // NStudio default: the stylesheet's own teal and greys.
      window.nstudioTheme = { accent: "#0dd8dd", soft: "#183b40", ink: "#0b1a30", text: "#eceef2", muted: "#a2a2a2", bg: "#191919", panel: "#252525", panel2: "#303030", panel3: "#383838", line: "#353535" }; try { window.draw?.(); } catch {} return; }
    root.classList.add("themed37");
    const isLight = light(bg) > 140;
    root.classList.toggle("lightTheme37", isLight);
    const set = (k, v) => s.setProperty(k, v);
    // Accent (the app calls it "blue" for historic reasons).
    set("--blue", mix(a, isLight ? "#000000" : "#000000", .32));
    set("--blue-soft", mix(bg, a, isLight ? .16 : .22));
    const chip = mix(bg, isLight ? "#000000" : "#ffffff", isLight ? .08 : .17);
    // A colour the person picked stays exactly that colour; only the built-in themes are tuned.
    const own = THEMES[l.theme]?.accent !== a || THEMES[l.theme]?.bg !== bg;
    set("--blue-2", own ? (isLight && light(a) > 170 ? mix(a, "#000000", .35) : a) : readable(a, isLight ? "#000000" : "#ffffff", mix(bg, a, isLight ? .16 : .22), chip));
    set("--on-blue", contrast("#ffffff", mix(a, "#000000", .32)) >= 4 ? "#ffffff" : "#0b0f14");
    set("--blue-ink", light(a) > 150 ? "#0b0f14" : "#ffffff");
    set("--clip", mix(a, "#000000", .45));
    set("--clip-2", a);
    set("--accent37", a);
    // Surfaces and text, built from the background colour (dark or light).
    const toward = isLight ? "#000000" : "#ffffff";
    const surf = t => mix(bg, toward, t);
    set("--bg", bg);
    set("--panel", isLight ? "#ffffff" : surf(.05));
    set("--panel-2", surf(isLight ? .04 : .09));
    set("--panel-3", surf(isLight ? .08 : .13));
    set("--raise", surf(isLight ? .11 : .17));
    set("--stroke", surf(isLight ? .12 : .10));
    set("--stroke-2", surf(isLight ? .18 : .16));
    set("--stroke-3", surf(isLight ? .26 : .24));
    set("--t37-bg0", isLight ? surf(.05) : mix(bg, "#000000", .35));
    set("--t37-bg", bg);
    set("--t37-p1", isLight ? "#ffffff" : surf(.06));
    set("--t37-p2", isLight ? surf(.035) : surf(.10));
    set("--t37-p3", isLight ? surf(.08) : surf(.15));
    set("--t37-line", isLight ? surf(.22) : surf(.30));
    set("--t37-muted", isLight ? "#5f6670" : surf(.58));
    set("--t37-text2", isLight ? "#3a4049" : surf(.80));
    set("--t37-text", isLight ? "#14171c" : "#eeeeee");
    set("--t37-white", isLight ? "#14171c" : "#ffffff");
    set("--text", isLight ? "#14171c" : "#eeeeee");
    set("--text-2", isLight ? "#3a4049" : surf(.80));
    set("--muted", isLight ? "#5f6670" : surf(.62));
    set("--faint", isLight ? "#7a818b" : surf(.55));
    // Your own text colour and second colour (used by two-colour themes like Neon and Sunset).
    if (l.text) { set("--t37-text", l.text); set("--t37-white", l.text); set("--text", l.text); set("--t37-text2", mix(l.text, bg, .18)); set("--text-2", mix(l.text, bg, .18)); }
    set("--accent2", l.accent2 || THEMES[l.theme]?.accent2 || a);
    set("--t37-round", l.round + "px");
    set("--radius", l.round + "px");
    set("--radius-sm", Math.max(0, Math.round(l.round * .62)) + "px");
    // Colours for what NStudio draws on the preview itself (empty-slot cards, selection, handles).
    // Editor-only marks: they are never part of an exported video.
    const v = k => s.getPropertyValue(k).trim();
    window.nstudioTheme = { accent: v("--blue-2"), soft: v("--blue-soft"), ink: v("--blue-ink"), text: v("--t37-text"), muted: v("--t37-muted"),
      bg: v("--t37-bg"), panel: v("--t37-p1"), panel2: v("--t37-p2"), panel3: v("--t37-p3"), line: v("--t37-line") };
    try { window.draw?.(); } catch {}
  }  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(look)); } catch {} };
  apply(look);

  // Header button.
  const btn = document.createElement("button");
  btn.id = "lookButton37"; btn.type = "button"; btn.title = "Change how NStudio looks"; btn.setAttribute("aria-label", "Appearance");
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg> Look';
  const projects = document.getElementById("project");
  projects?.parentNode.insertBefore(btn, projects);

  const d = document.createElement("dialog");
  d.id = "look37";
  d.innerHTML = `<div class="look37">
    <div class="lookHead37"><h3>Appearance</h3><button type="button" id="lookClose37" class="quietButton" aria-label="Close">✕</button></div>
    <p class="lookHint37">Pick a theme, then change any of its colours below. Saved on this PC.</p>
    <h4>Themes</h4>
    <div id="lookThemes37" class="lookThemes37"></div>
    <h4>Make it yours</h4>
    <div class="lookGrid37">
      <label>Accent colour <input type="color" id="lookAccent37"></label>
      <label>Background <input type="color" id="lookBg37"></label>
      <label>Second colour <input type="color" id="lookAccent2_37"></label>
      <label>Text <input type="color" id="lookText37"></label>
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
    b.innerHTML = `<i style="background:${t.bg}"><em style="background:${t.accent}"></em></i><span>${t.name}<small>${t.note}</small></span>`;
    b.onclick = () => { look = { ...look, theme: id, accent: t.accent, bg: t.bg, round: t.round, accent2: "", text: "" }; refresh(); };
    themes.append(b);
  }
  function refresh() {
    apply(look); save();
    el("lookAccent37").value = look.accent; el("lookBg37").value = look.bg;
    el("lookAccent2_37").value = look.accent2 || THEMES[look.theme]?.accent2 || look.accent;
    el("lookText37").value = look.text || (light(look.bg) > 140 ? "#14171c" : "#eeeeee");
    el("lookRound37").value = look.round; el("lookRoundV37").textContent = look.round + "px";
    for (const b of themes.children) b.classList.toggle("on", b.dataset.theme === look.theme);
  }
  const own = () => (THEMES[look.theme] ? look.theme : "custom");
  el("lookAccent37").oninput = e => { look = { ...look, theme: own(), accent: e.target.value }; refresh(); };
  el("lookAccent2_37").oninput = e => { look = { ...look, theme: own(), accent2: e.target.value }; refresh(); };
  el("lookText37").oninput = e => { look = { ...look, theme: own(), text: e.target.value }; refresh(); };
  el("lookBg37").oninput = e => { look = { ...look, theme: own(), bg: e.target.value }; refresh(); };
  el("lookRound37").oninput = e => { look = { ...look, round: +e.target.value }; refresh(); };
  el("lookReset37").onclick = () => { look = { ...DEFAULT }; refresh(); };
  el("lookDone37").onclick = el("lookClose37").onclick = () => d.close();
  d.addEventListener("click", e => { if (e.target === d) d.close(); });
  btn.onclick = () => { refresh(); d.showModal(); };
  window.nstudioLook37 = { get: () => ({ ...look }), set: l => { look = { ...look, ...l }; refresh(); }, themes: THEMES, DEFAULT };
})();
