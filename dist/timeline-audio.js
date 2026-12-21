"use strict";
// Source-time edit decisions. Deleted intervals are ripple-removed from preview/export.
let cutPoints = [],
  removedRanges = [],
  cutHistory = [],
  cutRedo = [],
  selectedPiece = -1,
  selectedSecondary = false,
  timelineMain = null,
  extraAudioTracks = [],
  selectedAudio = -1,
  autoZooms = [];
// Ordered source anchors allow further cuts inside moved clips without renumbering them.
let clipOrder = [],
  playingPiece = null;
function pieces() {
  if (!validTrim()) return [];
  const a = start(),
    b = end(),
    edges = new Set([
      a,
      b,
      ...cutPoints,
      ...removedRanges.flat(),
      ...clipOrder,
    ]);
  // Merge boundaries that differ only by rounding so no zero-length span forms.
  const points = [...edges]
    .filter((x) => x >= a && x <= b)
    .sort((x, y) => x - y)
    .filter((x, i, all) => !i || x - all[i - 1] > 1e-6);
  const spans = points.slice(0, -1).map((x, i) => [x, points[i + 1]]);
  if (!clipOrder.length) return spans;
  const rank = (x) => {
    let left = -Infinity,
      idx = -1;
    clipOrder.forEach((n, i) => {
      if (n <= x && n > left) {
        idx = i;
        left = n;
      }
    });
    return idx;
  };
  return spans.sort(([x], [y]) => rank(x) - rank(y));
}
// Deleted source intervals are kept merged so adjacent deletions form one
// range. Fragmented ranges would otherwise split the piece list at every edge.
function normalizeRemoved() {
  const out = [];
  for (const [a, b] of removedRanges
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b - a > 1e-6)
    .sort((x, y) => x[0] - y[0])) {
    const last = out.at(-1);
    if (last && a <= last[1] + 0.001) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  removedRanges = out;
  return out;
}
function removed(p) {
  return removedRanges.some(
    ([a, b]) => p[0] >= a - 0.0001 && p[1] <= b + 0.0001,
  );
}
// Visible clip number: position among retained clips (deleted spans are not counted).
function clipNumber(i) {
  const p = pieces();
  let n = 0;
  for (let k = 0; k <= i && k < p.length; k++) if (!removed(p[k])) n++;
  return n || i + 1;
}
function sourceSegments() {
  return pieces().filter((p) => !removed(p));
}
function hasCuts() {
  return removedRanges.length > 0 || clipOrder.length > 0;
}
function editedDuration() {
  return sourceSegments().reduce((s, [a, b]) => s + (b - a), 0);
}
function sourceAt(t) {
  const p = sourceSegments();
  for (const [a, b] of p) {
    if (t < b - a - 1e-8) return a + Math.max(0, t);
    t -= b - a;
  }
  if (!p.length) return start();
  // A reordered last frame can share a boundary with a different clip's start.
  const last = p.at(-1)[1];
  return last < end() ? last - 0.0001 : last;
}
function editTime(t) {
  const spans = sourceSegments();
  let cursor = 0,
    nearest = Infinity,
    result = 0;
  for (const [a, b] of spans) {
    if (t >= a && t < b) return cursor + (t - a);
    const edge = clamp(t, a, b),
      dist = Math.abs(edge - t);
    if (dist < nearest) {
      nearest = dist;
      result = cursor + edge - a;
    }
    cursor += b - a;
  }
  return result;
}
function atEditedEnd(t) {
  const p = sourceSegments();
  return !p.length || editTime(t) >= editedDuration() - 0.0002;
}
function skipDeleted(m) {
  if (!playingPiece && m.paused && !m.ended) return false;
  const spans = sourceSegments(),
    t = m.currentTime;
  const actual = spans.find(([a, b]) => t >= a && t < b);
  const prior = playingPiece;
  playingPiece = null;
  if (prior && t >= prior[1]) {
    const i = spans.findIndex(([a, b]) => a === prior[0] && b === prior[1]);
    if (i >= 0) {
      const next = spans[i + 1];
      if (!next) {
        m.pause();
        m.currentTime = sourceAt(editedDuration());
        return false;
      }
      if (!actual || actual[0] !== next[0]) {
        const resume = m.ended;
        m.currentTime =
          next[0] + Math.min(t - prior[1], (next[1] - next[0]) / 2);
        playingPiece = next;
        if (resume) {
          m.play()
            .then(() => {
              if (media[0] === m && !m.paused) tick();
            })
            .catch(() => {
              $("play").textContent = "Play";
              syncExtraAudio(true);
            });
          return true;
        }
        return false;
      }
    }
  }
  if (actual) playingPiece = actual;
  else if (spans.length && !m.ended && !atEditedEnd(t))
    m.currentTime = sourceAt(editTime(t));
  return false;
}
$("seek").step = "any";
const oldSeekInput = $("seek").oninput;
$("seek").oninput = () => {
  playingPiece = null;
  if(busy||!previewClock())return;
  if(!media[0]){media[1].currentTime=clamp(+$('seek').value,0,previewDuration());syncExtraAudio(true);draw();return;}
  const value=clamp(+$("seek").value,0,editedDuration());
  media[0].currentTime=sourceAt(value);
  syncExtraAudio(true);sync();draw();
};
$("play").addEventListener(
  "click",
  () => {
    playingPiece = null;
  },
  true,
);
const cutSnapshot = () => ({
  composition: window.composition?.save(),
  accents: structuredClone(window.autoAccents || []),
  cues: $("cues").value, cueVisible:$("visible").checked, cueStamps: structuredClone(captionEngine.save()),
  sourceFx: typeof videoFx!=="undefined"?structuredClone(videoFx):null,
  segmentEdits: typeof snapshotSegmentEdits === "function" ? snapshotSegmentEdits() : [],
  points: cutPoints.slice(),
  removed: removedRanges.slice(),
  order: clipOrder.slice(),
  audio: extraAudioTracks.map(({ player, url, pendingPlay, ...rest }) => rest),
});
function cutCommit() {
  cutHistory.push(cutSnapshot());
  if (cutHistory.length > 50) cutHistory.shift();
  cutRedo = [];
}
function cutRestore(state) {
  window.composition?.restore(state.composition);
  window.autoAccents = state.accents;
  if(typeof state.cues==="string"){$("cues").value=state.cues;captionEngine.restore(state.cueStamps||[]);}
  if(typeof state.cueVisible==="boolean")$("visible").checked=state.cueVisible;
  if(state.sourceFx)videoFx=structuredClone(state.sourceFx);
  if (typeof restoreSegmentEdits === "function") restoreSegmentEdits(state.segmentEdits);
  cutPoints = state.points;
  removedRanges = state.removed.slice();
  normalizeRemoved();
  clipOrder = state.order;
  if (typeof normalizeSegmentEdits === "function") normalizeSegmentEdits();
  for (const a of extraAudioTracks) releaseExtra(a);
  extraAudioTracks = state.audio.map((a) => {
    const url = URL.createObjectURL(a.file);
    return { ...a, url, player: new Audio(url), pendingPlay:false };
  });
  selectedAudio = selectedPiece = -1;
  selectedSecondary = false;
  changeCuts();
  syncFxUI();
}
function clearTimelineMedia() {
  window.composition?.restore();
  if (typeof restoreSegmentEdits === "function") restoreSegmentEdits([]);
  window.autoAccents = [];
  clipOrder = [];
  playingPiece = null;
  lastTrackKey = "";
  for (const a of extraAudioTracks) releaseExtra(a);
  extraAudioTracks = [];
  selectedAudio = -1;
  selectedSecondary = false;
  cutPoints = [];
  removedRanges = [];
  cutHistory = [];
  cutRedo = [];
  selectedPiece = -1;
  autoZooms = [];
  timelineMain = media[0];
}
// Keep generated sound hits attached to their source frames through ripple cuts.
// An explicit move detaches the hit, keeping it at the chosen timeline position.
function alignHits() {
  const linked = extraAudioTracks.filter((a) => Number.isFinite(a.anchor));
  if (!linked.length || !validTrim()) return;
  const spans = sourceSegments(),
    d = editedDuration();
  for (const a of linked) {
    a.at = spans.some(([lo, hi]) => a.anchor >= lo && a.anchor < hi)
      ? editTime(a.anchor)
      : d;
  }
}
function changeCuts() {
  alignHits();
  playingPiece = null;
  clearFinished();
  const m = media[0];
  if (m && validTrim()) {
    m.currentTime = sourceAt(editTime(m.currentTime));
    $("seek").value = editTime(m.currentTime);
    sync();
    syncExtraAudio(true);
  }
  draw();
}
$("splitAt").onclick = () => {
  if (busy || !validTrim()) return;
  const t = Math.round(media[0].currentTime * 1000) / 1000,
    p = sourceSegments().find(([a, b]) => t > a + 0.05 && t < b - 0.05);
  if (!p) return showStatus("Move the playhead inside a retained segment.");
  cutCommit();
  selectedAudio = -1;
  selectedSecondary = false;
  if (typeof splitSegmentEdit === "function") splitSegmentEdit(p, t);
  cutPoints.push(t);
  selectedPiece = pieces().findIndex((x) => Math.abs(x[0] - t) < 0.001);
  changeCuts();
};
$("deleteSegment").onclick = () => {
  if (busy) return;
  if (selectedSecondary) {
    selectedSecondary = false;
    $("remove").click();
    draw();
    return;
  }
  if (selectedAudio >= 0 && selectedPiece < 0) {
    $("audioRemove").click();
    return;
  }
  const p = pieces()[selectedPiece];
  if (!p || removed(p))
    return showStatus("Select a main timeline segment first.");
  if (editedDuration() - (p[1] - p[0]) < 0.1)
    return showStatus("Keep at least 0.1 seconds of video.");
  cutCommit();
  removedRanges.push(p);
  normalizeRemoved();
  selectedPiece = -1;
  changeCuts();
};
const oldUndo = $("trimUndo").onclick,
  oldRedo = $("trimRedo").onclick,
  oldReset = $("trimReset").onclick;
