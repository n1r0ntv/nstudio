"use strict";
let customLogo = null,
  sourceRate = 30,
  finishedFile = null,
  speechModel,
  stopJob = false;
const MB = import("./media.mjs");
// Every inspector page. The id is used by tab(), reset_* buttons and panel headings.
const pages = {
  frame: ["Layout", "M3 4H21V20H3Z M3 12H21"],
  clipEdit: ["Clip", "M3 5H21V19H3Z M8 9L15 12L8 15Z"],
  library: ["Gameplay", "M3 7H21V17H3Z M7 10V14 M5 12H9 M16 11H17 M18 13H19"],
  streamers: ["Streamers", "M3 4H21V20H3Z M10 8L16 12L10 16Z"],
  trim: [
    "Trim",
    "M4 4L20 20M20 4L4 20 M8 6a3 3 0 1 1-6 0a3 3 0 1 1 6 0 M8 18a3 3 0 1 1-6 0a3 3 0 1 1 6 0",
  ],
  words: [
    "Captions",
    "M2 5H22V19H2Z M10 10Q6 7 6 12T10 14 M18 10Q14 7 14 12T18 14",
  ],
  headline: ["Headline", "M4 8V4H20V8M12 4V20M8 20H16"],
  brand: ["Banner", "M4 21V3L20 5V15L4 13"],
  glow: ["Neon", "M12 2L14 9L22 12L14 15L12 22L10 15L2 12L10 9Z"],
  watermark: ["Watermark", "M4 15H20V19H4Z M7 15V9H17V15 M9 6H15"],
  mixer: ["Audio", "M3 10V14 M7 6V18 M12 2V22 M17 7V17 M21 10V14"],
  visualEffects: ["Filters", "M4 4H20V20H4Z M8 15L12 8L16 15"],
  safeZones: ["Safe zones", "M3 3H21V21H3Z M7 7H17V17H7Z"],
  quality: ["Export", "M3 14V20H21V14M12 3V15M7 10L12 15L17 10"],
  publish: ["Publish", "M4 10V21H20V10M12 2V15M7 7L12 2L17 7"],
  published: ["Published", "M3 4H21V20H3Z M7 12L10 15L17 8"],
  bufferSettings: ["Buffer", "M9 3H15V6L19 8L22 7L23 12L20 14L19 18L20 21H15L13 19H9L7 21H3L4 17L3 13L1 11L3 7L6 8L9 6Z M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0"],
  projects: ["Projects", "M2 6H10L12 8H22V20H2Z"],
  aiClips: ["AI Studio", "M3 5H21V19H3Z M8 9L15 12L8 15Z M12 2V4 M12 20V22"],
};
// CapCut-style top tabs. Each tab owns a set of pages; the pages become chips under the panel header.
// Pages marked `inspector: true` open in the right-hand inspector (contextual) instead of the left panel.
const topTabs = [
  ["media", "Media", ["frame", "library", "streamers", "trim"]],
  ["text", "Text", ["words", "headline", "brand", "glow", "watermark"]],
  ["audio", "Audio", ["mixer"]],
  ["effects", "Effects", ["visualEffects", "safeZones"]],
  ["ai", "AI Studio", ["aiClips"]],
  ["export", "Export", ["quality", "publish", "published", "bufferSettings"]],
];
const inspectorPages = new Set(["clipEdit"]);
const pageTab = {};
for (const [tabId, , ids] of topTabs) for (const id of ids) pageTab[id] = tabId;
pageTab.projects = "media";
pageTab.clipEdit = "media";
let currentTopTab = "media";
const lastPageInTab = {};
const chips = $("tabs");
{
  const nav = $("topTabs"), chips = $("tabs"), seen = new Set();
  for (const [tabId, label, ids] of topTabs) {
    const b = document.createElement("button");
    b.type = "button";
    b.id = "toptab_" + tabId;
    b.className = "topTab";
    b.textContent = label;
    b.setAttribute("role", "tab");
    b.onclick = () => openTopTab(tabId);
    nav.append(b);
    for (const id of ids) {
      if (!pages[id]) continue;
      seen.add(id);
      const chip = document.createElement("button");
      chip.type = "button";
      chip.id = "tab_" + id;
      chip.className = "subChip";
      chip.dataset.top = tabId;
      chip.textContent = pages[id][0];
      chip.onclick = () => tab(id);
      chips.append(chip);
    }
  }
  // Pages without a top tab (Projects, Clip) still get chips so nothing is unreachable.
  for (const [id, [label]] of Object.entries(pages)) {
    if (seen.has(id)) continue;
    const chip = document.createElement("button");
    chip.type = "button";
    chip.id = "tab_" + id;
    chip.className = "subChip";
    chip.dataset.top = pageTab[id] || "media";
    chip.textContent = label;
    chip.onclick = () => tab(id);
    chips.append(chip);
  }
}
for (const [id, [label]] of Object.entries(pages)) {
  const title = document.createElement("h2");
  title.textContent = label;
  $(id).prepend(title);
}
function openTopTab(tabId, { focus = true } = {}) {
  const entry = topTabs.find(([t]) => t === tabId);
  if (!entry) return tab("frame");
  const [, , ids] = entry;
  // Reopen the page that was last shown in this tab, else its first page.
  const last = lastPageInTab[tabId];
  const page = ids.includes(last) ? last : ids[0];
  tab(page);
}
function tab(id) {
  if (!pages[id]) return;
  for (const k of Object.keys(pages)) {
    $(k).hidden = k !== id;
    const chip = $("tab_" + k);
    chip.classList.toggle("active", k === id);
    chip.setAttribute("aria-current", k === id ? "page" : "false");
  }
  const top = pageTab[id] || "media";
  currentTopTab = top;
  lastPageInTab[top] = id;
  for (const [tabId] of topTabs) {
    const b = $("toptab_" + tabId);
    b.classList.toggle("active", tabId === top);
    b.setAttribute("aria-selected", String(tabId === top));
  }
  // Chips only show for the active top tab; contextual pages hide the chip row.
  const contextual = inspectorPages.has(id) || id === "projects";
  for (const chip of chips.children) chip.hidden = chip.dataset.top !== top || contextual;
  const main = document.querySelector("main");
  main.classList.toggle("contextInspector", inspectorPages.has(id));
  main.classList.toggle("projectsOpen", id === "projects");
  main.classList.toggle("fullWidth", id === "streamers" || id === "publish" || id === "published" || id === "bufferSettings" || id === "aiClips");
  main.dataset.topTab = top;
  window.deskPage?.(id);
  $("tools").scrollTop = 0;
  const activeChip = $("tab_" + id);
  if (activeChip && !activeChip.hidden) activeChip.scrollIntoView({ block: "nearest", inline: "nearest" });
  if (typeof stopAllAudioPreviews === "function" && id !== "mixer") stopAllAudioPreviews();
  if (id !== "publish") $("finalVideo").pause();
  if (id === "projects") listProjects();
  if (id === "published" && typeof openPublished === "function") openPublished();
  if (id === "quality") estimate();
  if (id === "clipEdit" && typeof syncClipInspector === "function") syncClipInspector();
  if (id === "library" && typeof renderGameplay === "function") renderGameplay();
}
$("project").onclick = () => tab("projects");
$("exportTab").onclick = () => tab("quality");
tab("frame");
function placeholder(n, y, h) {
  const c = ctx,
    T = window.nstudioTheme,
    accent = T ? T.accent : n ? "#8cb9ff" : "#398cff",
    cy = y + h / 2;
  c.save();
  c.beginPath();
  c.rect(0, y, W, h);
  c.clip();
  c.fillStyle = T ? (n ? T.bg : T.panel) : n ? "#10151d" : "#181c23";
  c.fillRect(0,y,W,h);
  c.strokeStyle=T?T.line:"#36404c";c.lineWidth=2;c.strokeRect(1,y+1,W-2,h-2);
  c.translate(540, cy);
  const z = Math.min(1, h / 400);
  c.scale(z, z);
  c.fillStyle = T ? T.soft : "#253347";
  c.beginPath();
  c.roundRect(-66, -165, 132, 132, 10);
  c.fill();
  c.lineWidth = 10;
  c.lineCap = "round";
  c.strokeStyle = accent;
  c.beginPath();
  c.moveTo(-26, -99);
  c.lineTo(26, -99);
  c.moveTo(0, -125);
  c.lineTo(0, -73);
  c.stroke();
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = "bold 60px system-ui";
  c.fillStyle = T ? T.text : "#ffffff";
  c.fillText(n ? "Add secondary" : "Add main clip", 0, 47);
  c.fillStyle = accent;
  c.font = "44px system-ui";
  c.fillText(n ? "Video or screenshot" : "Choose a video", 0, 133);
  c.restore();
}
const kickBlack = new Path2D('M7 4h38v1h-38zM50 4h73v1h-73zM128 4h90v1h-90zM223 4h38v1h-38zM7 5h38v1h-38zM50 5h73v1h-73zM128 5h90v1h-90zM223 5h38v1h-38zM7 6h38v1h-38zM50 6h73v1h-73zM128 6h90v1h-90zM223 6h38v1h-38zM7 7h39v1h-39zM50 7h73v1h-73zM128 7h90v1h-90zM223 7h38v1h-38zM7 8h39v1h-39zM50 8h73v1h-73zM128 8h90v1h-90zM223 8h38v1h-38zM7 9h39v1h-39zM50 9h73v1h-73zM128 9h90v1h-90zM223 9h38v1h-38zM7 10h6v1h-6zM39 10h7v1h-7zM50 10h6v1h-6zM82 10h9v1h-9zM117 10h6v1h-6zM128 10h6v1h-6zM178 10h8v1h-8zM212 10h6v1h-6zM223 10h6v1h-6zM255 10h6v1h-6zM7 11h6v1h-6zM39 11h7v1h-7zM50 11h6v1h-6zM82 11h9v1h-9zM117 11h6v1h-6zM128 11h6v1h-6zM178 11h8v1h-8zM212 11h6v1h-6zM223 11h6v1h-6zM255 11h6v1h-6zM7 12h6v1h-6zM39 12h17v1h-17zM82 12h9v1h-9zM117 12h17v1h-17zM178 12h8v1h-8zM212 12h17v1h-17zM255 12h6v1h-6zM7 13h6v1h-6zM40 13h16v1h-16zM82 13h9v1h-9zM117 13h17v1h-17zM178 13h8v1h-8zM212 13h17v1h-17zM255 13h6v1h-6zM7 14h6v1h-6zM39 14h17v1h-17zM82 14h9v1h-9zM117 14h17v1h-17zM178 14h8v1h-8zM212 14h17v1h-17zM255 14h6v1h-6zM7 15h6v1h-6zM39 15h17v1h-17zM82 15h9v1h-9zM117 15h17v1h-17zM178 15h8v1h-8zM212 15h17v1h-17zM255 15h6v1h-6zM7 16h6v1h-6zM39 16h17v1h-17zM82 16h9v1h-9zM117 16h17v1h-17zM178 16h8v1h-8zM212 16h17v1h-17zM255 16h6v1h-6zM7 17h6v1h-6zM39 17h17v1h-17zM82 17h9v1h-9zM117 17h17v1h-17zM178 17h8v1h-8zM212 17h17v1h-17zM255 17h6v1h-6zM7 18h6v1h-6zM39 18h9v1h-9zM82 18h9v1h-9zM117 18h8v1h-8zM178 18h8v1h-8zM212 18h9v1h-9zM255 18h6v1h-6zM7 19h6v1h-6zM39 19h8v1h-8zM82 19h9v1h-9zM117 19h8v1h-8zM178 19h8v1h-8zM212 19h8v1h-8zM255 19h6v1h-6zM7 20h6v1h-6zM39 20h8v1h-8zM82 20h9v1h-9zM117 20h8v1h-8zM178 20h8v1h-8zM212 20h8v1h-8zM255 20h6v1h-6zM7 21h6v1h-6zM39 21h8v1h-8zM82 21h9v1h-9zM117 21h8v1h-8zM178 21h8v1h-8zM212 21h8v1h-8zM255 21h6v1h-6zM7 22h6v1h-6zM39 22h8v1h-8zM82 22h9v1h-9zM117 22h8v1h-8zM178 22h8v1h-8zM212 22h8v1h-8zM255 22h6v1h-6zM7 23h6v1h-6zM39 23h8v1h-8zM82 23h9v1h-9zM117 23h8v1h-8zM178 23h8v1h-8zM212 23h8v1h-8zM255 23h6v1h-6zM7 24h6v1h-6zM39 24h8v1h-8zM82 24h9v1h-9zM117 24h8v1h-8zM178 24h8v1h-8zM212 24h8v1h-8zM255 24h6v1h-6zM7 25h6v1h-6zM40 25h7v1h-7zM82 25h9v1h-9zM117 25h8v1h-8zM178 25h8v1h-8zM212 25h8v1h-8zM255 25h6v1h-6zM7 26h6v1h-6zM40 26h7v1h-7zM82 26h9v1h-9zM117 26h8v1h-8zM178 26h8v1h-8zM212 26h8v1h-8zM255 26h6v1h-6zM7 27h6v1h-6zM82 27h9v1h-9zM117 27h8v1h-8zM178 27h8v1h-8zM255 27h6v1h-6zM7 28h6v1h-6zM82 28h9v1h-9zM117 28h8v1h-8zM178 28h8v1h-8zM255 28h7v1h-7zM7 29h6v1h-6zM82 29h9v1h-9zM117 29h8v1h-8zM178 29h8v1h-8zM255 29h7v1h-7zM7 30h6v1h-6zM82 30h9v1h-9zM117 30h8v1h-8zM178 30h8v1h-8zM255 30h7v1h-7zM7 31h6v1h-6zM82 31h9v1h-9zM117 31h8v1h-8zM178 31h8v1h-8zM255 31h7v1h-7zM7 32h6v1h-6zM82 32h8v1h-8zM117 32h8v1h-8zM178 32h8v1h-8zM255 32h7v1h-7zM7 33h6v1h-6zM82 33h8v1h-8zM117 33h8v1h-8zM178 33h8v1h-8zM255 33h7v1h-7zM7 34h6v1h-6zM82 34h8v1h-8zM117 34h8v1h-8zM178 34h8v1h-8zM256 34h6v1h-6zM7 35h6v1h-6zM82 35h8v1h-8zM117 35h8v1h-8zM178 35h8v1h-8zM255 35h7v1h-7zM7 36h6v1h-6zM74 36h17v1h-17zM117 36h8v1h-8zM152 36h34v1h-34zM247 36h15v1h-15zM7 37h6v1h-6zM74 37h17v1h-17zM117 37h8v1h-8zM152 37h34v1h-34zM247 37h15v1h-15zM7 38h6v1h-6zM74 38h17v1h-17zM117 38h8v1h-8zM152 38h34v1h-34zM247 38h15v1h-15zM7 39h6v1h-6zM74 39h17v1h-17zM117 39h8v1h-8zM152 39h34v1h-34zM247 39h15v1h-15zM7 40h6v1h-6zM74 40h17v1h-17zM117 40h8v1h-8zM152 40h34v1h-34zM247 40h15v1h-15zM7 41h6v1h-6zM74 41h17v1h-17zM117 41h8v1h-8zM152 41h34v1h-34zM247 41h14v1h-14zM7 42h6v1h-6zM74 42h6v1h-6zM85 42h6v1h-6zM117 42h8v1h-8zM152 42h6v1h-6zM180 42h6v1h-6zM247 42h6v1h-6zM7 43h6v1h-6zM74 43h6v1h-6zM85 43h6v1h-6zM117 43h8v1h-8zM152 43h6v1h-6zM180 43h6v1h-6zM247 43h6v1h-6zM7 44h6v1h-6zM74 44h6v1h-6zM85 44h6v1h-6zM117 44h8v1h-8zM152 44h6v1h-6zM180 44h6v1h-6zM247 44h6v1h-6zM7 45h6v1h-6zM65 45h15v1h-15zM85 45h6v1h-6zM117 45h8v1h-8zM152 45h6v1h-6zM180 45h6v1h-6zM238 45h15v1h-15zM7 46h6v1h-6zM65 46h15v1h-15zM85 46h6v1h-6zM117 46h8v1h-8zM152 46h6v1h-6zM180 46h6v1h-6zM238 46h15v1h-15zM7 47h6v1h-6zM65 47h15v1h-15zM85 47h6v1h-6zM117 47h8v1h-8zM152 47h6v1h-6zM180 47h6v1h-6zM238 47h15v1h-15zM7 48h6v1h-6zM65 48h15v1h-15zM85 48h6v1h-6zM117 48h8v1h-8zM152 48h6v1h-6zM180 48h6v1h-6zM238 48h15v1h-15zM7 49h6v1h-6zM65 49h15v1h-15zM85 49h6v1h-6zM117 49h8v1h-8zM152 49h6v1h-6zM180 49h6v1h-6zM238 49h15v1h-15zM7 50h6v1h-6zM65 50h15v1h-15zM85 50h6v1h-6zM117 50h8v1h-8zM152 50h6v1h-6zM180 50h6v1h-6zM238 50h15v1h-15zM7 51h6v1h-6zM65 51h15v1h-15zM84 51h7v1h-7zM117 51h8v1h-8zM152 51h6v1h-6zM180 51h6v1h-6zM238 51h15v1h-15zM7 52h6v1h-6zM65 52h15v1h-15zM84 52h7v1h-7zM117 52h8v1h-8zM152 52h6v1h-6zM180 52h6v1h-6zM238 52h15v1h-15zM7 53h6v1h-6zM74 53h6v1h-6zM84 53h7v1h-7zM117 53h8v1h-8zM152 53h6v1h-6zM180 53h6v1h-6zM247 53h6v1h-6zM7 54h6v1h-6zM74 54h6v1h-6zM84 54h7v1h-7zM117 54h8v1h-8zM152 54h6v1h-6zM180 54h6v1h-6zM247 54h6v1h-6zM7 55h6v1h-6zM74 55h6v1h-6zM84 55h7v1h-7zM117 55h8v1h-8zM152 55h6v1h-6zM180 55h6v1h-6zM247 55h7v1h-7zM7 56h6v1h-6zM74 56h17v1h-17zM117 56h8v1h-8zM152 56h34v1h-34zM247 56h14v1h-14zM7 57h6v1h-6zM74 57h16v1h-16zM117 57h8v1h-8zM152 57h34v1h-34zM247 57h14v1h-14zM7 58h6v1h-6zM74 58h16v1h-16zM117 58h8v1h-8zM152 58h34v1h-34zM247 58h14v1h-14zM7 59h6v1h-6zM74 59h16v1h-16zM117 59h8v1h-8zM152 59h34v1h-34zM247 59h14v1h-14zM7 60h6v1h-6zM74 60h17v1h-17zM117 60h8v1h-8zM152 60h34v1h-34zM247 60h14v1h-14zM7 61h6v1h-6zM74 61h17v1h-17zM117 61h8v1h-8zM152 61h34v1h-34zM248 61h13v1h-13zM7 62h6v1h-6zM82 62h9v1h-9zM117 62h8v1h-8zM178 62h8v1h-8zM255 62h6v1h-6zM7 63h6v1h-6zM82 63h9v1h-9zM117 63h8v1h-8zM178 63h8v1h-8zM255 63h6v1h-6zM7 64h6v1h-6zM82 64h9v1h-9zM117 64h8v1h-8zM178 64h8v1h-8zM255 64h6v1h-6zM7 65h6v1h-6zM82 65h9v1h-9zM117 65h8v1h-8zM178 65h8v1h-8zM255 65h6v1h-6zM7 66h6v1h-6zM82 66h9v1h-9zM117 66h8v1h-8zM178 66h8v1h-8zM255 66h6v1h-6zM7 67h6v1h-6zM82 67h9v1h-9zM117 67h8v1h-8zM178 67h8v1h-8zM255 67h6v1h-6zM7 68h6v1h-6zM82 68h9v1h-9zM117 68h8v1h-8zM178 68h8v1h-8zM255 68h6v1h-6zM7 69h6v1h-6zM82 69h9v1h-9zM117 69h8v1h-8zM178 69h8v1h-8zM255 69h6v1h-6zM7 70h6v1h-6zM82 70h9v1h-9zM117 70h8v1h-8zM178 70h8v1h-8zM255 70h6v1h-6zM7 71h6v1h-6zM40 71h7v1h-7zM82 71h9v1h-9zM117 71h8v1h-8zM178 71h8v1h-8zM212 71h8v1h-8zM255 71h6v1h-6zM7 72h6v1h-6zM39 72h8v1h-8zM82 72h9v1h-9zM117 72h8v1h-8zM178 72h8v1h-8zM212 72h8v1h-8zM255 72h6v1h-6zM7 73h6v1h-6zM39 73h8v1h-8zM82 73h9v1h-9zM117 73h8v1h-8zM178 73h8v1h-8zM212 73h8v1h-8zM255 73h6v1h-6zM7 74h6v1h-6zM39 74h8v1h-8zM82 74h9v1h-9zM117 74h8v1h-8zM178 74h8v1h-8zM212 74h8v1h-8zM255 74h6v1h-6zM7 75h6v1h-6zM39 75h8v1h-8zM82 75h9v1h-9zM117 75h8v1h-8zM178 75h8v1h-8zM212 75h8v1h-8zM255 75h6v1h-6zM7 76h6v1h-6zM39 76h8v1h-8zM82 76h9v1h-9zM117 76h8v1h-8zM178 76h8v1h-8zM212 76h8v1h-8zM255 76h6v1h-6zM7 77h6v1h-6zM39 77h8v1h-8zM82 77h9v1h-9zM117 77h8v1h-8zM178 77h8v1h-8zM212 77h8v1h-8zM255 77h6v1h-6zM7 78h6v1h-6zM39 78h8v1h-8zM82 78h9v1h-9zM117 78h8v1h-8zM178 78h8v1h-8zM212 78h8v1h-8zM255 78h6v1h-6zM7 79h6v1h-6zM39 79h9v1h-9zM49 79h1v1h-1zM54 79h1v1h-1zM82 79h9v1h-9zM117 79h16v1h-16zM178 79h8v1h-8zM212 79h10v1h-10zM255 79h6v1h-6zM7 80h6v1h-6zM39 80h17v1h-17zM82 80h9v1h-9zM117 80h17v1h-17zM178 80h8v1h-8zM212 80h17v1h-17zM255 80h6v1h-6zM7 81h6v1h-6zM39 81h17v1h-17zM82 81h9v1h-9zM117 81h17v1h-17zM178 81h8v1h-8zM212 81h17v1h-17zM255 81h6v1h-6zM7 82h6v1h-6zM39 82h17v1h-17zM82 82h9v1h-9zM117 82h17v1h-17zM178 82h8v1h-8zM212 82h17v1h-17zM255 82h6v1h-6zM7 83h6v1h-6zM39 83h17v1h-17zM82 83h9v1h-9zM117 83h17v1h-17zM178 83h8v1h-8zM212 83h17v1h-17zM255 83h6v1h-6zM7 84h6v1h-6zM40 84h16v1h-16zM82 84h9v1h-9zM117 84h17v1h-17zM178 84h8v1h-8zM212 84h17v1h-17zM255 84h6v1h-6zM7 85h6v1h-6zM39 85h17v1h-17zM82 85h9v1h-9zM117 85h6v1h-6zM127 85h7v1h-7zM178 85h8v1h-8zM212 85h17v1h-17zM255 85h6v1h-6zM7 86h6v1h-6zM40 86h6v1h-6zM50 86h6v1h-6zM82 86h8v1h-8zM117 86h6v1h-6zM128 86h6v1h-6zM178 86h8v1h-8zM212 86h6v1h-6zM223 86h6v1h-6zM255 86h6v1h-6zM7 87h6v1h-6zM39 87h7v1h-7zM50 87h6v1h-6zM82 87h9v1h-9zM117 87h6v1h-6zM128 87h6v1h-6zM178 87h8v1h-8zM212 87h6v1h-6zM223 87h6v1h-6zM255 87h6v1h-6zM7 88h39v1h-39zM50 88h73v1h-73zM128 88h90v1h-90zM223 88h38v1h-38zM7 89h39v1h-39zM50 89h73v1h-73zM128 89h90v1h-90zM223 89h38v1h-38zM7 90h39v1h-39zM50 90h73v1h-73zM128 90h90v1h-90zM223 90h38v1h-38zM7 91h39v1h-39zM50 91h73v1h-73zM128 91h90v1h-90zM223 91h38v1h-38zM7 92h39v1h-39zM50 92h73v1h-73zM128 92h90v1h-90zM223 92h38v1h-38zM7 93h38v1h-38zM50 93h73v1h-73zM128 93h90v1h-90zM223 93h38v1h-38z');
const kickGreen = new Path2D('M13 10h26v1h-26zM56 10h26v1h-26zM91 10h26v1h-26zM134 10h44v1h-44zM186 10h26v1h-26zM229 10h26v1h-26zM13 11h26v1h-26zM56 11h26v1h-26zM91 11h26v1h-26zM134 11h44v1h-44zM186 11h26v1h-26zM229 11h26v1h-26zM13 12h26v1h-26zM56 12h26v1h-26zM91 12h26v1h-26zM134 12h44v1h-44zM186 12h26v1h-26zM229 12h26v1h-26zM13 13h27v1h-27zM56 13h26v1h-26zM91 13h26v1h-26zM134 13h44v1h-44zM186 13h26v1h-26zM229 13h26v1h-26zM13 14h26v1h-26zM56 14h26v1h-26zM91 14h26v1h-26zM134 14h44v1h-44zM186 14h26v1h-26zM229 14h26v1h-26zM13 15h26v1h-26zM56 15h26v1h-26zM91 15h26v1h-26zM134 15h44v1h-44zM186 15h26v1h-26zM229 15h26v1h-26zM13 16h26v1h-26zM56 16h26v1h-26zM91 16h26v1h-26zM134 16h44v1h-44zM186 16h26v1h-26zM229 16h26v1h-26zM13 17h26v1h-26zM56 17h26v1h-26zM91 17h26v1h-26zM134 17h44v1h-44zM186 17h26v1h-26zM229 17h26v1h-26zM13 18h26v1h-26zM48 18h34v1h-34zM91 18h26v1h-26zM125 18h53v1h-53zM186 18h26v1h-26zM221 18h34v1h-34zM13 19h26v1h-26zM47 19h35v1h-35zM91 19h26v1h-26zM125 19h53v1h-53zM186 19h26v1h-26zM220 19h35v1h-35zM13 20h26v1h-26zM47 20h35v1h-35zM91 20h26v1h-26zM125 20h53v1h-53zM186 20h26v1h-26zM220 20h35v1h-35zM13 21h26v1h-26zM47 21h35v1h-35zM91 21h26v1h-26zM125 21h53v1h-53zM186 21h26v1h-26zM220 21h35v1h-35zM13 22h26v1h-26zM47 22h35v1h-35zM91 22h26v1h-26zM125 22h53v1h-53zM186 22h26v1h-26zM220 22h35v1h-35zM13 23h26v1h-26zM47 23h35v1h-35zM91 23h26v1h-26zM125 23h53v1h-53zM186 23h26v1h-26zM220 23h35v1h-35zM13 24h26v1h-26zM47 24h35v1h-35zM91 24h26v1h-26zM125 24h53v1h-53zM186 24h26v1h-26zM220 24h35v1h-35zM13 25h27v1h-27zM47 25h35v1h-35zM91 25h26v1h-26zM125 25h53v1h-53zM186 25h26v1h-26zM220 25h35v1h-35zM13 26h27v1h-27zM47 26h35v1h-35zM91 26h26v1h-26zM125 26h53v1h-53zM186 26h26v1h-26zM220 26h35v1h-35zM13 27h69v1h-69zM91 27h26v1h-26zM125 27h53v1h-53zM186 27h69v1h-69zM13 28h69v1h-69zM91 28h26v1h-26zM125 28h53v1h-53zM186 28h69v1h-69zM13 29h69v1h-69zM91 29h26v1h-26zM125 29h53v1h-53zM186 29h69v1h-69zM13 30h69v1h-69zM91 30h26v1h-26zM125 30h53v1h-53zM186 30h69v1h-69zM13 31h69v1h-69zM91 31h26v1h-26zM125 31h53v1h-53zM186 31h69v1h-69zM13 32h69v1h-69zM90 32h27v1h-27zM125 32h53v1h-53zM186 32h69v1h-69zM13 33h69v1h-69zM90 33h27v1h-27zM125 33h53v1h-53zM186 33h69v1h-69zM13 34h69v1h-69zM90 34h27v1h-27zM125 34h53v1h-53zM186 34h70v1h-70zM13 35h69v1h-69zM90 35h27v1h-27zM125 35h53v1h-53zM186 35h69v1h-69zM13 36h61v1h-61zM91 36h26v1h-26zM125 36h27v1h-27zM186 36h61v1h-61zM13 37h61v1h-61zM91 37h26v1h-26zM125 37h27v1h-27zM186 37h61v1h-61zM13 38h61v1h-61zM91 38h26v1h-26zM125 38h27v1h-27zM186 38h61v1h-61zM13 39h61v1h-61zM91 39h26v1h-26zM125 39h27v1h-27zM186 39h61v1h-61zM13 40h61v1h-61zM91 40h26v1h-26zM125 40h27v1h-27zM186 40h61v1h-61zM13 41h61v1h-61zM91 41h26v1h-26zM125 41h27v1h-27zM186 41h61v1h-61zM13 42h61v1h-61zM91 42h26v1h-26zM125 42h27v1h-27zM186 42h61v1h-61zM13 43h61v1h-61zM91 43h26v1h-26zM125 43h27v1h-27zM186 43h61v1h-61zM13 44h61v1h-61zM91 44h26v1h-26zM125 44h27v1h-27zM186 44h61v1h-61zM13 45h52v1h-52zM91 45h26v1h-26zM125 45h27v1h-27zM186 45h52v1h-52zM13 46h52v1h-52zM91 46h26v1h-26zM125 46h27v1h-27zM186 46h52v1h-52zM13 47h52v1h-52zM91 47h26v1h-26zM125 47h27v1h-27zM186 47h52v1h-52zM13 48h52v1h-52zM91 48h26v1h-26zM125 48h27v1h-27zM186 48h52v1h-52zM13 49h52v1h-52zM91 49h26v1h-26zM125 49h27v1h-27zM186 49h52v1h-52zM13 50h52v1h-52zM91 50h26v1h-26zM125 50h27v1h-27zM186 50h52v1h-52zM13 51h52v1h-52zM91 51h26v1h-26zM125 51h27v1h-27zM186 51h52v1h-52zM13 52h52v1h-52zM91 52h26v1h-26zM125 52h27v1h-27zM186 52h52v1h-52zM13 53h61v1h-61zM91 53h26v1h-26zM125 53h27v1h-27zM186 53h61v1h-61zM13 54h61v1h-61zM91 54h26v1h-26zM125 54h27v1h-27zM186 54h61v1h-61zM13 55h61v1h-61zM91 55h26v1h-26zM125 55h27v1h-27zM186 55h61v1h-61zM13 56h61v1h-61zM91 56h26v1h-26zM125 56h27v1h-27zM186 56h61v1h-61zM13 57h61v1h-61zM90 57h27v1h-27zM125 57h27v1h-27zM186 57h61v1h-61zM13 58h61v1h-61zM90 58h27v1h-27zM125 58h27v1h-27zM186 58h61v1h-61zM13 59h61v1h-61zM90 59h27v1h-27zM125 59h27v1h-27zM186 59h61v1h-61zM13 60h61v1h-61zM91 60h26v1h-26zM125 60h27v1h-27zM186 60h61v1h-61zM13 61h61v1h-61zM91 61h26v1h-26zM125 61h27v1h-27zM186 61h62v1h-62zM13 62h69v1h-69zM91 62h26v1h-26zM125 62h53v1h-53zM186 62h69v1h-69zM13 63h69v1h-69zM91 63h26v1h-26zM125 63h53v1h-53zM186 63h69v1h-69zM13 64h69v1h-69zM91 64h26v1h-26zM125 64h53v1h-53zM186 64h69v1h-69zM13 65h69v1h-69zM91 65h26v1h-26zM125 65h53v1h-53zM186 65h69v1h-69zM13 66h69v1h-69zM91 66h26v1h-26zM125 66h53v1h-53zM186 66h69v1h-69zM13 67h69v1h-69zM91 67h26v1h-26zM125 67h53v1h-53zM186 67h69v1h-69zM13 68h69v1h-69zM91 68h26v1h-26zM125 68h53v1h-53zM186 68h69v1h-69zM13 69h69v1h-69zM91 69h26v1h-26zM125 69h53v1h-53zM186 69h69v1h-69zM13 70h69v1h-69zM91 70h26v1h-26zM125 70h53v1h-53zM186 70h69v1h-69zM13 71h27v1h-27zM47 71h35v1h-35zM91 71h26v1h-26zM125 71h53v1h-53zM186 71h26v1h-26zM220 71h35v1h-35zM13 72h26v1h-26zM47 72h35v1h-35zM91 72h26v1h-26zM125 72h53v1h-53zM186 72h26v1h-26zM220 72h35v1h-35zM13 73h26v1h-26zM47 73h35v1h-35zM91 73h26v1h-26zM125 73h53v1h-53zM186 73h26v1h-26zM220 73h35v1h-35zM13 74h26v1h-26zM47 74h35v1h-35zM91 74h26v1h-26zM125 74h53v1h-53zM186 74h26v1h-26zM220 74h35v1h-35zM13 75h26v1h-26zM47 75h35v1h-35zM91 75h26v1h-26zM125 75h53v1h-53zM186 75h26v1h-26zM220 75h35v1h-35zM13 76h26v1h-26zM47 76h35v1h-35zM91 76h26v1h-26zM125 76h53v1h-53zM186 76h26v1h-26zM220 76h35v1h-35zM13 77h26v1h-26zM47 77h35v1h-35zM91 77h26v1h-26zM125 77h53v1h-53zM186 77h26v1h-26zM220 77h35v1h-35zM13 78h26v1h-26zM47 78h35v1h-35zM91 78h26v1h-26zM125 78h53v1h-53zM186 78h26v1h-26zM220 78h35v1h-35zM13 79h26v1h-26zM48 79h1v1h-1zM50 79h4v1h-4zM55 79h27v1h-27zM91 79h26v1h-26zM133 79h45v1h-45zM186 79h26v1h-26zM222 79h33v1h-33zM13 80h26v1h-26zM56 80h26v1h-26zM91 80h26v1h-26zM134 80h44v1h-44zM186 80h26v1h-26zM229 80h26v1h-26zM13 81h26v1h-26zM56 81h26v1h-26zM91 81h26v1h-26zM134 81h44v1h-44zM186 81h26v1h-26zM229 81h26v1h-26zM13 82h26v1h-26zM56 82h26v1h-26zM91 82h26v1h-26zM134 82h44v1h-44zM186 82h26v1h-26zM229 82h26v1h-26zM13 83h26v1h-26zM56 83h26v1h-26zM91 83h26v1h-26zM134 83h44v1h-44zM186 83h26v1h-26zM229 83h26v1h-26zM13 84h27v1h-27zM56 84h26v1h-26zM91 84h26v1h-26zM134 84h44v1h-44zM186 84h26v1h-26zM229 84h26v1h-26zM13 85h26v1h-26zM56 85h26v1h-26zM91 85h26v1h-26zM134 85h44v1h-44zM186 85h26v1h-26zM229 85h26v1h-26zM13 86h27v1h-27zM56 86h26v1h-26zM90 86h27v1h-27zM134 86h44v1h-44zM186 86h26v1h-26zM229 86h26v1h-26zM13 87h26v1h-26zM56 87h26v1h-26zM91 87h26v1h-26zM134 87h44v1h-44zM186 87h26v1h-26zM229 87h26v1h-26z');
async function makeBanner(n) {
  await document.fonts.load("37px Barlow");
  return {width:1080,height:112,creator:n};
}
function paintBanner(c, box) {
  if (!logo?.creator) { c.drawImage(logo,...box); return; }
  c.save(); c.translate(box[0],box[1]); c.scale(box[2]/1080,box[3]/112);
  const pick=(id,d)=>$(id)?.value||d, barColour=pick("bannerBg","#000000");
  c.fillStyle=barColour; c.fillRect(0,37,1080,75);
  c.save(); c.translate(49,0); c.scale(274/270,96/100);
  c.fillStyle=barColour;c.fill(kickBlack);c.fillStyle=pick("bannerLogo","#53fc18");c.fill(kickGreen);c.restore();
  c.font="37px Barlow"; c.textAlign="center";c.textBaseline="middle";
  c.fillStyle=pick("bannerText","#ffffff");c.fillText("KICK.COM/"+logo.creator.toUpperCase(),720,75,650);c.restore();
}
for(const id of ["bannerBg","bannerLogo","bannerText"])$(id)?.addEventListener("input",()=>draw());
// Two-finger preview zoom uses the same persistent transform as the inspector.
// Lock the gesture to the first touched video and visible main split. Never
// reinterpret the remaining finger as a drag when the other finger lifts.
let pinch = null;
const fingers = new Map();
let pinchLocked = false;
function pinchAvailable() {
  return !busy && !$('stage').classList.contains('previewFull');
}
function touchDistance() {
  const [a,b] = [...fingers.values()];
  return Math.hypot(a[0]-b[0],a[1]-b[1]);
}
cv.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch' || !pinchAvailable()) return;
  fingers.set(e.pointerId, [e.clientX,e.clientY]);
  if (fingers.size < 2 && !pinchLocked) return; // existing single-finger editing
  e.preventDefault();
  e.stopImmediatePropagation();
  cv.setPointerCapture(e.pointerId);
  drag = null;
  alignmentGuides = null;
  if (pinchLocked) return;
  pinchLocked = true;
  const a = [...fingers.values()][0];
  const [x,y] = point({clientX:a[0],clientY:a[1]});
  const n = +(split && y > topH());
  if (!media[n] || !footageHit(n,x,y)) return;
  if (previewClock()?.paused === false) $('play').onclick();
  const p = n ? null : spanAtTime(media[0]?.currentTime || 0);
  const index = p ? pieces().findIndex(q=>q[0]===p[0] && q[1]===p[1]) : -1;
  if (!n && index < 0) return;
  if (n) focusTimeline('secondary'); else focusTimeline('main',index);
  const z = p ? (editForSpan(p)?.view[2] ?? views[0][2]) : views[n][2];
  pinch = { n, p, source:media[n], len:Math.max(1,touchDistance()), z, changed:false };
}, true);
cv.addEventListener('pointermove', e => {
  if (e.pointerType !== 'touch' || !fingers.has(e.pointerId)) return;
  fingers.set(e.pointerId,[e.clientX,e.clientY]);
  if (!pinchLocked) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (!pinch || fingers.size !== 2 || !pinchAvailable()) return;
  const {n,p,source,len,z} = pinch;
  if (media[n] !== source || n && !split) {pinch=null;return;}
  const current = p ? (editForSpan(p)?.view[2] ?? views[0][2]) : views[n][2];
  const next = clamp(z*touchDistance()/len,.1,4);
  if (Math.abs(next-current)<.001) return;
  // Snapshot main segment edits once, rather than once for every touch move.
  if (p && !pinch.changed) cutCommit();
  pinch.changed = true;
  // Keep the current fit/cover mode: switching it here would jump in scale.
  if (p) ensureSegment(p).view[2] = next; else views[n][2] = next;
  focusLayer(n);
  clearFinished();
  draw();
}, true);
for (const ev of ['pointerup','pointercancel','lostpointercapture']) {
  cv.addEventListener(ev, e => {
    if (e.pointerType !== 'touch') return;
    fingers.delete(e.pointerId);
    pinch = null;
    if (!fingers.size) pinchLocked = false;
  }, true);
}
window.addEventListener('blur',()=>{fingers.clear();pinch=null;pinchLocked=false;drag=null;alignmentGuides=null;});
// Older WebKit may also emit proprietary gesture events. Prevent page zoom
// only over the editing canvas; browser accessibility zoom elsewhere stays on.
for (const ev of ['gesturestart','gesturechange','gestureend'])
  cv.addEventListener(ev,e=>{if(pinchAvailable())e.preventDefault();},{passive:false});
