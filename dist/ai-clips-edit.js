"use strict";
// AI Clips → editor bridge (v32). Loaded after the editor scripts so it can use
// the timeline, caption engine and exporter directly. Two entry points:
//   nstudioApplyAiClip(clip, result)  – put one clip on the timeline with captions + follow-cam
//   nstudioExportAiClips(clips, …)    – export several clips as separate MP4s
(() => {
  // Follow-cam state for the clip currently on the timeline. Keyframes are in
  // clip-relative seconds with x/y normalised to the source frame.
  let followCam = null;
  const sample = (keys, t) => {
    if (!keys.length) return null;
    if (t <= keys[0].t) return keys[0];
    const last = keys[keys.length - 1];
    if (t >= last.t) return last;
    let i = 1;
    while (keys[i].t < t) i++;
    const a = keys[i - 1], b = keys[i], f = (t - a.t) / Math.max(1e-6, b.t - a.t);
    return { t, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, zoom: a.zoom + (b.zoom - a.zoom) * f };
  };
  // Called per frame from picture() with the *source* time (preview and export alike).
  window.nstudioFollowCam = (sourceTime) => {
    if (!followCam) return null;
    const k = sample(followCam.keys, sourceTime - followCam.start);
    if (!k) return null;
    const m = media[0];
    if (!m) return null;
    const w = m.videoWidth || m.naturalWidth || m.width, h = m.videoHeight || m.naturalHeight || m.height;
    if (!(w > 0 && h > 0)) return null;
    // Same cover maths as picture(): how large the source is drawn at the
    // follow zoom, and how much of it overflows the canvas.
    const zoom = clamp(k.zoom * followCam.zoomScale, 1, 4);
    const scale = Math.max(W / w, H / h) * zoom, dw = w * scale, dh = h * scale;
    const dx = Math.max(0, dw - W), dy = Math.max(0, dh - H);
    // Where the subject's centre lands on the canvas for a given view offset:
    //   canvasX = (k.x - .5) * dw + W/2 + dx*(.5 - view.x)
    // Aim the subject at the upper third horizontally centred (faces sit high in
    // a 9:16 frame, clear of platform UI), then clamp to the available picture.
    const targetX = 0.5 * W, targetY = followCam.frameY * H;
    const vx = dx > 0 ? 0.5 - (targetX - W / 2 - (k.x - 0.5) * dw) / dx : 0.5;
    const vy = dy > 0 ? 0.5 - (targetY - H / 2 - (k.y - 0.5) * dh) / dy : 0.5;
    return { x: clamp(vx, 0, 1), y: clamp(vy, 0, 1), zoom };
  };
  function clearFollowCam() { followCam = null; }
  // Any new main clip, trim change through the normal controls, or project load ends the camera path.
  const baseLoad = load;
  load = async function (n, file, label, options) { const ok = await baseLoad(n, file, label, options); if (ok && !n && !window.nstudioAiClipLoading) clearFollowCam(); return ok; };

  // Only the part of the long video a clip needs (plus a few seconds either side) is cut on this
  // PC and loaded, never the whole recording. The clip's times are shifted to the cut file.
  window.nstudioLoadClipSource = async (clip, sourceId, name, label, task, signal) => {
    const r = await fetch("/api/longform/clip/" + sourceId + "?start=" + (+clip.start || 0) + "&end=" + (+clip.end || 0), { signal });
    if (!r.ok) { let m = "The source video is no longer available."; try { m = (await r.json()).error || m; } catch {} throw Error(m); }
    const offset = +r.headers.get("X-Clip-Offset") || 0;
    const blob = await taskProgress.blob(r, task, "Reading clip", Infinity, signal);
    signal?.throwIfAborted();
    const file = new File([blob], name, { type: blob.type || "video/mp4" });
    file.nstudioClipKey = sourceId + ":" + clip.start + "-" + clip.end;
    window.nstudioAiClipLoading = true;
    try { if (!(await load(0, file, label))) throw Error("The clip could not be opened in the editor."); }
    finally { window.nstudioAiClipLoading = false; }
    return { ...clip, start: (+clip.start || 0) - offset, end: (+clip.end || 0) - offset, sourceOffset: offset };
  };

  window.nstudioApplyAiClip = (rawClip, result) => {    if (!media[0]) return false;
    stopEditorPlayback();
    // Tolerate any clip shape: coerce numbers/strings, drop malformed words/keys.
    const clip = rawClip && typeof rawClip === "object" ? rawClip : {};
    const num = (v, d) => (Number.isFinite(+v) ? +v : d);
    const start = num(clip.start, 0), end = num(clip.end, start);
    const words = (Array.isArray(clip.words) ? clip.words : []).filter((w) => w && Number.isFinite(+w.s) && Number.isFinite(+w.e) && +w.e > +w.s).map((w) => [+w.s, +w.e, String(w.t ?? "")]);
    // A short clip is a single-video edit by default; keep gameplay only if the user already has one.
    if (split && !media[1]) mode(false);
    if (!split && blurEnabled) setBlur(false);
    // Trim to the clip's source range.
    $("begin").value = Number(start.toFixed(3));
    $("end").value = Number(end.toFixed(3));
    if (!validTrim()) { $("begin").value = 0; $("end").value = ""; $("begin").onchange(); showStatus("This clip is outside the source. Check the source file."); return false; }
    // Captions: reuse the engine's own grouping so word-level styles keep timing.
    captionEngine.restore();
    if (words.length) {
      const rows = captionEngine.transcribed(words, end - start);
      $("cues").value = rows;
      $("visible").checked = true;
    } else { $("cues").value = ""; }
    $("cues").dispatchEvent(new Event("input", { bubbles: true }));
    // Follow-cam: per-frame from the tracker's keyframes, only when it found something.
    const keys = Array.isArray(clip.track) ? clip.track.filter((k) => k && Number.isFinite(+k.t) && Number.isFinite(+k.x) && Number.isFinite(+k.y) && Number.isFinite(+k.zoom)).map((k) => ({ t: +k.t, x: +k.x, y: +k.y, zoom: +k.zoom })) : [];
    if (keys.length) {
      // zoomScale maps the tracker's head-relative zoom onto the editor's cover zoom:
      // 0.7 keeps a face comfortably inside a 9:16 crop without over-tightening.
      // frameY: where the face should sit in the portrait frame (0.38 = upper third).
      followCam = { start, keys, zoomScale: 0.7, frameY: 0.38 };
      // Keep the static view neutral so the hook owns the framing.
      views[0] = [0.5, 0.5, 1];
    } else {
      clearFollowCam();
      views[0] = [0.5, 0.5, 1];
    }
    focusLayer(0);
    media[0].currentTime = start;
    $("seek").value = 0;
    $("seek").oninput();
    window.nstudioAiClipActive = { clip, follow: !!followCam };
    clearFinished();
    sync();
    draw();
    return true;
  };

  // ---- Batch export -----------------------------------------------------------
  // Snapshot every piece of editor state the export depends on, then for each
  // clip: apply it, export, collect the File; restore the snapshot at the end.
  function snapshot() {
    return {
      file: media[0]?.file, label: $("file0").textContent, begin: $("begin").value, end: $("end").value,
      cues: $("cues").value, stamps: captionEngine.save(), views: views.map((v) => v.slice()),
      segmentEdits: typeof snapshotSegmentEdits === "function" ? snapshotSegmentEdits() : [],
      cutPoints: cutPoints.slice(), removedRanges: removedRanges.slice(), clipOrder: clipOrder.slice(),
      split, follow: followCam, seek: $("seek").value, time: media[0]?.currentTime ?? 0,
      headline: $("text").value, neon: $("neon").checked,
    };
  }
  function restore(s, reloadOriginal = false) {
    followCam = s.follow;
    cutPoints = s.cutPoints.slice(); removedRanges = s.removedRanges.slice(); clipOrder = s.clipOrder.slice(); normalizeRemoved();
    if (typeof restoreSegmentEdits === "function") restoreSegmentEdits(s.segmentEdits);
    if (s.split !== split) mode(s.split);
    // If the batch replaced a different main clip, put the user's clip back first.
    if (reloadOriginal && s.file && media[0]?.file !== s.file) {
      window.nstudioAiClipLoading = true;
      load(0, s.file, s.label).then((ok) => { window.nstudioAiClipLoading = false; if (ok) finishRestore(s); });
      return;
    }
    // Otherwise the batch's source stays loaded (handy for Edit in timeline);
    // the trim, captions, views and overlays are what get restored.
    finishRestore(s);
  }
  function finishRestore(s) {
    $("begin").value = s.begin; $("end").value = s.end;
    $("cues").value = s.cues; captionEngine.restore(s.stamps);
    s.views.forEach((v, i) => { views[i] = v.slice(); });
    $("text").value = s.headline; $("neon").checked = s.neon;
    clearFinished();
    if (media[0]) { media[0].currentTime = s.time; $("seek").value = s.seek; $("seek").oninput(); }
    sync();
    draw();
  }
  // The exporter calls finish() on success; intercept that to collect files
  // instead of jumping to Publish after every clip.
  async function exportOne(clip, result) {
    window.nstudioAiClipLoading = true;
    try { window.nstudioApplyAiClip(clip, result); } finally { window.nstudioAiClipLoading = false; }
    const duration = editedDuration();
    if (!(duration > 0.1)) throw Error("Clip " + clip.index + " has an invalid trim.");
    const previousFinish = window.finish;
    let produced = null, failure = null;
    window.finish = (file) => { produced = file; };
    const baseStatus = showStatus;
    let lastStatus = "";
    showStatus = (t) => { lastStatus = t; baseStatus(t); };
    try {
      await exportVideo(duration);
    } finally { window.finish = previousFinish; showStatus = baseStatus; }
    if (!produced) throw Error(lastStatus || "Clip " + clip.index + " could not be exported.");
    return produced;
  }

  window.nstudioExportAiClips = async (clips, result, sourceId, sourceName) => {
    if (busy) return;
    // The 1.5 GB browser export limit applies per clip; check before rendering anything.
    const { width, height } = exportDimensions(), fps = +$("fps").value || sourceRate, bitrate = +$("rate").value * 1e6;
    const span = (c) => Math.max(0, (+c.end || 0) - (+c.start || 0));
    const tooLong = clips.filter((c) => (span(c) * (bitrate + 160000)) / 8 > 1.5e9);
    if (tooLong.length) return showStatus("Clip " + (tooLong[0].index || '?') + " would exceed the 1.5 GB browser export limit. Lower the bitrate or resolution first.");
    const safe = (sourceName || "clip").replace(/[^\w\s-]/g, "").trim().slice(0, 40) || "clip";
    // Each clip is cut from the source on this PC and loaded on its own (exportVideo() renders the main clip).
    const before = snapshot();
    const files = [];
    window.nstudioAiClipsBatchState?.(true);
    try {
      for (const clip of clips) {
        if (stopJob) break;
        const task = taskProgress.begin("AI Clips", "Cutting clip " + clip.index + " from the source…");
        let local;
        try { local = await window.nstudioLoadClipSource(clip, sourceId, safe + ".mp4", (sourceName || "Long video") + " · clip " + clip.index, task); }
        finally { task.end(); }
        const file = await exportOne(local, result);
        const named = new File([file], safe + "-clip" + String(clip.index).padStart(2, "0") + ".mp4", { type: file.type });
        files.push(named);
        window.nstudioAiClipsDone?.(files, "Exported " + files.length + " of " + clips.length + "…");
      }
      window.nstudioAiClipsDone?.(files, files.length ? files.length + " MP4" + (files.length === 1 ? "" : "s") + " ready. Send one to Publish, or download." : "No clips were exported.");
      showStatus(files.length ? files.length + " clip" + (files.length === 1 ? "" : "s") + " exported." : "Export stopped.");
    } catch (e) {
      showStatus(e.message || "Export failed.");
      window.nstudioAiClipsDone?.(files, e.message || "Export stopped.");
    } finally {
      restore(before, !!before.file);
      window.nstudioAiClipsBatchState?.(false);
    }
  };
})();
