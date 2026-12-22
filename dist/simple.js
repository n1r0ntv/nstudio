"use strict";
// Finding your way around: a back arrow on every page, one plain line about what the page does,
// and a short "start here" when the project is empty.
(() => {
  const main = document.querySelector("main");
  // These cover the editor, so their arrow always leads back to it.
  const COVER = ["streamers", "aiClips", "quality", "publish", "published", "bufferSettings"];
  const HELP = {
    frame: "Choose how your videos sit in the picture.",
    library: "Pick gameplay to play with your clip.",
    trim: "Cut the start or end, and choose how much room each video gets.",
    clipEdit: "Size, position, blur and sound of the clip you picked.",
    words: "Turn speech into captions, then pick a style.",
    headline: "A title that sits on top of your video.",
    glow: "A coloured line between the two videos.",
    mixer: "Add music and sounds, and set how loud everything is.",
    projects: "Save your edit, or open one you saved before.",
  };
  const arrow = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>';

  const trail = [];
  let here = main.dataset.page || "frame", goingBack = false;
  const working = () => typeof busy !== "undefined" && busy;
  const toEditor = () => {
    if (working()) return;
    let last = "frame";
    while (trail.length) { const id = trail.pop(); if (!COVER.includes(id)) { last = id; break; } }
    goingBack = true; tab(last); goingBack = false;
  };
  const back = () => {
    if (working()) return;
    let id = "frame";
    while (trail.length) { const t = trail.pop(); if (t !== here && !COVER.includes(t)) { id = t; break; } }
    goingBack = true; tab(id); goingBack = false;
  };
  const paint = () => { for (const b of document.querySelectorAll(".arrow37")) b.hidden = here === "frame" && !trail.length; };
  const page = window.deskPage;
  window.deskPage = id => {
    page?.(id);
    if (id !== here) {
      if (!goingBack) { trail.push(here); if (trail.length > 40) trail.shift(); }
      here = id;
    }
    paint();
  };

  // Connect accounts was the only page without a title row.
  const accounts = $("bufferSettings"), title = accounts.querySelector(":scope > h2");
  if (title) { const row = document.createElement("div"); row.className = "panelHeading"; title.before(row); row.append(title); }

  for (const id of Object.keys(pages)) {
    const section = $(id);
    const row = id === "publish" ? $("publishWorkspaceHeader") || section.querySelector(".publishWorkspaceHeader") : section.querySelector(".panelHeading");
    if (!row) continue;
    if (COVER.includes(id)) {
      const b = id === "quality" ? $("close34") : id === "publish" ? $("publishBack") : row.querySelector(".backBtn37") || document.createElement("button");
      b.type = "button"; b.classList.add("backBtn37");
      b.innerHTML = arrow + "<span>Back to editor</span>";
      b.title = "Back to editor (Esc)";
      b.onclick = toEditor;
      row.prepend(b);
    } else {
      const b = document.createElement("button");
      b.type = "button"; b.className = "arrow37"; b.innerHTML = arrow; b.title = "Back"; b.setAttribute("aria-label", "Back");
      b.onclick = back;
      row.prepend(b);
      if (HELP[id]) { const p = document.createElement("p"); p.className = "help37"; p.textContent = HELP[id]; row.after(p); }
    }
  }
  $("kickBrowserToggle")?.remove(); // the page already uses the whole window

  // Saving, posting, past posts and accounts are four tabs of one place.
  for (const list of document.querySelectorAll(".steps37")) {
    const own = list.closest("section")?.id === "bufferSettings";
    const li = document.createElement("li");
    li.innerHTML = `<button type="button" data-to="bufferSettings"${own ? ' class="on" aria-current="step"' : ""}>Accounts</button>`;
    list.append(li);
  }

  addEventListener("keydown", e => {
    if (e.key !== "Escape" || working() || !COVER.includes(here) || here === "quality" || document.querySelector("dialog[open]")) return;
    if (e.target.matches?.("input,textarea,select") || document.querySelector(".previewFull,.socialFull")) return;
    toEditor();
  }, true);

  // Empty project: say what to do first, right where the video will be.
  document.querySelector(".quickStartTitle").textContent = "Your videos";
  const start = document.createElement("div");
  start.id = "start37";
  start.innerHTML = `<h2>Start with a video</h2>
    <button type="button" class="primary" data-go="file"><b>Open a video from this PC</b><small>Or drop it anywhere here</small></button>
    <button type="button" data-go="streamers"><b>Get a Kick or Twitch clip</b><small>Search a streamer and pick a clip</small></button>
    <button type="button" data-go="aiClips"><b>Cut up a long stream</b><small>NStudio finds the best moments for you</small></button>
    <p>Then edit it, and press <b>Export</b> at the top right when you're done.</p>`;
  start.addEventListener("click", e => {
    const go = e.target.closest("button")?.dataset.go;
    if (!go || working()) return;
    if (go === "file") $("f0").click(); else tab(go);
  });
  $("stage").append(start);
  paint();
})();
