"use strict";
// v1.0: clearer Export / Post / My posts / Accounts pages.
// Layout and wording only. Every control keeps its id and its behaviour.
(() => {
  const NAMES = { quality: "Save video", publish: "Post online", published: "My posts", bufferSettings: "Connect accounts" };
  const INFO = {
    quality: "Turn your edit into an MP4 on this PC. Pick a preset, then press Export MP4.",
    publish: "Post a finished video to TikTok, Instagram, YouTube and X, now or on a schedule.",
    published: "Everything you posted from NStudio. Pick a platform and account, then press Refresh posts.",
    bufferSettings: "NStudio posts through Buffer, a free service that links your TikTok, Instagram, YouTube and X. You only do this once.",
  };
  const STEPS = [["quality", "1", "Save video"], ["publish", "2", "Post online"], ["published", "3", "My posts"]];
  const set = (el, text) => { if (el) el.textContent = text; };

  // Side menu and page names.
  for (const [id, name] of Object.entries(NAMES)) {
    if (pages[id]) pages[id][0] = name;
    set($("tab_" + id), name);
  }

  // Step guide at the top of every output page.
  for (const id of Object.keys(NAMES)) {
    const section = $(id);
    if (!section || section.querySelector(".flow37")) continue;
    const guide = document.createElement("div");
    guide.className = "flow37";
    guide.innerHTML = '<ol class="steps37">' + STEPS.map(([to, n, label]) =>
      `<li><button type="button" data-to="${to}" class="${to === id ? "on" : ""}"${to === id ? ' aria-current="step"' : ""}><i>${n}</i>${label}</button></li>`).join("") +
      `</ol><p class="info37">${INFO[id]}</p>`;
    guide.addEventListener("click", e => { const b = e.target.closest("button[data-to]"); if (b && b.dataset.to !== id) tab(b.dataset.to); });
    const heading = (id === "publish" && $("publishWorkspaceHeader")) || section.querySelector(":scope > .panelHeading") || section.querySelector(":scope > h2");
    if (id === "publish") guide.classList.add("wide37");
    heading ? heading.after(guide) : section.prepend(guide);
    set(section.querySelector("h2"), NAMES[id]);
  }

  // ---- Save video (Export) ----
  const q = $("quality");
  if (q) {
    q.classList.add("out37");
    const old = [...q.children].find(e => e.tagName === "B" && /Export video/.test(e.textContent));
    old?.remove();
    // Presets first, in one clear group.
    const presets = document.createElement("div");
    presets.className = "group37";
    presets.innerHTML = '<b class="label37">Quick presets</b><div class="grid37" id="presetGrid37"></div><small>Presets fill in the settings below. You can still change them.</small>';
    const grid = presets.querySelector(".grid37");
    const label = (id, text, title) => { const b = $(id); if (!b) return; b.textContent = text; b.title = title; grid.append(b); };
    label("short34", "TikTok / Reels / Shorts", "9:16 vertical, 1080p, 60 fps for a 60 fps clip, otherwise 30");
    label("tube34", "YouTube", "16:9 landscape, 1080p, 60 fps for a 60 fps clip, otherwise 30");
    label("socialPreset", "1080p · 60 fps", "Smooth 60 fps for social apps");
    label("mobilePreset", "Faster · 720p 30 fps", "Quicker export, good for slower PCs");
    label("masterPreset", "Master · 4K 120 fps", "Best quality: 4K, 120 fps and the highest bitrate that fits");
    const firstRow = q.querySelector("#res")?.closest(".row");
    const settings = document.createElement("div");
    settings.className = "group37";
    settings.innerHTML = '<b class="label37">Settings</b>';
    if (firstRow) {
      firstRow.before(presets);
      firstRow.before(settings);
      settings.append(firstRow);
      const rate = $("rate")?.closest("label");
      if (rate) {
        rate.firstChild.textContent = "Quality (bitrate, Mbps) ";
        rate.title = "Higher is sharper but makes a bigger file. 12 to 20 is plenty for social apps.";
        settings.append(rate);
      }
      for (const id of ["estimate", "sourceInfo", "qualityHint"]) if ($(id)) settings.append($(id));
    }
    // Old empty preset row, now unused.
    for (const row of q.querySelectorAll(":scope > .row")) if (!row.children.length) row.remove();
    const save = $("save");
    if (save) {
      const done = document.createElement("div");
      done.className = "group37 go37";
      save.before(done);
      done.append(save);
      const hint = save.nextElementSibling?.tagName === "SMALL" ? save.nextElementSibling : [...q.children].find(e => e.tagName === "SMALL" && /Keep this tab open/.test(e.textContent));
      if (hint) { hint.textContent = "Keep NStudio open while it exports. When it finishes, press Post online to share it."; done.append(hint); }
    }
    const back = $("close34");
    if (back) { back.textContent = "Back to editor"; q.querySelector(".panelHeading")?.append(back) || q.querySelector("h2")?.after(back); }
  }

  // ---- Post online (Publish) ----
  const p = $("publishComposer");
  if (p) {
    $("publish").classList.add("out37");
    const intro = [...p.children].find(e => e.tagName === "SMALL" && /Choose a platform tab/.test(e.textContent));
    if (intro) intro.textContent = "Use the TikTok / Instagram / YouTube / X tabs to write and preview each post. The preview on the right shows how it will look.";
    const heads = [...p.children].filter(e => e.tagName === "B");
    for (const b of heads) {
      if (/^1\.\s*Video/.test(b.textContent)) b.textContent = "1. Choose the video";
      else if (/^2\.\s*Destinations/.test(b.textContent)) b.textContent = "2. Choose where to post";
      else if (/^4\.\s*Publishing/.test(b.textContent)) b.textContent = "4. Post now or schedule";
      if (/^\d\./.test(b.textContent)) b.classList.add("step37");
    }
    const desc = $("publishPlatformHeading");
    if (desc && !p.querySelector(".step37.s3")) {
      const s3 = document.createElement("b");
      s3.className = "step37 s3";
      s3.textContent = "3. Write the description";
      desc.before(s3);
    }
    const conn = $("publishConnection"), connBox = conn?.parentElement;
    set($("openBufferSettings"), "Connect accounts");
    const paint = () => connBox?.classList.toggle("warn37", /not connected/i.test(conn.textContent));
    if (conn) { paint(); new MutationObserver(paint).observe(conn, { childList: true, characterData: true, subtree: true }); }
    const finished = $("finished");
    if (finished && /Export your edit or choose/.test(finished.textContent)) finished.textContent = "Choose an MP4 you saved, or use the video you are editing.";
  }
  set($("publishBack"), "Back to editor");
  set(document.querySelector("#publishWorkspaceHeader .publishHeading"), "Post online");

  // ---- My posts (Published) ----
  const pd = $("published");
  if (pd) {
    pd.classList.add("out37");
    const note = [...pd.children].find(e => e.tagName === "SMALL" && /Posts sent through Buffer/.test(e.textContent));
    if (note) note.textContent = "Only posts sent from NStudio show here. To delete or hide a post, open it on its app.";
  }

  // ---- Connect accounts (Buffer) ----
  const bs = $("bufferSettings");
  if (bs) {
    bs.classList.add("out37");
    const b = [...bs.children].find(e => e.tagName === "B" && /Account connection/.test(e.textContent));
    set(b, "Connect with Buffer");
    const setup = $("bufferSetup")?.querySelector("small");
    if (setup && /Connect using an API key/.test(setup.textContent)) setup.innerHTML = "<b>1.</b> Press <b>Get an API key</b> and copy your key from Buffer. <b>2.</b> Paste it below. <b>3.</b> Press <b>Connect Buffer</b>. The key is stored encrypted on this PC only.";
    set($("openPublish"), "Go to Post online");
  }

  // Every full page has the same way back, next to Reset.
  for (const id of ["published", "aiClips", "streamers"]) {
    const row = $(id)?.querySelector(".panelHeading"), reset = row?.querySelector(".sectionReset");
    if (!row || row.querySelector(".backBtn37")) continue;
    const kick = $(id).querySelector(".kickBrowserHeader");
    const back = document.createElement("button");
    back.type = "button"; back.className = "backBtn37"; back.textContent = "Back to editor";
    back.onclick = () => tab("frame");
    row.insertBefore(back, reset);
    if (kick) { row.insertBefore($("kickBrowserToggle"), reset); kick.remove(); }
  }

  // ---- After an export: "Your video is ready" choice ----
  const mb = n => (n / 1e6).toFixed(1) + " MB";
  const done = document.createElement("dialog");
  done.id = "exportDone37";
  done.innerHTML = `<div class="done37">
    <div class="doneHead37"><span class="tick37">✓</span><div><h3>Your video is ready</h3><small id="doneInfo37"></small></div></div>
    <video id="donePreview37" muted playsinline loop></video>
    <p class="doneAsk37">What do you want to do with it?</p>
    <div class="doneChoices37">
      <button type="button" id="doneDownload37" class="primary"><b>Download MP4</b><small>Save it to your PC (Downloads folder)</small></button>
      <button type="button" id="donePost37"><b>Post online</b><small>Post to TikTok, Instagram, YouTube or X from NStudio</small></button>
    </div>
    <small id="doneSaved37" class="saved37" hidden>Saved to your Downloads folder.</small>
    <button type="button" id="doneEdit37" class="quietButton">Keep editing</button>
  </div>`;
  document.body.append(done);
  const preview = done.querySelector("#donePreview37");
  const close = () => { preview.pause(); preview.removeAttribute("src"); preview.load(); if (done.open) done.close(); };
  const download = () => {
    const a = $("download");
    if (!a?.href) return;
    a.click();
    $("doneSaved37").hidden = false;
    set($("doneDownload37").querySelector("b"), "Downloaded ✓");
  };
  $("doneDownload37").onclick = download;
  $("donePost37").onclick = () => { close(); tab("publish"); };
  $("doneEdit37").onclick = () => { close(); tab("frame"); };
  done.addEventListener("cancel", e => { e.preventDefault(); $("doneEdit37").click(); });
  done.addEventListener("click", e => { if (e.target === done) $("doneEdit37").click(); });

  // Save video page: show the last export so it is never lost after leaving the dialog.
  const last = document.createElement("div");
  last.id = "lastExport37";
  last.className = "group37 last37";
  last.hidden = true;
  last.innerHTML = '<b class="label37">Last export</b><small id="lastInfo37"></small><div class="row"><button type="button" id="lastDownload37">Download MP4</button><button type="button" id="lastPost37">Post online</button></div>';
  $("presetGrid37")?.closest(".group37")?.before(last);
  $("lastDownload37").onclick = () => $("download")?.href && $("download").click();
  $("lastPost37").onclick = () => tab("publish");
  const showLast = () => {
    const f = typeof finishedFile !== "undefined" ? finishedFile : null;
    last.hidden = !f;
    if (f) set($("lastInfo37"), f.name + " · " + mb(f.size));
  };

  // Post online, step 1: a clear Download button once a video is chosen.
  const dl = $("download");
  if (dl) { dl.classList.add("button37"); dl.textContent = "Download MP4 to this PC"; }

  const baseFinish = window.finish, baseClear = window.clearFinished;
  if (typeof baseFinish === "function") {
    window.finish = function (file, fromEditor = false) {
      const fromExport = fromEditor && document.querySelector("main")?.dataset.page === "quality";
      const result = baseFinish.apply(this, arguments);
      showLast();
      if (fromExport && file) {
        set($("doneInfo37"), file.name + " · " + mb(file.size));
        set($("doneDownload37").querySelector("b"), "Download MP4");
        $("doneSaved37").hidden = true;
        preview.src = $("download").href;
        preview.play().catch(() => {});
        if (!done.open) done.showModal();
      }
      return result;
    };
  }
  if (typeof baseClear === "function") window.clearFinished = function () { const r = baseClear.apply(this, arguments); showLast(); return r; };
})();