$("markIn").onclick = () => {
  if (media[0]) {
    const t = +media[0].currentTime.toFixed(2);
    if (t >= end()) return showStatus("Start must be before end.");
    $("begin").value = t;
    $("begin").onchange();
    draw();
  }
};
$("markOut").onclick = () => {
  if (media[0]) {
    const t = Math.min(media[0].duration, +media[0].currentTime.toFixed(2));
    if (t <= start()) return showStatus("End must be after start.");
    $("end").value = t;
    draw();
  }
};
$("whole").onclick = () => {
  $("begin").value = 0;
  $("end").value = "";
  $("begin").onchange();
  draw();
};
let linkRequest = 0;
$("getUrl").onclick = async () => {
  const request = ++linkRequest, initial = loadSerial[0], previous = media[0];
  const controller = new AbortController();
  const task = taskProgress.begin("Import video link", "Connecting to video source…", {cancel: () => controller.abort(), cancelLabel: "Cancel import"});
  try {
    const url = new URL($("link").value);
    if (url.protocol !== "https:") throw Error();
    showStatus("Importing…");
    const r = await fetch(url, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: controller.signal,
    });
    if (!r.ok) throw Error();
    const file = await taskProgress.blob(r, task, "Downloading video", Infinity, controller.signal);
    controller.signal.throwIfAborted(); task.cancellation(null);
    task.update("Opening video in editor…");
    if (request !== linkRequest) return;
    if (initial !== loadSerial[0] || previous !== media[0]) return showStatus("Your edit changed. Import the link again if needed.");
    if (!(await load(0, file, "Imported clip"))) return;
  } catch {
    if (request === linkRequest) showStatus(controller.signal.aborted ? "Import cancelled." : "Link unavailable. Download the clip and choose it from Files.");
  } finally { task.end(); }
};
async function openInput(file) {
  const M = await MB;
  return new M.Input({
    formats: M.ALL_FORMATS,
    source: new M.BlobSource(file),
  });
}
async function updateSource(file) {
  let input;
  sourceRate = 30;
  $("sourceInfo").textContent = "Reading source…";
  try {
    input = await openInput(file);
    const track = await input.getPrimaryVideoTrack(),
      stats = await track.computePacketStats(100);
    if (file !== media[0]?.file) return;
    sourceRate = file.name?.endsWith("-still.mp4") && stats.averagePacketRate<=2 ? 30 : clamp(stats.averagePacketRate || 30, 1, 120);
    $("sourceInfo").textContent =
      "Source · " +
      media[0].videoWidth +
      " × " +
      media[0].videoHeight +
      " · " +
      sourceRate.toFixed(2) +
      " fps";
  } catch {
    if (file === media[0]?.file) $("sourceInfo").textContent =
      "Could not read source FPS. Defaulting to 30.";
  } finally {
    input?.dispose();
  }
}
// Master keeps the highest bitrate that stays inside the 1.5 GB export limit.
let bestRate = false;
const MAX_RATE = 240;
function fitRate(seconds) {
  return Math.max(1, Math.min(MAX_RATE, Math.floor(1.45e9 * 8 / Math.max(seconds, .1) / 1e6 - .16)));
}
function estimate() {
  if (bestRate) {
    const best = fitRate(typeof editedDuration === "function" ? editedDuration() : end()-start());
    if (Number.isFinite(best)) $("rate").value = best;
  }
  const {width:w,height:hOut}=exportDimensions(),
    rate = +$("rate").value,
    f = +$("fps").value || sourceRate;
  $("estimate").textContent =
    w +
    " × " +
    hOut +
    " · " +
    Math.round(f) +
    " fps · about " +
    (((rate + 0.16) * Math.max(0, typeof editedDuration === "function" ? editedDuration() : end()-start())) / 8).toFixed(1) +
    " MB";
  $("qualityHint").textContent =
    (f > 60 || f < 23 ? "TikTok only takes 23–60 fps. " : "") +
    (+$("res").value > 1080 ? "4K and 1440p use more memory. " : "");
  const exportScale=w/W;
  for(const n of (split?[0,1]:[0])){
    const m=media[n]; if(!m)continue;
    const h=n?H-topH():(band()?.height||topH()), mw=m.videoWidth||m.naturalWidth||m.width,mh=m.videoHeight||m.naturalHeight||m.height;
    const factor=(n&&$("fit").checked?Math.min(W/mw,h/mh):Math.max(W/mw,h/mh)*views[n][2])*exportScale;
    if(factor>1.05)$("qualityHint").textContent+=`${n?"Gameplay":"Your clip"} is upscaled ${factor.toFixed(1)}×, so it can look softer. `;
  }
}
for (const id of ["res", "fps", "rate"]) $(id).oninput = () => { if (id !== "fps") bestRate = false; estimate(); };
$("socialPreset").onclick = () => {
  bestRate = false;
  $("res").value = 1080;
  $("fps").value = 60;
  $("rate").value = 20;
  estimate();
};
$("mobilePreset").onclick = () => {
  bestRate = false;
  $("res").value = 720;
  $("fps").value = 30;
  $("rate").value = 6;
  estimate();
};
async function db(action, key, value) {
  const base = await new Promise((ok, bad) => {
    const q = indexedDB.open("n1r0ntv-studio", 1);
    q.onupgradeneeded = () => q.result.createObjectStore("files");
    q.onsuccess = () => ok(q.result);
    q.onerror = () => bad(q.error);
  });
  try {
    return await new Promise((ok, bad) => {
      const tx = base.transaction("files", "readwrite"),
        store = tx.objectStore("files");
      if (action === "renameProject") {
        // Atomically move the saved project without replacing another project.
        const old = store.get(key); let problem;
        old.onsuccess = () => {
          if (old.result === undefined) { problem = Error("Saved project no longer exists."); tx.abort(); return; }
          const target = store.get(value);
          target.onsuccess = () => {
            if (target.result !== undefined) { problem = Error("A project with that name already exists."); tx.abort(); return; }
            store.add(old.result, value); store.delete(key);
          };
        };
        tx.oncomplete = () => ok(true);
        tx.onabort = () => bad(problem || tx.error || Error("Could not rename project."));
        return;
      }
      const op =
        action === "put"
          ? store.put(value, key)
          : action === "all"
            ? store.getAllKeys()
            : store[action](key);
      tx.oncomplete = () => ok(op.result);
      tx.onabort = () => bad(tx.error);
    });
  } finally {
    base.close();
  }
}
async function quick(action) {
  const k = "quick/" + $("slot").value,
    info = $("quickInfo"),
    label = $("slot").selectedOptions[0].textContent;
  const task = taskProgress.begin(label, action === "use" ? "Opening saved clip…" : action === "save" ? "Saving clip…" : "Clearing saved slot…");
  try {
    if (action === "save") {
      if (!media[1]?.play) return showStatus("Add a bottom video first.");
      if ((await db("count", k)) && !await nConfirm("Replace " + label + "?")) return;
      await db("put", k, {file:media[1].file, silent:secondarySilent, credit:secondaryCredit});
      info.textContent = label + " saved.";
    }
    if (action === "clear" && await nConfirm("Clear " + label + "?")) {
      await db("delete", k);
      info.textContent = "Slot cleared.";
    }
    if (action === "use") {
      const f = await db("get", k);
      if (!f) {
        info.textContent = "Empty slot. Add a bottom video, then save it here.";
        return;
      }
      if (!media[0]) return showStatus("Add the main clip first.");
      if (!(await load(1, f.file || f, label, {silent:f.silent,credit:f.credit}))) return;
      $("mute1").checked = true;

      $("fit").checked = false;
      mix();
      focusLayer(1);
      draw();
      info.textContent = "Looping · muted";
    }
  } catch {
    info.textContent = "Check available device storage.";
  } finally { task.end(); }
}
async function listProjects() {
  try {
    $("projectsList").replaceChildren(
      ...(await db("all"))
        .filter((k) => k.startsWith("project/"))
        .map((k) => new Option(k.slice(8), k)),
    );
  } catch {
    showStatus("NStudio storage unavailable.");
  }
}
const controls = () =>
  [
    ...document.querySelectorAll(
      "#tools input:not([type=file]),#tools select,#tools textarea",
    ),
  ].filter(
    (x) =>
      x.id && !x.closest("#publish,#bufferSettings,#clipEdit,#streamers,#safeZones,#captionTimelinePanel,#aiClips,#watermark") && !["canvasRatio","recoveryEnabled","projectsList", "slot", "link", "projectName", "gameFilter", "gameSearch", "gameTarget", "panX", "panY", "bannerSearch", "bannerPreset"].includes(x.id),
  );
