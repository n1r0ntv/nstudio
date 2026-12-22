"use strict";
// v1.0: "Add video after" joins more videos onto the end of the main video, one after another.
// NStudio's engine on this PC scales every part to the main video's size and joins them into one
// MP4, which then replaces the main video. Cuts, captions, effects and audio already made on the
// main video stay where they are, because the original part still starts at 0.
(() => {
  const btn = document.createElement("button");
  btn.type = "button"; btn.id = "quickJoin"; btn.title = "Add more videos after the main video, one after another";
  btn.textContent = "+ Add video";
  const row = document.querySelector("#quickStart .quickActions");
  row?.insertBefore(btn, row.firstChild);
  const pick = document.createElement("input");
  pick.type = "file"; pick.accept = "video/*,.mp4,.mov,.m4v,.webm,.mkv"; pick.multiple = true; pick.hidden = true; pick.id = "joinPick";
  document.body.append(pick);

  const mb = n => (n / 1048576).toFixed(1) + " MB";
  function upload(file, task, label, signal) {
    return new Promise((ok, bad) => {
      const x = new XMLHttpRequest();
      x.open("POST", "/api/join/part");
      x.setRequestHeader("X-NStudio-Name", (file.name || "video.mp4").replace(/[^\w .-]/g, "_").slice(0, 120));
      x.upload.onprogress = e => task.update(label + " · " + mb(e.loaded) + " / " + mb(file.size), e.loaded, file.size);
      x.onload = () => { let r = {}; try { r = JSON.parse(x.responseText); } catch {} x.status === 200 && r.part ? ok(r.part) : bad(Error(r.error || "NStudio's engine is not running. Close NStudio and open it again.")); };
      x.onerror = () => bad(Error("NStudio's engine is not running. Close NStudio and open it again."));
      x.onabort = () => bad(new DOMException("Cancelled", "AbortError"));
      signal.addEventListener("abort", () => x.abort(), { once: true });
      x.send(file);
    });
  }
  const post = async (url, body) => {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false) throw Error(j.error || "NStudio's engine is not running. Close NStudio and open it again.");
    return j;
  };

  async function join(files) {
    const main = media[0]?.file;
    if (!main || !media[0].videoWidth) return showStatus("Add a main video first. Joining works with videos, not photos.");
    const parts = [main, ...files];
    const ctl = new AbortController(); let jobId = null;
    const task = taskProgress.begin("Joining videos", "Preparing…");
    task.cancellation(() => { ctl.abort(); if (jobId) post("/api/join/cancel", { job: jobId }).catch(() => {}); });
    // Everything made on the main video so far, to put back after the joined video loads.
    const keep = {
      cuts: cutSnapshot(), begin: $("begin").value, end: $("end").value, view: views[0].slice(),
      fx: typeof videoFx !== "undefined" ? structuredClone(videoFx) : null,
      mute: $("mute0").checked, vol: $("vol0").value, normalMuted, splitMuted, history: cutHistory.slice(),
    };
    const oldDuration = media[0].duration;
    busy = true;
    try {
      const ids = [];
      for (let i = 0; i < parts.length; i++)
        ids.push(await upload(parts[i], task, "Sending video " + (i + 1) + " of " + parts.length, ctl.signal));
      jobId = (await post("/api/join/start", { parts: ids })).job;
      let job;
      while (true) {
        ctl.signal.throwIfAborted();
        await new Promise(r => setTimeout(r, 600));
        const r = await fetch("/api/join/job/" + jobId, { signal: ctl.signal });
        job = (await r.json()).job;
        if (!job) throw Error("The join stopped. Try again.");
        if (job.state !== "running") break;
        task.update((job.message || "Joining videos…") + " " + (job.progress || 0) + "%", job.progress || 0, 100);
      }
      if (job.state !== "done") throw Error(job.message || "These videos could not be joined.");
      const r = await fetch("/api/join/media/" + jobId, { signal: ctl.signal });
      if (!r.ok) throw Error("The joined video could not be read. Try again.");
      const blob = await taskProgress.blob(r, task, "Opening joined video", Infinity, ctl.signal);
      const base = (main.name || "video").replace(/\.[^.]+$/, "").replace(/ \+ \d+ more$/, "");
      const file = new File([blob], base + " + " + (parts.length - 1 + (main.nstudioJoined || 0)) + " more.mp4", { type: "video/mp4" });
      file.nstudioJoined = parts.length - 1 + (main.nstudioJoined || 0);
      busy = false;
      if (!(await load(0, file, file.name))) throw Error("The joined video could not be opened.");
      // Put the edit back: the original main video still starts at 0, so every time stays valid.
      cutRestore(keep.cuts);
      cutHistory = keep.history; cutRedo = [];
      $("begin").value = keep.begin;
      // An untouched end now runs to the end of the joined video; a trimmed end stays.
      $("end").value = !keep.end || Math.abs(+keep.end - oldDuration) < 0.05 ? "" : keep.end;
      views[0] = keep.view;
      if (keep.fx) videoFx = keep.fx;
      normalMuted = keep.normalMuted; splitMuted = keep.splitMuted;
      $("mute0").checked = keep.mute; $("vol0").value = keep.vol;
      // Each added video starts as its own clip on the timeline, so it can be moved, trimmed or deleted.
      let at = oldDuration;
      for (const d of (job.parts || []).slice(1, -1).concat([0])) {
        const t = Math.round(at * 1000) / 1000, p = sourceSegments().find(([a, b]) => t > a + 0.05 && t < b - 0.05);
        if (p) { if (typeof splitSegmentEdit === "function") splitSegmentEdit(p, t); cutPoints.push(t); }
        at += d;
      }
      $("begin").onchange?.();
      if (typeof syncFxUI === "function") syncFxUI();
      if (typeof estimate === "function") estimate();
      mix(); changeCuts(); draw();
      showStatus("Joined " + parts.length + " videos · " + media[0].duration.toFixed(1) + " s. Your edits are kept.");
    } catch (e) {
      if (e?.name !== "AbortError") window.nAlert ? nAlert("Could not join the videos. " + (e.message || e)) : showStatus(e.message);
      else showStatus("Join cancelled.");
    } finally { busy = false; task.end(); draw(); }
  }

  btn.onclick = () => {
    if (busy) return;
    if (!media[0]) { $("f0").click(); return; }
    pick.value = ""; pick.click();
  };
  pick.onchange = () => { const files = [...pick.files].filter(f => f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name)); if (files.length) join(files); else if (pick.files.length) showStatus("Choose video files to add."); };
  const sync = () => { btn.disabled = busy; btn.title = media[0] ? "Add more videos after the main video, one after another" : "Add a main video first"; };
  const baseDraw = draw; draw = function () { baseDraw(); sync(); };
  window.nstudioJoinVideos = join;
})();