$("trimUndo").onclick = () => {
  if (cutHistory.length) {
    cutRedo.push(cutSnapshot());
    cutRestore(cutHistory.pop());
  } else oldUndo?.();
};
$("trimRedo").onclick = () => {
  if (cutRedo.length) {
    cutHistory.push(cutSnapshot());
    cutRestore(cutRedo.pop());
  } else oldRedo?.();
};
$("trimReset").onclick = () => {
  if (cutPoints.length || removedRanges.length || clipOrder.length) {
    cutCommit();
    clipOrder = [];
    cutPoints = [];
    removedRanges = [];
    if (typeof normalizeSegmentEdits === "function") normalizeSegmentEdits();
    if (typeof restoreSegmentEdits === "function") { const detached=segmentEdits.filter(s=>s.detached); if(detached.length){cutPoints=[...new Set(detached.flatMap(s=>[s.a,s.b]).filter(t=>t>start()&&t<end()))];restoreSegmentEdits(detached);}else restoreSegmentEdits([]); }
    selectedPiece = -1;
    changeCuts();
  } else oldReset?.();
};
// Added audio uses project-time positions and identical offsets in preview and exported mix.
function releaseExtra(a) {
  a.player?.pause();
  if (a.url) URL.revokeObjectURL(a.url);
}
async function addAudio(
  file,
  name,
  at = 0,
  volume = 0.65,
  credit = null,
  opts = {},
) {
  if (!media[0]) throw Error("Choose a main video first.");
  const task = taskProgress.begin(name || file.name || "Audio", "Decoding audio…");
  try {
  const original = media[0];
  const ac = new OfflineAudioContext(2, 1, 48000);
  const buffer = await ac.decodeAudioData(await file.arrayBuffer());
  if (!buffer.duration) throw Error("Empty audio.");
  if (original !== media[0]) throw Error("The project changed during import.");
  if (!opts.skipHistory) cutCommit();
  const url = URL.createObjectURL(file),
    player = new Audio(url);
  player.preload = "auto";
  // A track placed at the playhead belongs to the picture under it. Keep its
  // source time so ripple cuts and reorders carry it along. Tracks placed at
  // an absolute position (music from the start, restored projects) stay put.
  const anchored =
    opts.anchor !== undefined
      ? opts.anchor
      : opts.atPlayhead && validTrim()
        ? sourceAt(Math.max(0, at))
        : undefined;
  extraAudioTracks.push({
    file,
    name,
    credit,
    generated: !!opts.generated,
    detached: !!opts.detached,
    anchor: anchored,
    fadeIn: +opts.fadeIn || 0,
    fadeOut: +opts.fadeOut || 0,
    at: Math.max(0, at),
    volume,
    buffer,
    url,
    player,
    duration: buffer.duration,
    offset: Math.max(
      0,
      Math.min(buffer.duration - 0.01, Number(opts.offset) || 0),
    ),
    length:
      opts.loop && opts.length == null
        ? null
        : Math.max(0.01, Number(opts.length) || buffer.duration),
    loop: !!opts.loop,
  });
  selectedSecondary = false;
  selectedAudio = extraAudioTracks.length - 1;
  selectedPiece = -1;
  $("extraVolume").value = volume * 100;
  clearFinished();
  draw();
  } finally { task.end(); }
}
function audioLength(a, d = previewDuration()) {
  return Math.max(
    0,
    Math.min(
      a.length ?? d - a.at,
      a.loop ? Infinity : a.duration - a.offset,
      d - a.at,
    ),
  );
}
function syncExtraAudio(force = false) {
  const m = previewClock();
  for (const a of extraAudioTracks) {
    if (!a.player) continue;
    const t = previewPosition() - a.at;
    if (!m || m.paused || t < 0 || t >= audioLength(a)) {
      a.player.pause();
      continue;
    }
    const pos = a.loop ? (a.offset + t) % a.duration : a.offset + t;
    if(a.player.loop!==a.loop)a.player.loop = a.loop;
    const [fi, fo] = fadeTimes(a, audioLength(a));
    const volume = clamp(
      a.volume *
        Math.min(1, fi ? t / fi : 1, fo ? (audioLength(a) - t) / fo : 1),
      0,
      1,
    );
    const target=volume*(typeof monitorGain === "function" ? monitorGain():1);
    if(Math.abs(a.player.volume-target)>0.001)a.player.volume=target;
    if (!a.player.seeking && Math.abs(a.player.currentTime-pos)>(force?.035:.20)) a.player.currentTime=pos;
    if(a.player.paused && !a.pendingPlay){a.pendingPlay=true;Promise.resolve(a.player.play()).catch(()=>{}).finally(()=>{a.pendingPlay=false; if(m!==previewClock()||m.paused||!extraAudioTracks.includes(a))a.player.pause();});}
  }
}
async function addExtraSoundtrack(ac, duration) {
  for (const a of extraAudioTracks) {
    if (a.at >= duration) continue;
    const buf =
      a.buffer || (await ac.decodeAudioData(await a.file.arrayBuffer()));
    const n = ac.createBufferSource(),
      g = ac.createGain();
    n.buffer = buf;
    n.loop = a.loop;
    g.gain.value = a.volume;
    n.connect(g).connect(ac.destination);
    const len = audioLength(a, duration);
    if (len > 0) {
      const [fi, fo] = fadeTimes(a, len);
      if (fi) {
        g.gain.setValueAtTime(0, a.at);
        g.gain.linearRampToValueAtTime(a.volume, a.at + fi);
      }
      if (fo) {
        g.gain.setValueAtTime(a.volume, a.at + len - fo);
        g.gain.linearRampToValueAtTime(0, a.at + len);
      }
      n.start(a.at, a.offset, len);
    }
  }
}
$("audioImport").onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    await addAudio(f, f.name, 0);
    showStatus(
      "Audio added at start. Drag it on the timeline to move or trim.",
    );
  } catch (e) {
    showStatus(e.message);
  }
  e.target.value = "";
};
$("audioAt").onclick = () => {
  const a = extraAudioTracks[selectedAudio];
  if (a) {
    cutCommit();
    // Moving an audio clip to the playhead binds it to the picture there.
    const t = media[0]?.currentTime || 0;
    a.anchor = spanAtTime(t) ? t : null;
    a.at = editTime(t);
    clearFinished();
    draw();
  } else $("audioImport").click();
};
$("audioRemove").onclick = () => {
  if (selectedAudio < 0) return;
  cutCommit();
  releaseExtra(extraAudioTracks[selectedAudio]);
  extraAudioTracks.splice(selectedAudio, 1);
  selectedAudio = -1;
  clearFinished();
  syncExtraAudio(true);
  draw();
};
$("extraVolume").oninput = () => {
  const a = extraAudioTracks[selectedAudio];
  if (a) {
    a.volume = +$("extraVolume").value / 100;
    clearFinished();
    syncExtraAudio();
  }
};
function saveTimelineMedia() {
  return {
    cutPoints,
    removedRanges,
    clipOrder,
    autoZooms,
    tracks: extraAudioTracks.map(
      ({
        file,
        name,
        at,
        volume,
        credit,
        offset,
        length,
        loop,
        fadeIn,
        fadeOut,
        generated,
        detached,
        anchor,
      }) => ({
        file,
        name,
        at,
        volume,
        credit,
        offset,
        length,
        loop,
        fadeIn,
        fadeOut,
        generated,
        detached,
        anchor,
      }),
    ),
  };
}
async function restoreTimelineMedia(v) {
  clearTimelineMedia();
  if (!v) return;
  clipOrder = Array.isArray(v.clipOrder) ? v.clipOrder : [];
  cutPoints = Array.isArray(v.cutPoints) ? v.cutPoints : [];
  removedRanges = Array.isArray(v.removedRanges) ? v.removedRanges : [];
  normalizeRemoved();
  autoZooms = Array.isArray(v.autoZooms) ? v.autoZooms : [];
  for (const a of v.tracks || []) {
    try {
      await addAudio(a.file, a.name, a.at, a.volume, a.credit, {
        ...a,
        skipHistory: true,
      });
    } catch {
      showStatus("An audio track could not be restored.");
    }
  }
  draw();
}
let lastTrackKey = "";
const prevTimeline = updateTimeline;
updateTimeline = function () {
  alignHits();
  prevTimeline();
  if (timelineMain !== media[0]) clearTimelineMedia();
  const p = pieces(),
    total = media[0]?.duration || 0,
    d = previewDuration();
  $("seek").max = d || 0;
  $("seek").value = clamp(previewPosition(),0,d);
  $("clock").textContent = formatTime(+$("seek").value);
  $("mainTrack").style.left = "0";
  $("mainTrack").style.width = p.length && d ? "100%" : "0%";
  $("timelineDuration").textContent =
    formatTime(previewPosition()) + " / " + formatTime(d);
  updateFades();
  const key = JSON.stringify([
    p,
    removedRanges,
    extraAudioTracks.map((a) => [
      a.name,
      a.at,
      a.duration,
      a.offset,
      a.length,
      a.loop,
    ]),
    total,d,
  ]);
  if (key !== lastTrackKey) {
    lastTrackKey = key;
    const main = $("mainTrack");
    main.style.cssText =
      "left:0;width:" +
      (p.length && d ? "100%" : "0%") +
      ";background:none;display:flex;gap:2px";
    main.replaceChildren();
    p.forEach((q, i) => {
      if (removed(q)) return;
      const el = document.createElement("button");
      el.type = "button";
      el.className =
        "segment" +
        (removed(q) ? " removed" : "") +
        (i === selectedPiece ? " selected" : "");
      el.textContent = removed(q) ? "Deleted" : `Clip ${clipNumber(i)}`;
      el.style.cssText =
        "position:absolute;top:0;bottom:0;cursor:grab;left:" +
        (100 * editTime(q[0])) / d +
        "%;width:" +
        (100 * (q[1] - q[0])) / d +
        "%";
      el.title =
        "Drag to reorder • Drag edges to trim • " +
        q.map(formatTime).join(" – ");
      el.onpointerdown = (e) => e.stopPropagation();
      el.onclick = (e) => {
        e.stopPropagation();
        if (typeof seekTimelineClick === "function") seekTimelineClick(e);
        focusTimeline("main", i);
      };
      el.dataset.piece = i;
      main.append(el);
    });
    const ar = $("audioTrack");
    ar.replaceChildren();
    const lanes = [];
    extraAudioTracks.forEach((a, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "audioSegment" + (a.detached ? " detachedAudio" : "") + (i === selectedAudio ? " selected" : "");
      b.textContent = a.name;
      b.style.left = (100 * a.at) / Math.max(d, 0.001) + "%";
      b.style.width = (100 * audioLength(a, d)) / Math.max(d, 0.001) + "%";
      b.onpointerdown = (e) => e.stopPropagation();
      b.onclick = (e) => {
        e.stopPropagation();
        if (typeof seekTimelineClick === "function") seekTimelineClick(e);
        focusTimeline("audio", i);
      };
      b.dataset.audio = i;
      const finish = a.at + audioLength(a, d);
      let lane = lanes.findIndex((list) =>
        list.every(([x, y]) => a.at >= y || finish <= x),
      );
      if (lane < 0) {
        lane = lanes.length;
        lanes.push([]);
      }
      lanes[lane].push([a.at, finish]);
      b.style.top = lane * 40 + "px";
      b.style.height = "39px";
      b.hidden = finish <= a.at;
      b.title = a.name + " • " + formatTime(a.at) + " – " + formatTime(finish);
      ar.append(b);
      drawWave(b, a, finish - a.at);
    });
    ar.style.height = Math.max(40, lanes.length * 40 + 2) + "px";
  }
  for (const el of $("mainTrack").querySelectorAll(".segment")) el.classList.toggle("selected", +el.dataset.piece === selectedPiece);
  for (const el of $("audioTrack").querySelectorAll(".audioSegment")) el.classList.toggle("selected", +el.dataset.audio === selectedAudio);
  playhead.style.left = `calc(var(--track-label) + (100% - var(--track-label)) * ${d ? clamp(previewPosition() / d, 0, 1) : 0})`;
  $("splitAt").disabled = busy || !validTrim();
  $("deleteSegment").disabled =
    busy || (selectedPiece < 0 && selectedAudio < 0 && !selectedSecondary);
  $("trimUndo").disabled = busy || (!cutHistory.length && !trimPast.length);
  $("trimRedo").disabled = busy || (!cutRedo.length && !trimFuture.length);
  $("audioSelected").textContent =
    extraAudioTracks[selectedAudio]?.name || "No audio selected";
  $("audioRemove").disabled = selectedAudio < 0;
  $("audioLoop").checked = !!extraAudioTracks[selectedAudio]?.loop;
};
// Original synthetic effects (no sampled recordings).
const effectNames = [
  "Bass boom",
  "Impact hit",
  "Whoosh",
  "Pop",
  "Record stop",
  "Click",
  "Ding",
  "Riser",
  "Glitch",
  "Retro fail",
  "Sparkle",
  "Low suspense",
  "Snap",
  "Soft chime",
  "Thump",
  "Swipe",
  "Buzzer",
  "Laser",
];
function synthEffect(name) {
  const id = Math.max(0, effectNames.indexOf(name)),
    sr = 24000,
    d = [
      0.75, 0.35, 0.42, 0.12, 0.55, 0.08, 0.42, 0.9, 0.3, 0.55, 0.5, 0.8, 0.12,
      0.48, 0.3, 0.25, 0.36, 0.35,
    ][id],
    n = Math.round(d * sr),
    arr = new ArrayBuffer(44 + n * 2),
    v = new DataView(arr);
  const str = (o, s) =>
    [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, n * 2, true);
  let phase = 0,
    seed = 12345;
  for (let i = 0; i < n; i++) {
    const t = i / sr,
      u = t / d;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = (seed / 4294967296) * 2 - 1;
    let f = [
      85, 140, 450, 480, 850, 1400, 880, 300, 180, 480, 1200, 55, 600, 660, 95,
      350, 130, 1800,
    ][id];
    f *= id === 7 ? 1 + 3 * u : Math.exp(-u * (id === 4 ? 3 : 1.4));
    phase += (2 * Math.PI * f) / sr;
    const env = Math.min(1, t / 0.008) * Math.pow(1 - u, id === 7 ? 0.5 : 2);
    const x =
      (Math.sin(phase) * (id === 2 || id === 15 ? 0.15 : 0.8) +
        noise * ([1, 2, 4, 5, 8, 12, 15].includes(id) ? 0.5 : 0.06)) *
      env *
      0.6;
    v.setInt16(
      44 + i * 2,
      Math.round(Math.max(-1, Math.min(1, x)) * 32767),
      true,
    );
  }
  return new File([arr], name + ".wav", { type: "audio/wav" });
}
// Freesound CC0 recordings. Keep the old synth helper for legacy saved workflows only.
let soundPreview=null, soundButton=null, reactionLibrary=[], reactionGroup='Suggested';
function stopSoundPreview(){
  soundPreview?.pause();
  if(soundButton){soundButton.textContent='▶';soundButton.setAttribute('aria-pressed','false');}
  soundPreview=soundButton=null;
}
const reactionTags={
  'bass-boom':['Impact','Vine style · dramatic zoom · bass drop'],
  'cinematic-impact':['Impact','Reveal · dramatic cut'],
  'metal-pipe-fall':['Impact','Metal crash · meme'],
  'record-scratch':['Comedy','Freeze frame · plot twist'],
  'rimshot':['Comedy','Bad joke · ba dum tss'],
  'wrong-buzzer':['Comedy','Fail · incorrect answer'],
  'crickets-chirping':['Comedy','Awkward silence'],
  'cartoon-boing':['Comedy','Bounce · pop'],
  'punch-hit':['Impact','Smack · slap'],
  'whip-whoosh':['Impact','Transition · swipe'],
  'air-horn':['Crowd','Hype · MLG'],
  'sad-trombone':['Comedy','Fail · wah wah'],
  'cash-register':['Comedy','Money · ka ching'],
  'crowd-gasp':['Crowd','Shock · surprise'],
  'crowd-cheer':['Crowd','Win · applause'],
  'drum-roll':['Crowd','Suspense · build up']
};
const soundTabs=document.createElement('div');
soundTabs.id='soundTabs36';
$('sfxSearch').before(soundTabs);
$('sfxSearch').placeholder='Search boom, fail, money, applause…';
for(const group of ['Suggested','Impact','Comedy','Crowd']){
  const b=document.createElement('button');b.textContent=group;
  b.onclick=()=>{reactionGroup=group;$('sfxSearch').value='';renderSounds()};
  soundTabs.append(b);
}
function renderSounds(){
  stopSoundPreview();
  const list=$('sfxList'),q=$('sfxSearch').value.trim().toLowerCase();
  list.replaceChildren();
  for(const b of soundTabs.children)b.setAttribute('aria-pressed',String(!q&&b.textContent===reactionGroup));
  for(const item of reactionLibrary){
    const [group,hint]=reactionTags[item.name]||['Impact','Meme'];
    const name=item.name.replaceAll('-',' ').replace(/^./,c=>c.toUpperCase());
    if(q?![name,group,hint,'meme'].join(' ').toLowerCase().includes(q):reactionGroup!=='Suggested'&&group!==reactionGroup)continue;
    const url='reactions36/'+item.name+'.mp3';
    const row=document.createElement('div');row.className='soundRow';row.dataset.sound=item.name;
    const label=document.createElement('span'),detail=document.createElement('small');
    detail.textContent=hint+' · '+item.duration+'s';label.append(name,detail);
    const preview=document.createElement('button'),add=document.createElement('button');
    preview.textContent='▶';preview.title='Preview '+name;preview.setAttribute('aria-label',preview.title);
    preview.onclick=()=>{
      const playing=soundButton===preview;
      stopAllAudioPreviews();
      if(playing)return;
      const a=soundPreview=new Audio(url);
      soundButton=preview;preview.textContent='■';preview.setAttribute('aria-pressed','true');
      a.volume=.65;
      a.onended=()=>{if(soundPreview===a)stopSoundPreview()};
      a.play().catch(()=>{if(soundPreview===a){stopSoundPreview();showStatus('Unable to preview '+name)}});
    };
    add.textContent='Add';add.title='Add '+name+' at playhead';
    add.onclick=async()=>{
      if(busy||add.disabled)return;
      if(!validTrim())return showStatus('Choose a main clip before adding a sound.');
      stopAllAudioPreviews();
      const at=previewPosition(),original=media[0];
      if(at>=editedDuration()-.01)return showStatus('Move the playhead before the end of the edit.');
      add.disabled=true;
      try{
        const res=await fetch(url);
        if(!res.ok)throw Error('Could not load '+name);
        const file=new File([await res.blob()],item.name+'.mp3',{type:'audio/mpeg'});
        if(media[0]!==original||busy)return;
        await addAudio(file,name,at,.65,null,{atPlayhead:true});
      }catch(e){showStatus(e.message)}finally{add.disabled=false}
    };
    row.append(label,preview,add);list.append(row);
  }
  if(!list.children.length)list.textContent=reactionLibrary.length?'No matching sounds. Try boom or fail.':'Loading sounds…';
}
fetch('reactions36/credits.json').then(r=>r.json()).then(items=>{
  reactionLibrary=items;
  renderSounds();
}).catch(()=>{$('sfxList').textContent='Sound library unavailable. Reload nStudio.'});
// Reuse decoded samples. Cap the work per waveform to keep long tracks interactive.
function drawWave(button, a, length) {
  if (!a.buffer || !length) return;
  const wave = document.createElement("canvas"),
    data = a.buffer.getChannelData(0);
  // Match the on-screen width (zoom redraws via timeline-plus.js), within a cap.
  const cols = Math.round(clamp((button.offsetWidth || 360) * (devicePixelRatio || 1), 120, 4096));
  wave.width = cols;
  wave.height = 24;
  wave.style.cssText =
    "position:absolute;inset:0;width:100%;height:100%;opacity:.60;pointer-events:none";
  const c = wave.getContext("2d");
  c.fillStyle = "#9effe5";
  const probes = clamp(Math.round(14400 / cols), 4, 40);
  for (let i = 0; i < cols; i++) {
    let peak = 0;
    for (let j = 0; j < probes; j++) {
      const t = (a.offset + (length * (i + j / probes)) / cols) % a.duration;
      peak = Math.max(
        peak,
        Math.abs(data[Math.floor(t * a.buffer.sampleRate)] || 0),
      );
    }
    c.fillRect(i, 12 - peak * 12, 1, Math.max(1, peak * 24));
  }
  button.append(wave);
}
function formatTime(t) {
  const secs = Math.floor(Math.max(0,Number(t)||0)+0.0005);
  return Math.floor(secs/60)+":"+String(secs%60).padStart(2,"0");
}
function fadeTimes(a, len) {
  const sum = (a.fadeIn || 0) + (a.fadeOut || 0),
    scale = sum > len ? len / sum : 1;
  return [a.fadeIn * scale || 0, a.fadeOut * scale || 0];
}
const fadeInputs = [];
for (const key of ["fadeIn", "fadeOut"]) {
  const label = document.createElement("label"),
    input = document.createElement("input");
  label.textContent = key === "fadeIn" ? "Fade in (s)" : "Fade out (s)";
  Object.assign(input, {
    type: "number",
    min: "0",
    max: "60",
    step: "0.1",
    value: "0",
  });
  input.onchange = () => {
    const a = extraAudioTracks[selectedAudio];
    if (!a || busy) return;
    cutCommit();
    a[key] = clamp(+input.value, 0, 60);
    input.value = a[key];
    clearFinished();
    syncExtraAudio();
    draw();
  };
  label.append(input);
  $("audioSelected").before(label);
  fadeInputs.push([key, input]);
}
function updateFades() {
  const a = extraAudioTracks[selectedAudio];
  for (const [key, input] of fadeInputs) {
    input.disabled = !a || busy;
    if (document.activeElement !== input) input.value = a?.[key] || 0;
  }
}
$("audioLoop").addEventListener(
  "change",
  () => {
    if (!busy && selectedAudio >= 0) cutCommit();
  },
  true,
);
$("extraVolume").addEventListener("pointerdown", () => {
  if (!busy && selectedAudio >= 0) cutCommit();
});
document.addEventListener(
  "pointerup",
  () => {
    if (
      typeof trackDrag !== "undefined" &&
      trackDrag?.kind === "audio" &&
      trackDrag.moved
    )
      cutCommit();
  },
  true,
);
const zoomTimeline = document.createElement("input");
Object.assign(zoomTimeline, {
  type: "range",
  min: "1",
  max: "10",
  step: ".25",
  value: "1",
  title: "Timeline zoom",
});
zoomTimeline.setAttribute("aria-label", "Timeline zoom");
zoomTimeline.id = "timelineZoom";
const zoomLabel = document.createElement("label");
zoomLabel.id = "timelineZoomLabel";
zoomLabel.title = "Timeline zoom";
zoomLabel.append("Zoom", zoomTimeline);
$("jumpStart").before(zoomLabel);
const scrollTracks = document.createElement("div");
scrollTracks.style.cssText = "min-width:0;overflow-x:auto;scrollbar-width:thin";
timeline.before(scrollTracks);
scrollTracks.append(timeline);
zoomTimeline.oninput = () => {
  timeline.style.width = 100 * zoomTimeline.value + "%";
  const d = previewDuration();
  if (d)
    scrollTracks.scrollLeft =
      playhead.offsetLeft - scrollTracks.clientWidth / 2;
};
for (const id of ["jumpStart", "jumpEnd"])
  $(id).onclick = () => {
    if (!previewClock() || busy) return;
    $("seek").value = id === "jumpStart" ? 0 : previewDuration();
    $("seek").oninput();
  };