let currentSavedProject = null, projectOperation = false;
$("saveProject").onclick = async () => {
  if (projectOperation || busy) return;
  const name = $("projectName").value.trim();
  if (!name || !media[0])
    return showStatus("Enter a name and add your main clip.");
  projectOperation = true;
  const task = taskProgress.begin(name, "Saving project and media…");
  try {
    const k = "project/" + name;
    if ((await db("count", k)) && !await nConfirm("Replace this project?")) return;
    await db("put", k, projectSnapshot());
    await listProjects();
    $("projectsList").value = k;
    currentSavedProject = k;
    setWorkspaceName(name);
    showStatus("Project saved on this device.");
  } catch {
    showStatus("Storage full or unavailable. Export your MP4 instead.");
  } finally { task.end(); projectOperation = false; }
};
$("deleteProject").onclick = async () => {
  if (projectOperation || busy) return;
  const k = $("projectsList").value;
  if (k && await nConfirm("Delete the saved project?")) {
    projectOperation = true;
    try { await db("delete", k); if (currentSavedProject === k) currentSavedProject = null; await listProjects(); }
    catch { showStatus("Could not delete project."); }
    finally { projectOperation = false; }
  }
};
$("openProject").onclick = async () => {
  if (projectOperation || busy) return;
  return openSavedProject($("projectsList").value);
};
async function openSavedProject(k) {
  if(projectOperation || busy) return;
  if (
    !k ||
    (media[0] && !await nConfirm("Replace your current edit with the saved project?"))
  )
    return;
  projectOperation = true;
  const task = taskProgress.begin("Open saved project", "Reading project and media…");
  try {
    const v = await db("get", k);
    if (!v) throw Error("Project not found");
    if (!(await load(0, v.files[0], v.labels?.[0] || "Main clip"))) return;
    $("remove").click();
    if (v.files[1] && !(await load(1, v.files[1], v.labels?.[1] || "Secondary", {silent:v.secondarySilent,credit:v.secondaryCredit,restore:true}))) return;
    setCanvasRatio(v.canvasRatio||"9:16",{remap:false,refresh:false});
    mode(v.split);
    setBlur(v.blurEnabled);
    captionEngine.loadBlurPreferences();
    for (const [id, val] of v.settings) {
      const x = $(id);
      if (x && !x.closest("#publish,#bufferSettings,#clipEdit,#streamers,#safeZones")) x[x.type === "checkbox" ? "checked" : "value"] = val;
    }
    // Re-apply restored search filters so the lists match the restored text.
    for (const id of ["musicSearch", "sfxSearch"]) $(id).oninput?.();
    normalMuted = v.normalMuted ?? false;
    splitMuted = v.splitMuted ?? false;
    updatePost();
    if (v.customLogo) await banner(v.customLogo);
    else await banner();
    [bar, cap, manualY, manualX, pinned, cuePos] = [
      v.bar,
      v.cap,
      v.manualY,
      v.manualX,
      v.pinned,
      v.cuePos,
    ];
    captionEngine.restore(v.stamps);
    if(typeof restoreTimelineMedia === "function") await restoreTimelineMedia(v.timelineV2);
    v.views.forEach((a, i) => (views[i] = a));
    updatePost();
    window.autoAccents = v.autoAccents || [];
    currentSavedProject = k.startsWith("project/") ? k : null;
    setWorkspaceName(currentSavedProject ? k.slice(8) : (v.recoveryName || "Recovered") + " (recovered)");
    $("percent").value = $("sharp").value + "%";
    $("neon").onchange();
    // Validate the restored trim, then route through the seek handler so the
    // playhead lands on the first retained segment (sourceAt(0)) rather than
    // inside a deleted opening range.
    if (!validTrim()) showStatus("Choose a start within the clip.");
    $("seek").value = 0;
    $("seek").oninput();
    focusLayer(0);
    mix();
    sync();
    draw();
    tab("frame");
    window.restoreDeskMedia?.(v);
    showStatus("Project loaded.");
  } catch {
    showStatus("Could not reopen this project.");
  } finally { task.end(); projectOperation = false; }
};
$("newProject").onclick = async () => {
  if (!projectOperation && !busy && await nConfirm("Clear unsaved changes and start again?")) location.reload();
};
function postText(){return [$('site').value==='YouTube'?$('title').value.trim()||(typeof autoShortTitle==='function'?autoShortTitle():''):'',$('desc').value.trim()].filter(Boolean).join('\n\n');}
function updatePost() {
  const site = $("site").value;
  $("titleBox").hidden = site !== "YouTube";
  $("copyPreview").textContent = postText();
  $("platform").href = {
    TikTok: "https://www.tiktok.com/tiktokstudio/upload",
    Instagram: "https://www.instagram.com/",
    YouTube: "https://studio.youtube.com/",
    X: "https://x.com/compose/post",
  }[site];
  $("platform").textContent = "Open " + site;
  if(typeof refreshPublishUI === "function") refreshPublishUI();
}
for (const id of ["site", "tags", "desc", "title"]) $(id).oninput = updatePost;
updatePost();
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(postText());
    showStatus("Post text copied.");
  } catch {
    showStatus("Select the text to copy it manually.");
  }
};
async function fileInfo(file) {
  let input;
  try {
    input = await openInput(file);
    const track = await input.getPrimaryVideoTrack(),
      stats = await track.computePacketStats(180);
    if (file !== finishedFile) return;
    const f = stats.averagePacketRate;
    $("finished").textContent +=
      " · " +
      track.displayWidth +
      " × " +
      track.displayHeight +
      " · " +
      f.toFixed(1) +
      " fps · " +
      (stats.averageBitrate / 1e6).toFixed(1) +
      " Mbps (sample)";
    if (f > 60.1 || f < 22.9)
      $("finished").textContent +=
        " · Outside the TikTok API frame-rate range.";
  } catch {
  } finally {
    input?.dispose();
  }
}
function clearFinished() {
  if (!finishedFile) return;
  finishedFile = null;
  const video = $("finalVideo"),
    link = $("download");
  video.pause();
  video.removeAttribute("src");
  video.load();
  URL.revokeObjectURL(link.href);
  link.removeAttribute("href");
  video.hidden = link.hidden = true;
  $("ready").value = "";
  $("finished").textContent = "Edit changed. Export again or choose an MP4 to share.";
  if(typeof refreshPublishUI === "function") refreshPublishUI();
}
var finishedMusicCredits = "";
function finish(file, fromEditor = false) {
  finishedMusicCredits = fromEditor && typeof activeMusicCredits === "function" ? activeMusicCredits() : "";
  if(file !== finishedFile && typeof resetVideoPublish === "function") resetVideoPublish();
  if ($("download").href) URL.revokeObjectURL($("download").href);
  finishedFile = file;
  $("download").href = $("finalVideo").src = URL.createObjectURL(file);
  $("finalVideo").hidden = $("download").hidden = false;
  $("download").download = file.name;
  updatePost();
  $("finished").textContent =
    file.name + " · " + (file.size / 1e6).toFixed(1) + " MB";
  fileInfo(file);
  tab("publish");
}
$("ready").onchange = (e) => {
  if (e.target.files[0]) finish(e.target.files[0]);
  e.target.value="";
};
$("share").onclick = async () => {
  if (!finishedFile) return showStatus("Choose or export a video first.");
  const files = [finishedFile];
  if (!navigator.canShare?.({ files }))
    return showStatus("Use Download MP4, then open your platform.");
  try {
    await navigator.share({ files, text: postText() });
  } catch (e) {
    if (e.name !== "AbortError")
      showStatus("Download the file and post from your app.");
  }
};
Promise.all(
  ["Anton", "Lilita", "Barlow"].map((name) =>
    document.fonts.load("54px " + name),
  ),
).then(draw);
draw();

