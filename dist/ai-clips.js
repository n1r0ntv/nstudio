"use strict";
// AI Clips (v32): turn a long video into ranked short clips. Everything runs on
// this PC through the local server (longform.py); nothing is uploaded anywhere.
(() => {
  const section = $("aiClips");
  if (!section) return;
  // v37: an AI Studio preview never keeps playing in the background. It stops on
  // Edit in timeline / Export / any other button, on leaving AI Studio, on
  // switching browser tab, and when any other video starts playing.
  const stopPreviews = () => { for (const v of section.querySelectorAll("video")) if (!v.paused) v.pause(); };
  window.nstudioStopAiPreviews = stopPreviews;
  section.addEventListener("click", e => { const b = e.target.closest("button"); if (b && !b.classList.contains("quietButton")) stopPreviews(); }, true);
  document.addEventListener("visibilitychange", () => { if (document.hidden) stopPreviews(); });
  document.addEventListener("play", e => { if (!section.contains(e.target)) stopPreviews(); }, true);
  new MutationObserver(() => { if (section.hidden || !section.offsetParent) stopPreviews(); }).observe(section, { attributes: true, attributeFilter: ["hidden", "class", "style"] });
  if (typeof tab === "function") { const baseTab = tab; tab = function (id) { if (id !== "aiClips") stopPreviews(); return baseTab.apply(this, arguments); }; }
  const post = async (path, data, signal) => {
    const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data), signal });
    let body = {};
    try { body = await r.json(); } catch {}
    if (!r.ok) throw Error(body.error || "Local service returned " + r.status + ".");
    return body;
  };
  const fmt = (t) => { t = Math.max(0, +t || 0); const m = Math.floor(t / 60), s = Math.floor(t % 60); return m + ":" + String(s).padStart(2, "0"); };
  const clock = (t) => { const m = Math.floor(t / 60), s = (t % 60).toFixed(1).padStart(4, "0"); return m + ":" + s; };
  const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text != null) n.textContent = text; return n; };
  const button = (id, label, fn, className) => { const b = el("button", className, label); b.type = "button"; if (id) b.id = id; if (fn) b.onclick = fn; return b; };
  const statusLine = el("small"); statusLine.id = "aiClipStatus"; statusLine.setAttribute("role", "status"); statusLine.setAttribute("aria-live", "polite");
  // Panel status line, mirrored to the editor's status bar so it is visible from any tab.
  const say = (text, kind = "") => { statusLine.textContent = text; statusLine.dataset.kind = kind; if (text) showStatus(text); };

  const state = {
    source: null,          // {id, title, duration, bytes, url}
    sourceJob: null,       // import job id while a link download runs
    job: null,             // analysis job id
    result: null,          // analysis payload once done
    selected: new Set(),   // clip ids ticked for batch export
    poll: 0,               // poll timer handle
    busy: false,           // an import or analysis is in flight
    batch: false,          // batch export running
    files: [],             // finished MP4s from the last batch
    tools: null,           // last /status result
    serial: 0,             // invalidates stale polls when a new job starts
  };

  // ---- Panel skeleton -------------------------------------------------------
  // workspace.js wraps each page's <h2> in a .panelHeading row with a Reset button;
  // keep that row (not just the h2) so the Reset control survives the rebuild.
  const heading = section.querySelector(".panelHeading") || section.querySelector("h2");
  const intro = el("p", "panelIntro", "Find highlights in a stream or recording. Your video is analysed locally on this PC.");
  const linkPanel = el("div", "kickSearchPanel");
  linkPanel.append(el("b", null, "01   Source video"));
  const linkRow = el("div", "kickSearchRow");
  const linkInput = el("input"); linkInput.id = "aiClipLink"; linkInput.type = "url"; linkInput.placeholder = "https://youtube.com/watch?v=… · Kick · Twitch · Vimeo · Zoom…";
  linkInput.setAttribute("aria-label", "Long video link"); linkInput.autocomplete = "off"; linkInput.spellcheck = false; linkInput.enterKeyHint = "go";
  const importButton = button("aiClipImport", "Import", () => importLink(), "primary");
  linkRow.append(linkInput, importButton);
  linkInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); importLink(); } });
  const downloadQuality=el("select");downloadQuality.id="aiDownloadQuality";
  for(const [value,name] of [[0,"Original · no resolution cap"],[1080,"1080p"],[720,"720p · smaller download"],[480,"480p · save space"]])downloadQuality.add(new Option(name,value));
  downloadQuality.value="720";
  const qualityLabel=el("label",null,"Link quality");qualityLabel.append(downloadQuality);
  const sectionOnly=el("input");sectionOnly.type="checkbox";sectionOnly.id="aiSectionOnly";
  const sectionLabel=el("label","aiClipCheck");sectionLabel.append(sectionOnly,"Download only the start–end section set below");
  linkPanel.append(linkRow,qualityLabel,sectionLabel,el("small",null,"No fixed file-size limit. The full recording is saved locally unless you select a section. Only import videos you may download and edit."));
  // File drop: a real drop target with a visible state, plus a click-to-choose fallback.
  const drop = el("label", "pick aiClipDrop", "Drop a video file here, or click to choose · MP4, MOV, MKV, WebM");
  drop.htmlFor = "aiClipFile";
  const fileInput = el("input"); fileInput.id = "aiClipFile"; fileInput.type = "file"; fileInput.accept = "video/*,.mp4,.mov,.mkv,.webm,.m4v";
  linkPanel.append(drop, fileInput);
  linkPanel.append(el("small", null, "Files stay in the NStudio folder (.nstudio-longform) until you remove them."));
  // History: every import survives a page refresh and a server restart, until Delete history.
  const historyArea = el("div", "aiHistory"); historyArea.hidden = true;
  const historyHead = el("div", "aiHistoryHead");
  const historyTitle = el("b", null, "History");
  const historyCount = el("small", "aiHistoryCount");
  const clearHistoryButton = button("aiClipClearHistory", "Delete history", () => clearHistory());
  clearHistoryButton.title = "Remove every imported video and its clips from this PC";
  historyHead.append(historyTitle, historyCount, clearHistoryButton);
  const historyList = el("div", "aiHistoryList"); historyList.setAttribute("role", "list");
  historyArea.append(historyHead, historyList);
  linkPanel.append(historyArea);
  const toolsNote = el("small"); toolsNote.id = "aiClipToolsNote"; toolsNote.setAttribute("role", "status");
  const installButton = button("aiClipInstall", "Install free AI tools", () => installTools());
  installButton.hidden = true;
  linkPanel.append(toolsNote, installButton);

  const settingsPanel = el("div", "kickSearchPanel");
  settingsPanel.append(el("b", null, "02   Choose your clips"));
  const presets=el("div","studioPresets");
  const countPresets=el("div","studioPresets");
  const range=el("div","studioRange");
  const hint=el("small");
  const startField=el("input"),endField=el("input");
  for(const [field,id,title,placeholder] of [[startField,"aiRangeStart","Start","0:00"],[endField,"aiRangeEnd","End","Video end"]]){
    const label=el("label",null,title);
    field.id=id;field.type="text";field.placeholder=placeholder;field.maxLength=10;
    label.append(field);range.append(label);
  }
  function seconds(field){
    const text=field.value.trim();
    if(!text)return 0;
    if(!/^\d+(?::[0-5]?\d){0,2}$/.test(text))return NaN;
    return text.split(":").reduce((n,s)=>n*60+Number(s),0);
  }
  function updateSummary(){
    const s=settingsPayload();
    const total=(s.range_end||state.source?.duration||0)-s.range_start;
    hint.textContent="Up to "+s.count+" clips · target "+s.target_len+"s"+(total>0?" · "+fmt(total)+" to analyse":"")+" · Results depend on speech and available footage.";
    for(const b of presets.children)b.setAttribute("aria-pressed",String(b.dataset.times===[s.min_len,s.target_len,s.max_len].join()));
    for(const b of countPresets.children)b.setAttribute("aria-pressed",String(+b.dataset.count===s.count));
  }
  for(const n of [1,3,5,10,20,30]){
    const b=button(null,String(n),()=>{$("aiClipCount").value=n;updateSummary()});
    b.dataset.count=n;countPresets.append(b);
  }
  for(const [label,...times] of [["Auto",15,30,60],["Under 30s",5,20,29],["30–60s",30,45,60],["60–90s",60,75,90],["90s–3m",90,120,180]]){
    const b=button(null,label,()=>{["Min","Target","Max"].forEach((name,i)=>$("aiClip"+name).value=times[i]);updateSummary()});
    b.dataset.times=times.join();presets.append(b);
  }
  range.append(button("aiFullRange","Full video",()=>{startField.value=endField.value="";updateSummary()}));
  settingsPanel.append(el("small",null,"Number of clips"),countPresets,el("small",null,"Preferred length"),presets);
  const grid = el("div", "aiClipGrid");
  const numberField = (id, label, value, min, max, step) => {
    const l = el("label", null, label); const i = el("input"); i.id = id; i.type = "number"; i.value = value; i.min = min; i.max = max; i.step = step; i.inputMode = "decimal";
    l.append(i); return l;
  };
  grid.append(
    numberField("aiClipCount", "Clips to find (1–30)", 10, 1, 30, 1),
    numberField("aiClipMin", "Min length (s)", 15, 5, 120, 1),
    numberField("aiClipTarget", "Target length (s)", 30, 5, 180, 1),
    numberField("aiClipMax", "Max length (s)", 60, 5, 180, 1),
  );
  const modelLabel = el("label", "aiClipWide", "Speech model"); const modelSelect = el("select"); modelSelect.id = "aiClipModel";
  for (const [value, label] of [["tiny", "Fast · Tiny · lowest accuracy"], ["base", "Quick · Base · clear speech"], ["small", "Balanced · Small (recommended)"], ["medium", "Accurate · Medium · slower"], ["large", "Best · Large-v3 · needs a strong PC"]]) modelSelect.add(new Option(label, value));
  modelSelect.value = "small"; modelLabel.append(modelSelect);
  const langLabel = el("label", null, "Spoken language (optional)"); const langInput = el("input"); langInput.id = "aiClipLang"; langInput.type = "text"; langInput.placeholder = "auto · or en, es, it…"; langInput.maxLength = 8; langInput.autocomplete = "off"; langLabel.append(langInput);
  const focusLabel = el("label", "aiClipWide", "Focus topic (optional · e.g. “clutch round”, “the argument”)"); const focusInput = el("input"); focusInput.id = "aiClipFocus"; focusInput.type = "text"; focusInput.placeholder = "Bias the choice toward these words"; focusInput.maxLength = 200; focusLabel.append(focusInput);
  grid.append(modelLabel, langLabel, focusLabel);
  const reframeLabel = el("label", "aiClipCheck"); const reframeBox = el("input"); reframeBox.id = "aiClipReframe"; reframeBox.type = "checkbox"; reframeLabel.append(reframeBox, document.createTextNode(" Auto-reframe to 9:16 and follow the speaker"));
  settingsPanel.append(grid,el("small",null,"Analyse a section · mm:ss or h:mm:ss"),range,reframeLabel,hint);
  settingsPanel.addEventListener("input",updateSummary);

  const runRow = el("div", "aiClipRunRow");
  const analyseButton = button("aiClipAnalyse", "Find clips", () => startAnalysis(), "primary");
  const cancelButton = button("aiClipCancel", "Cancel", () => cancelJob()); cancelButton.hidden = true;
  const removeButton = button("aiClipRemove", "Remove source", () => removeSource()); removeButton.hidden = true;
  runRow.append(analyseButton, cancelButton, removeButton);
  const progressBar = el("progress"); progressBar.id = "aiClipProgress"; progressBar.max = 100; progressBar.hidden = true; progressBar.setAttribute("aria-label", "Analysis progress");
  const stageLabel = el("small"); stageLabel.id = "aiClipStage"; stageLabel.setAttribute("role", "status"); stageLabel.setAttribute("aria-live", "polite");
  const sourceLabel = el("small"); sourceLabel.id = "aiClipSource";

  const listHead = el("div", "aiClipListHead");
  const listTitle = el("b", null, "03   Highlights");
  const sort=el("select");sort.id="aiClipSort";sort.setAttribute("aria-label","Sort clips");
  for(const [key,label] of [["score","Highest score"],["start","Timeline order"],["length","Shortest first"]])sort.add(new Option(label,key));
  sort.onchange=()=>renderClips();
  const selectAll = el("label", "aiClipCheck"); const selectAllBox = el("input"); selectAllBox.id = "aiClipSelectAll"; selectAllBox.type = "checkbox"; selectAll.append(selectAllBox, document.createTextNode(" Select all"));
  const exportButton = button("aiClipExportSelected", "Export selected", () => exportSelected()); exportButton.hidden = true;
  listHead.append(listTitle,sort,selectAll,exportButton);
  const clipList = el("div", "aiClipList"); clipList.id = "aiClipList";
  const batchNote = el("small"); batchNote.id = "aiClipBatchNote"; batchNote.setAttribute("role", "status");
  const fileList = el("div", "aiClipFiles"); fileList.id = "aiClipFiles";
  function clearExports(){
    for(const a of fileList.querySelectorAll('a[href^="blob:"]'))URL.revokeObjectURL(a.href);
    fileList.replaceChildren();
  }

  const setup=el("div","studioSetup");
  setup.append(linkPanel,settingsPanel);
  linkPanel.append(sourceLabel);
  settingsPanel.append(runRow);
  section.replaceChildren(heading, intro, setup, progressBar, stageLabel, statusLine, listHead, clipList, batchNote, fileList);
  updateSummary();

  // ---- Server status ----------------------------------------------------------
  async function refreshStatus() {
    try {
      state.tools = (await post("/api/longform/status", {})).tools;
    } catch (e) { say(e.message, "error"); return; }
    const ready = state.tools?.ready;
    installButton.hidden = !!ready;
    toolsNote.textContent = ready ? "Local AI tools are installed. Transcription and tracking run on this PC."
      : "Optional free AI tools are not installed yet (" + (state.tools?.missing || []).join(", ") + "). Install once (about 100 MB, wheels from PyPI, into the NStudio folder).";
    await refreshSources();
  }

  let knownSources = [];
  let sourcesLoaded = false;
  let expanded = null;            // history entry whose clips are shown
  let historyRender = 0;          // token: only the latest refreshSources() may touch the list

  // The clips of one source, rendered compactly inside its history row.
  function clipSummary(s) {
    if (!s.analysis) return "No clips yet";
    const a = s.analysis;
    return a.clips + " clip" + (a.clips === 1 ? "" : "s") + (a.score ? " · best " + a.score : "") + (a.model ? " · " + a.model : "");
  }

  async function refreshSources() {
    const token = ++historyRender;
    let sources = [];
    try { sources = (await fetch("/api/longform/sources", { cache: "no-store" }).then((r) => r.json())).sources || []; sourcesLoaded = true; } catch {}
    if (token !== historyRender) return;   // a newer refresh superseded this one
    knownSources = sources;
    historyList.replaceChildren();
    historyCount.textContent = sources.length ? sources.length + " video" + (sources.length === 1 ? "" : "s") : "";
    for (const s of sources) {
      const row = el("div", "aiHistoryRow"); row.setAttribute("role", "listitem"); row.dataset.source = s.id;
      const isOpen = expanded === s.id;
      row.classList.toggle("open", isOpen);
      const head = button(null, null, () => toggleHistory(s.id), "aiHistoryToggle");
      head.setAttribute("aria-expanded", String(isOpen));
      head.title = isOpen ? "Hide clips" : "Show clips";
      const caret = el("span", "aiHistoryCaret", isOpen ? "▾" : "▸");
      const text = el("span", "aiHistoryText");
      const name = el("b", null, (state.source?.id === s.id ? "• " : "") + s.title);
      const meta = el("small", null, fmt(s.duration) + (s.bytes ? " · " + (s.bytes / 1e9).toFixed(2) + " GB" : "") + " · " + clipSummary(s) + (s.warning ? " · note" : ""));
      text.append(name, meta);
      const use = button(null, "Open", () => { if(state.busy||state.batch)return; if (state.source?.id !== s.id) adoptSource(s); expanded = s.id; refreshSources(); }, "aiHistoryOpen");
      use.title = "Make this the current source";
      head.append(caret, text);
      row.append(head, use);
      if (isOpen) {
        const body = el("div", "aiHistoryClips");
        const latest = s.analysis ? await hydrateClips(s.id, s.analysis.id) : null;
        if (token !== historyRender) return;   // superseded while fetching: stop touching the DOM
        if (latest && latest.length) body.append(renderClipCards(latest, s, true));
        else body.append(el("small", "aiHistoryEmpty", s.analysis ? "Clips unavailable" : "Not analysed yet. Click Open, then Find clips."));
        row.append(body);
      }
      historyList.append(row);
    }
    // Only prune the current source when the server answered and no longer lists it.
    const current = state.source && sources.some((s) => s.id === state.source.id);
    if (state.source && sourcesLoaded && !current && knownSources.length) { state.source = null; removeButton.hidden = true; analyseButton.disabled = true; }
    historyArea.hidden = !sources.length;
    clearHistoryButton.disabled = !!state.busy;
    // After a reload, pick the most recent import back up so the panel is not empty.
    if (!state.source && sources.length && !state.busy) adoptSource(sources[0]);
  }

  async function toggleHistory(id) {
    if(state.busy||state.batch)return;
    expanded = expanded === id ? null : id;
    if (expanded) {
      const s = knownSources.find((x) => x.id === id);
      if (s && state.source?.id !== id) adoptSource(s);
    }
    await refreshSources();
  }

  // Fetch a finished analysis (clips with word timings and camera paths) for the history view.
  async function hydrateClips(sourceId, analysisId) {
    try {
      const job = await getJob(analysisId);
      if (job.state === "done" && Array.isArray(job.result?.clips)) return job.result.clips;
    } catch {}
    return null;
  }

  async function clearHistory() {
    if (state.busy || state.batch) return;
    const n = knownSources.length;
    if (!await nConfirm("Delete history? This removes every imported video (" + n + ") and all their clips from this PC. The original files you imported are not touched. This cannot be undone.")) return;
    clearHistoryButton.disabled = true;
    try {
      await post("/api/longform/delete", { all: true });
      state.source = null; state.result = null; state.clips = []; state.selected.clear(); state.files = []; expanded = null;
      renderClips(); clearExports(); sourceLabel.textContent = ""; batchNote.textContent = ""; stageLabel.textContent = "";
      removeButton.hidden = true; analyseButton.disabled = true;
      await refreshSources();
      say("History deleted.", "info");
    } catch (e) { say(e.message, "error"); clearHistoryButton.disabled = false; }
  }

  async function installTools() {
    if (state.busy) return;
    if (!await nConfirm("Install the free local AI tools now? This downloads about 100 MB of open-source packages from PyPI into the NStudio folder only. No administrator access, no account, no uploads.")) return;
    installButton.disabled = true;
    const task = taskProgress.begin("AI tools", "Installing free AI tools… this can take a few minutes.");
    try {
      const r = await fetch("/api/longform/tools/install", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ consent: true }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(body.error || "Installation failed.");
      state.tools = body;
      toolsNote.textContent = "Installed: local speech recognition and tracking are ready.";
      installButton.hidden = true;
      showStatus("AI tools installed.");
    } catch (e) {
      toolsNote.textContent = e.message;
      showStatus("AI tools were not installed.");
    } finally { task.end(); installButton.disabled = false; }
  }

  // ---- Import ----------------------------------------------------------------
  function settingsPayload() {
    const num = (id, fallback) => { const v = Number($(id).value); return Number.isFinite(v) ? v : fallback; };
    return { count: Math.round(num("aiClipCount", 10)), min_len: num("aiClipMin", 15), target_len: num("aiClipTarget", 30),
      max_len: num("aiClipMax", 60), model: modelSelect.value, language: langInput.value.trim() || null,
      focus: focusInput.value.trim(), reframe: reframeBox.checked,range_start:seconds(startField),range_end:seconds(endField) };
  }

  function setBusy(on, message) {
    state.busy = on;
    for (const b of [importButton, analyseButton]) b.disabled = on;
    linkInput.disabled = fileInput.disabled = on;
    analyseButton.disabled=on||!state.source;
    clearHistoryButton.disabled=on;
    if (on || message !== undefined) say(message || (on ? "Working…" : ""), on ? "" : "info");
  }

  async function importLink() {
    if (state.busy || state.batch) return;
    const url = linkInput.value.trim();
    const start=sectionOnly.checked?seconds(startField):0,end=sectionOnly.checked?seconds(endField):0;
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||(sectionOnly.checked&&end<=start))
      return say("Enter the start and end times before importing a section.","error");
    if (!/^https:\/\//i.test(url)) return say("Paste an https video link.", "error");
    if (!await nConfirm("Confirm that you may download and edit this video. The download runs on this PC through the free yt-dlp importer.")) return;
    const serial = ++state.serial;
    setBusy(true, "Starting download…");
    const controller = new AbortController();
    const task = taskProgress.begin("Import long video", "Connecting to the video source…", { cancel: () => { controller.abort(); cancelImport(); }, cancelLabel: "Cancel download" });
    let jobId = null;
    state.sourceJob=null;
    try {
      const body = await post("/api/longform/import", { url, permission: true, height:+downloadQuality.value,start,end });
      jobId = body.job;
      state.sourceJob = jobId;
      if(controller.signal.aborted){await cancelImport();return}
      // Poll the import job; progress is the downloader's own percentage.
      const job=await pollJob(jobId, (job) => {
        const pct = job.progress ?? 0;
        task.update(job.message || "Downloading…", Math.round(pct), 100);
      }, serial, () => controller.signal.aborted);
      if(controller.signal.aborted||!job)return;
      if (job.state !== "done") throw Error(job.message || "The import did not finish.");
      if (!job.result || !job.result.id) throw Error("The import finished but returned no video. Import it again.");
      adoptSource(job.result);
      task.update("Opening source…");
      showStatus("Long video imported: " + job.result.title);
    } catch (e) {
      if (controller.signal.aborted) say("Download cancelled.", "info");
      else say(e.message, "error");
    } finally { state.sourceJob=null;task.end(); setBusy(false); }
  }

  async function cancelImport() {
    if (!state.sourceJob) return;
    try { await post("/api/longform/cancel", { job: state.sourceJob });say("Cancellation requested.","info"); } catch(e){say(e.message,"error")}
    state.sourceJob = null;
  }

  async function importFile(file) {
    if (state.busy || state.batch || !file) return;
    setBusy(true, "Uploading to the NStudio folder…");
    const controller = new AbortController();
    const task = taskProgress.begin(file.name, "Copying into NStudio…", { cancel: () => controller.abort(), cancelLabel: "Cancel" });
    try {
      const r = await fetch("/api/longform/import/file", { method: "POST", headers: { "Content-Type": file.type || "application/octet-stream", "X-NStudio-Name": file.name.slice(0, 120) }, body: file, signal: controller.signal });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(body.error || "Import failed.");
      let info = body.job;
      if (info && info.state === "running") {
        // Not an MP4: the server converts it in the background (v33 fix) instead of
        // holding this request open, so poll the job like a link import.
        const serial = ++state.serial;
        const job=await pollJob(info.id, (job) => task.update(job.message || "Converting to MP4…"), serial, () => controller.signal.aborted);
        if (controller.signal.aborted) throw Error("Import cancelled.");
        if(!job)return;
        if (job.state !== "done" || !job.result?.id) throw Error(job.message || "The video could not be converted. Try an MP4 file.");
        info = job.result;
      }
      task.update("Reading video…");
      adoptSource(info);
      showStatus("Long video imported: " + info.title);
    } catch (e) {
      say(controller.signal.aborted ? "Import cancelled." : e.message, controller.signal.aborted ? "info" : "error");
    } finally { task.end(); setBusy(false); }
  }

  function adoptSource(info) {
    state.job=null;
    startField.value=endField.value="";sectionOnly.checked=false;
    say("Source ready. Choose settings, then Find clips.","ok");
    state.source = { id: info.id, title: info.title, duration: info.duration, bytes: info.bytes, url: info.url, dimensions: info.dimensions };
    updateSummary();
    state.result = null; state.clips = []; state.selected.clear(); state.files = [];
    clipList.replaceChildren(); clearExports(); batchNote.textContent = ""; stageLabel.textContent = "";
    sourceLabel.textContent = "Source · " + info.title + " · " + fmt(info.duration) + (info.bytes ? " · " + (info.bytes / 1e9).toFixed(2) + " GB" : "");
    // A non-fatal provider warning (e.g. no JavaScript runtime for YouTube) is shown, not hidden.
    sourceLabel.textContent += info.warning ? " · Note: " + info.warning : "";
    removeButton.hidden = false; analyseButton.disabled = false;
    renderClips();
    // Clips from this source's last analysis are restored from history, so reopening
    // a history entry never needs a re-run.
    const known = knownSources.find((s) => s.id === info.id);
    const serial=state.serial;
    if(known?.analysis)getJob(known.analysis.id).then(job=>{
      if(serial!==state.serial||state.source?.id!==info.id||!Array.isArray(job.result?.clips))return;
      state.result=job.result;renderClips();stageLabel.textContent="Restored from history · "+job.result.clips.length+" clips";
    }).catch(()=>{});
    if (!knownSources.some((s) => s.id === info.id)) refreshSources();
  }

  async function removeSource() {
    if (!state.source || state.busy || state.batch) return;
    if (state.job && state.result === null) return say("Wait for the analysis to finish or cancel it first.", "error");
    if (!await nConfirm("Remove this source video and its clips from the NStudio folder? The original file you imported is not touched.")) return;
    try {
      await post("/api/longform/delete", { source: state.source.id });
      state.source = null; state.result = null; state.job = null; state.selected.clear(); state.files = [];
      renderClips(); clearExports(); sourceLabel.textContent = ""; batchNote.textContent = "";stageLabel.textContent="";
      removeButton.hidden = true; analyseButton.disabled = true;
      say("Source removed.", "info");
      await refreshSources();
    } catch (e) { say(e.message, "error"); }
  }

  // ---- Analysis --------------------------------------------------------------
  async function startAnalysis() {
    if (state.busy || state.batch || !state.source) return;
    for(const input of grid.querySelectorAll('input[type=number]')){
      if(!input.value||!input.checkValidity()){input.focus();return say("Enter a number from "+input.min+" to "+input.max+".","error")}
    }
    const settings = settingsPayload();
    const stop=settings.range_end||state.source.duration;
    if(!Number.isFinite(settings.range_start)||!Number.isFinite(settings.range_end)||(endField.value.trim()&&!settings.range_end)||
       stop>state.source.duration+.05||stop-settings.range_start<settings.min_len)
      return say("Choose a valid section within the video, at least as long as your minimum clip.","error");
    if (!(settings.min_len <= settings.target_len && settings.target_len <= settings.max_len)) return say("Lengths must satisfy min ≤ target ≤ max.", "error");
    if (state.tools && !state.tools.ready) return say("Install the free AI tools first.", "error");
    const serial = ++state.serial;
    setBusy(true, "Starting analysis…");
    let started = false;
    try {
      const body = await post("/api/longform/analyze", { source: state.source.id, ...settings });
      state.job = body.job; started = true;
      cancelButton.disabled=false;cancelButton.hidden = false; progressBar.value=0;progressBar.hidden = false; analyseButton.disabled = true;
      const job=await pollJob(body.job, (job) => {
        progressBar.value = Math.round((job.progress || 0) * 100);
        stageLabel.textContent = job.message || "";
      }, serial);
      if(!job)return;
      if (job.state === "error") { say(job.message, "error"); stageLabel.textContent = ""; }
      else if (job.state === "done") {
        if (!job.result || !Array.isArray(job.result.clips)) throw Error("The analysis finished but returned no clips. Run Find clips again.");
        state.result = job.result;
        renderClips();
        refreshSources();
        const n = (state.clips || []).length;
        say("Found " + n + " clip" + (n === 1 ? "" : "s") + " in " + fmt(job.result.duration) + ".", "ok");
        stageLabel.textContent = "Analysed with " + job.result.model + " · detected " + job.result.language + (job.result.reframe_error ? " · " + job.result.reframe_error : "");
        // A thin or low-confidence transcript is explained rather than left as a surprise.
        if (job.result.quality_note) stageLabel.textContent += " · Note: " + job.result.quality_note;
        if(job.result.reused_transcript)stageLabel.textContent+=" · Reused transcript";
        listHead.scrollIntoView({block:"nearest"});
      }
    } catch (e) {
      say(e.message, "error"); stageLabel.textContent = "";
    } finally {
      state.job=null;cancelButton.hidden = true; progressBar.hidden = true;
      if (!started) progressBar.value = 0;
      setBusy(false);
    }
  }

  async function cancelJob() {
    if (!state.job) return;
    cancelButton.disabled = true;
    try { await post("/api/longform/cancel", { job: state.job }); stageLabel.textContent = "Cancelling…"; }
    catch (e) { say(e.message, "error"); cancelButton.disabled = false; }
  }

  async function getJob(id) {
    const r = await fetch("/api/longform/job/" + id, { cache: "no-store" });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(body.error || "The analysis status could not be read.");
    return body.job;
  }

  async function pollJob(id, onUpdate, serial, cancelled) {
    for (;;) {
      if (serial !== state.serial || (cancelled && cancelled())) return;
      const job = await getJob(id);
      if (serial !== state.serial) return;
      onUpdate?.(job);
      if (job.state === "done" || job.state === "error") return job;
      await new Promise((ok) => { state.poll = setTimeout(ok, 700); });
    }
  }

  // ---- Clip list ---------------------------------------------------------------
  function copyText(text, label) {
    navigator.clipboard?.writeText(text).then(() => showStatus(label + " copied."), () => showStatus("Select the text to copy it manually."));
  }

  // One place that decides what a clip looks like. Every field is coerced so a
  // missing or oddly-typed value from the server can never throw while rendering.
  function normaliseClip(raw, i) {
    const c = raw && typeof raw === "object" ? raw : {};
    const num = (v, d) => (Number.isFinite(+v) ? +v : d);
    const str = (v) => (v == null ? "" : typeof v === "string" ? v : String(v));
    const list = (v) => (Array.isArray(v) ? v : []);
    const start = num(c.start, 0), end = num(c.end, start);
    return {
      id: str(c.id) || "clip-" + i, index: num(c.index, i + 1), start, end,
      length: Math.max(0, num(c.length, end - start)),
      score: Math.min(100, Math.max(0, num(c.score, 0))), label: str(c.label) || "Fair",
      text: str(c.text), hook: str(c.hook), words: list(c.words), track: list(c.track),
      parts: c.parts && typeof c.parts === "object" ? c.parts : {},
      titles: list(c.titles).map(str), hashtags: list(c.hashtags).map(str).filter(Boolean), caption: str(c.caption),
    };
  }

  // One clip card. `selectable` adds the batch-export tick (main list only).
  function buildClipCard(clip, sourceId, { selectable = true, reframeOn = false } = {}) {
    const card = el("article", "aiClipCard"); card.dataset.clip = clip.id; card.dataset.source = sourceId;
    const head = el("div", "aiClipHead");
    if (selectable) {
      const tick = el("input"); tick.type = "checkbox"; tick.checked = state.selected.has(clip.id); tick.disabled = !!state.batch;
      tick.setAttribute("aria-label", "Select clip " + clip.index + " for batch export");
      tick.onchange = () => { if (tick.checked) state.selected.add(clip.id); else state.selected.delete(clip.id); syncSelection(); };
      head.append(tick);
    }
    const score = el("span", "aiClipScore " + (clip.score >= 70 ? "strong" : clip.score >= 50 ? "good" : "fair"), clip.score + " · " + clip.label);
    score.title = "Estimated strength from speech pace, loudness, attention words and your focus topic. Not a view prediction.";
    head.append(el("b", null, "Clip " + clip.index), score,
      el("span", "aiClipTime", clock(clip.start) + " – " + clock(clip.end)), el("span", "aiClipLength", clip.length.toFixed(0) + " s"));
    const body = el("div", "aiClipBody");
    const preview = el("video", "aiClipPreview"); preview.controls = true; preview.preload = "none"; preview.playsInline = true; preview.muted = false;
    preview.onplay=()=>{
      for(const v of section.querySelectorAll("video"))if(v!==preview&&!v.paused)v.pause();
      if(preview.currentTime<clip.start||preview.currentTime>=clip.end)preview.currentTime=clip.start;
    };
    preview.ontimeupdate=()=>{if(preview.currentTime>=clip.end&&!preview.paused)preview.pause()};
    preview.src = "/api/longform/media/" + encodeURIComponent(sourceId) + "#t=" + clip.start; preview.title = "Preview clip " + clip.index;
    // Excerpt on a word boundary, cut with lastIndexOf (there is no rsplit in JS).
    let excerptText = clip.text;
    if (excerptText.length > 280) { const cut = excerptText.slice(0, 280); excerptText = cut.slice(0, Math.max(0, cut.lastIndexOf(" "))) + "…"; }
    const excerpt = el("p", "aiClipExcerpt", excerptText || "(no speech recognised in this clip)");
    const details = el("details", "aiClipMore"); details.append(el("summary", null, "Why this clip · titles · hashtags · caption"));
    const parts = el("div", "aiClipParts");
    for (const [k, v] of Object.entries(clip.parts)) { const n = +v; if (!Number.isFinite(n)) continue; const bar = el("div", "aiClipPart"); const track = el("div", "aiClipBar"); const fill = el("i"); fill.style.width = clamp(n, 0, 100) + "%"; track.append(fill); bar.append(el("span", null, k + " " + Math.round(n)), track); parts.append(bar); }
    const hook = el("p", null, "Opening words: " + (clip.hook || "(none)"));
    const textBlock = el("div", "aiClipTexts");
    const addText = (label, text) => { const value = typeof text === "string" ? text : String(text ?? ""); const row = el("div", "aiClipTextRow"); const out = el("textarea"); out.rows = 2; out.value = value; out.readOnly = true; out.setAttribute("aria-label", label + " for clip " + clip.index); const c = button(null, "Copy", () => copyText(value, label)); c.className = "quietButton"; row.append(el("small", null, label), out, c); textBlock.append(row); };
    if (clip.titles.length) clip.titles.forEach((title, i) => addText(i === 0 ? "Title" : "Alt title " + i, title)); else addText("Title", "");
    addText("Hashtags", clip.hashtags.join(" "));
    addText("Caption", clip.caption);
    details.append(parts, hook, textBlock);
    const actions = el("div", "aiClipActions");
    const edit = button(null, "Edit in timeline", () => editInTimeline(clip, sourceId), "primary");
    const exportOne = button(null, "Export", () => exportClips([clip], sourceId));
    const track = clip.track.length ? el("small", null, "Follow-cam ready · " + clip.track.length + " keyframes") : el("small", null, reframeOn ? "No camera path for this clip" : "Full frame (reframe off)");
    actions.append(edit, exportOne, track);
    body.append(preview, excerpt, details, actions);
    card.append(head, body);
    return card;
  }

  // Cards for the history rows: same cards, no batch ticks, per-clip actions work on that source.
  function renderClipCards(rawClips, source, compact) {
    const wrap = el("div", "aiClipList" + (compact ? " inHistory" : ""));
    const reframeOn = !!(state.result?.settings?.reframe && state.source?.id === source.id);
    (Array.isArray(rawClips) ? rawClips : []).map(normaliseClip).forEach((clip, i) => {
      try { wrap.append(buildClipCard(clip, source.id, { selectable: false, reframeOn })); }
      catch (err) { console.warn("AI Clips: history clip " + (i + 1) + " could not be rendered", err); }
    });
    return wrap;
  }

  function renderClips() {
    clipList.replaceChildren();
    const result = state.result;
    const clips = (Array.isArray(result?.clips) ? result.clips : []).map(normaliseClip);
    clips.sort((a,b)=>sort.value==="score"?b.score-a.score:a[sort.value]-b[sort.value]);
    sort.hidden=clips.length<2;
    listTitle.textContent=clips.length?"Highlights · "+clips.length:"03   Highlights";
    state.clips = clips;
    if (!clips.length) { exportButton.hidden = true; selectAllBox.checked = false; selectAllBox.disabled = true; return; }
    state.selected = new Set([...state.selected].filter((id) => clips.some((c) => c.id === id)));
    selectAllBox.checked = state.selected.size === clips.length;
    selectAllBox.disabled = !!state.batch;
    exportButton.hidden = false;
    exportButton.disabled = !!state.batch;
    exportButton.textContent = "Export selected (" + state.selected.size + ")";
    if (!state.source) return;
    const reframeOn = !!result?.settings?.reframe;
    let shown = 0;
    clips.forEach((clip, i) => {
      try { clipList.append(buildClipCard(clip, state.source.id, { selectable: true, reframeOn })); shown++; }
      catch (err) { console.warn("AI Clips: clip " + (i + 1) + " could not be rendered", err); }
    });
    if (!shown) say("The clips could not be displayed. Run Find clips again.", "error");
  }

  function syncSelection() {
    const clips = state.clips || [];
    for (const card of clipList.children) {
      const box = card.querySelector('input[type="checkbox"]');
      if (box) box.checked = state.selected.has(card.dataset.clip);
    }
    selectAllBox.checked = clips.length > 0 && state.selected.size === clips.length;
    selectAllBox.disabled = clips.length === 0 || !!state.batch;
    exportButton.textContent = "Export selected (" + state.selected.size + ")";
    // Stay clickable with nothing ticked so the click can explain what to do.
    exportButton.disabled = clips.length === 0 || !!state.batch;
  }
  selectAllBox.onchange = () => {
    state.selected = selectAllBox.checked ? new Set((state.clips || []).map((c) => c.id)) : new Set();
    syncSelection();
  };

  // ---- Edit in timeline --------------------------------------------------------
  // The source file is fetched as a File so the existing load() path, export and
  // project save all work unchanged. Captions reuse captionEngine.transcribed(),
  // the same function the Auto-captions button uses, so word styles keep timing.
  // A clip may belong to a source that is not the current one (history row):
  // make that source current first so the handoff and export use the right file.
  function useSource(sourceId) {
    if (!sourceId || state.source?.id === sourceId) return state.source;
    const s = knownSources.find((x) => x.id === sourceId);
    if (!s)return null;
    adoptSource(s);
    return state.source;
  }

  async function editInTimeline(clip, sourceId = state.source?.id) {
    if (busy || state.busy || state.batch) return showStatus("Finish the current export or analysis first.");
    const source = useSource(sourceId);
    if (!source) return showStatus("This clip's video is no longer in history. Import it again.");
    const serial = state.serial;
    const controller = new AbortController();
    const task = taskProgress.begin("Clip " + clip.index, "Fetching the source video…", { cancel: () => controller.abort(), cancelLabel: "Cancel" });
    try {
      const r = await fetch("/api/longform/media/" + source.id, { signal: controller.signal });
      if (!r.ok) throw Error("The source video is no longer available.");
      const blob = await taskProgress.blob(r, task, "Reading source", Infinity, controller.signal);
      controller.signal.throwIfAborted(); task.cancellation(null);
      const title = (source.title || "Long video") + " · clip " + clip.index;
      task.update("Opening in the editor…");
      if (serial !== state.serial) return;
      const file = new File([blob], (source.title || "long-video").replace(/[^\w\s\-().]/g, "").trim().slice(0, 60) + ".mp4", { type: blob.type || "video/mp4" });
      file.nstudioSourceId = source.id;
      if (!(await load(0, file, title))) return;
      window.nstudioApplyAiClip?.(clip, state.result);
      tab("frame");
      showStatus("Clip " + clip.index + " is on the timeline (" + clock(clip.start) + "–" + clock(clip.end) + " of the source). Captions are ready under Text > Captions.");
    } catch (e) {
      if (!controller.signal.aborted) showStatus(e.message);
    } finally { task.end(); }
  }

  // ---- Export ------------------------------------------------------------------
  function exportClips(clips, sourceId = state.source?.id) {
    if (!clips.length) return;
    if (busy || state.busy || state.batch) return showStatus("Finish the current export or analysis first.");
    const source = useSource(sourceId);
    if (!source) return showStatus("This clip's video is no longer in history. Import it again.");
    window.nstudioExportAiClips?.(clips, state.result, source.id, source.title || "long-video");
  }

  async function exportSelected() {
    const clips = (state.clips || []).filter((c) => state.selected.has(c.id));
    if (!clips.length) return showStatus("Tick the clips to export.");
    if (!await nConfirm("Export " + clips.length + " clip" + (clips.length === 1 ? "" : "s") + " with the current export settings (Export > Export)? Each clip becomes its own MP4. Keep this tab open.")) return;
    exportClips(clips);
  }

  // The batch exporter reports back here so the panel can list the finished files.
  window.nstudioAiClipsDone = (files, note) => {
    state.batch = false; state.files = files || [];
    clearExports();
    for (const f of state.files) {
      const row = el("div", "aiClipFile");
      const url = URL.createObjectURL(f);
      const a = el("a", null, f.name + " · " + (f.size / 1e6).toFixed(1) + " MB"); a.href = url; a.download = f.name;
      const use = button(null, "Send to Publish", () => { finish(f, true); tab("publish"); });
      row.append(a, use); fileList.append(row);
    }
    batchNote.textContent = note || (state.files.length ? state.files.length + " MP4" + (state.files.length === 1 ? "" : "s") + " ready. Send one to Publish, or download." : "");
    syncSelection();
    for (const b of [importButton, analyseButton]) b.disabled = state.busy;
  };
  window.nstudioAiClipsBatchState = (on) => { state.batch = !!on; syncSelection(); };

  // Settings reset (panel Reset button / Reset all): defaults only, results untouched.
  window.nstudioResetAiClipSettings = () => {
    $("aiClipCount").value = 10; $("aiClipMin").value = 15; $("aiClipTarget").value = 30; $("aiClipMax").value = 60;
    modelSelect.value = "small"; langInput.value = ""; focusInput.value = ""; reframeBox.checked = false;
    startField.value=endField.value="";sectionOnly.checked=false;downloadQuality.value="720";sort.value="score";updateSummary();renderClips();
    if (!$("aiClips").hidden) showStatus("AI Clips settings reset.");
  };

  // ---- Wiring --------------------------------------------------------------------
  fileInput.addEventListener("change", () => { const f = fileInput.files[0]; fileInput.value = ""; if (f) importFile(f); });
  // Drop only on the drop target; the document-level guard in manual-editor.js
  // still prevents accidental navigation elsewhere.
  for (const ev of ["dragover", "dragenter"]) drop.addEventListener(ev, (e) => { if (state.busy) return; e.preventDefault(); e.stopPropagation(); drop.classList.add("dropReady"); });
  for (const ev of ["dragleave", "dragend"]) drop.addEventListener(ev, () => drop.classList.remove("dropReady"));
  drop.addEventListener("drop", (e) => {
    e.preventDefault(); e.stopPropagation(); drop.classList.remove("dropReady");
    const f = e.dataTransfer?.files?.[0]; if (f) importFile(f);
  });
  // Leaving the page with an analysis running would orphan the poll loop.
  window.addEventListener("pagehide", () => { ++state.serial; clearTimeout(state.poll); });
  analyseButton.disabled = true;
  refreshStatus();
})();