function moveMainPiece(from, to) {
  const spans = pieces();
  if (!spans[from] || !spans[to] || from === to) return;
  cutCommit();
  spans.splice(to, 0, ...spans.splice(from, 1));
  clipOrder = spans.map((p) => p[0]);
  selectedPiece = to;
  selectedAudio = -1;
  selectedSecondary = false;
  changeCuts();
}
let reorderDrag = null;
$("mainTrack").addEventListener(
  "pointerdown",
  (e) => {
    if (e.button !== 0 || busy || !validTrim()) return;
    const el = e.target.closest(".segment");
    if (!el || edgeOf(el, e) !== "move") return;
    const items = [...$("mainTrack").children];
    if (items.length < 2) return;
    e.preventDefault();
    reorderDrag = { el, x: e.clientX, from: +el.dataset.piece, items };
  },
  true,
);
document.addEventListener("pointermove", (e) => {
  if (!reorderDrag) return;
  const { el, x, items } = reorderDrag;
  if (Math.abs(e.clientX - x) < 4 && !reorderDrag.moved) return;
  if (!reorderDrag.moved && !media[0].paused) $("play").click();
  reorderDrag.moved = true;
  el.style.zIndex = "3";
  el.style.transform = "translateX(" + (e.clientX - x) + "px)";
  const r = el.getBoundingClientRect(),
    mid = r.left + r.width / 2;
  const list = items.filter((x) => x !== el);
  const index = list.filter((x) => {
    const b = x.getBoundingClientRect();
    return mid > b.left + b.width / 2;
  }).length;
  reorderDrag.to = +items[index].dataset.piece;
});
function finishReorder(cancel) {
  const t = reorderDrag;
  reorderDrag = null;
  if (!t) return;
  t.el.style.zIndex = "";
  t.el.style.transform = "";
  if (!cancel && t.moved && t.el.isConnected) moveMainPiece(t.from, t.to);
}
document.addEventListener("pointerup", () => finishReorder(false));
document.addEventListener("pointercancel", () => finishReorder(true));

$("sfxSearch").oninput = renderSounds;
renderSounds();
updateTimeline();