const editInputs = new Set(["headlineCustomColors","headlineInk","headlinePaper","headlineEdge","cueAccent1","cueAccent2","cueAccent3","cueEmoji","ratio","fit","sharp","bandY","begin","end","mute0","mute1","vol0","vol1","offset","zoom","look","font","ink","edge","paper","pt","stroke","visible","cues","text","size","style","below","intro","creator","custom","mark","width","bannerBg","bannerLogo","bannerText","blue","neon","linePos","thick","span","power","tint","hex","res","fps","rate","panX","panY","bannerScale","headlineWidth"]);
const editButtons = new Set(["split","normal","fill","middle","blurBtn","switchGameplay","reset","preset","less","more","centre","markIn","markOut","whole","only0","only1","both","align","follow","snap","socialPreset","mobilePreset","masterPreset","transcribe","referenceSingle","referenceSplit","bannerSnap","bannerReset","headlineReset","headlineTop"]);
for (const ev of ["input","change"]) document.addEventListener(ev, e=>{if(editInputs.has(e.target.id)) clearFinished();});
document.addEventListener("click", e=>{if(editButtons.has(e.target.closest("button")?.id)) clearFinished();});
cv.addEventListener("pointermove", ()=>{if(drag || pinch) clearFinished();});
// Wheel invalidates an export only after a real zoom change (quick-actions.js).

function projectSnapshot(){return {
      autoAccents: window.autoAccents || [],
      files: media.map((m) => m?.file),
      timelineV2: typeof saveTimelineMedia === "function" ? saveTimelineMedia() : null,
      secondarySilent,
      secondaryCredit,
      labels: [$("file0").textContent,$("file1").textContent],
      split,
      normalMuted: split ? normalMuted : $("mute0").checked,
      splitMuted: split ? $("mute0").checked : splitMuted,
      blurEnabled,
      canvasRatio,
      bar,
      cap,
      manualY,
      manualX,
      pinned,
      views,
      customLogo,
      cuePos,
      stamps: captionEngine.save(),
      settings: controls().map((x) => [
        x.id,
        x.type === "checkbox" ? x.checked : x.value,
      ]),
    };}
