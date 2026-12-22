"use strict";
// Shared manual controls, no automatic editing or account changes.
function stopAllAudioPreviews() {
  stopMusicPreview();
  stopSoundPreview();
}
$("audioLoop").onchange = () => {
  const a = extraAudioTracks[selectedAudio];
  if (!a || busy) return;
  a.loop = $("audioLoop").checked;
  a.length = a.loop ? null : Math.max(0.01, a.duration - a.offset);
  clearFinished();
  syncExtraAudio(true);
  draw();
};
$("guideOutline").onchange = () => draw();
// One project clock; clip operations never change the original file.
function focusTimeline(kind, index) {
  selectedPiece = kind === "main" ? index : -1;
  selectedAudio = kind === "audio" ? index : -1;
  selectedSecondary = kind === "secondary";
  if (kind === "audio") {
    const a = extraAudioTracks[index];
    if (a) {
      $("extraVolume").value = a.volume * 100;
      tab("mixer");
    }
  } else if (kind === "secondary") {
    selectLayer(1);
  } else if (kind === "main") {
    selectLayer(0);
  }
  draw();
}
const manualTimelineUpdate = updateTimeline;
updateTimeline = function () {
  manualTimelineUpdate();
  $("bottomTrack").classList.toggle("selected", selectedSecondary);
  $("bottomTrack").setAttribute("aria-label", "Select secondary clip");
};
$("bottomTrack").onclick = (e) => {
  e.stopPropagation();
  if (media[1] && split && !busy) { if (typeof seekTimelineClick === "function") seekTimelineClick(e); focusTimeline("secondary"); }
};
$("bottomTrack").onpointerdown = (e) => e.stopPropagation();
$("bottomTrack").tabIndex = 0;
$("bottomTrack").role = "button";
$("bottomTrack").onkeydown = (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    focusTimeline("secondary");
  }
};
// Timeline drop targets accept local files without converting video or uploading to a third party.
async function dropTimelineFile(kind, file) {
  if (!file || busy) return false;
  stopAllAudioPreviews();
  if (kind === "audio") {
    if (!validTrim()) return showStatus("Add your main clip before audio.");
    if (
      !file.type.startsWith("audio/") &&
      !/\.(mp3|wav|m4a|aac|flac|ogg|opus)$/i.test(file.name)
    )
      return showStatus("Drop an audio file into Audio.");
    try {
      await addAudio(file, file.name, 0, 0.65);
      showStatus("Audio added at the start. Drag to move or trim.");
      return true;
    } catch (e) {
      showStatus("Audio import failed: " + e.message);
      return false;
    }
  }
  if (
    !file.type.startsWith("video/") &&
    !/\.(mp4|mov|webm|mkv|m4v)$/i.test(file.name) &&
    !file.type.startsWith("image/")
  )
    return showStatus("Drop a video file onto this track.");
  const n = kind === "secondary" ? 1 : 0;
  // A second video on Main: add it after the main video (like CapCut), or replace the main video.
  // Escape or closing the box picks "Add after", which keeps everything.
  if (!n && media[0]?.videoWidth && !file.type.startsWith("image/") && window.nstudioJoinVideos) {
    const replace = await nConfirm("You already have a main video. Add " + file.name + " after it, or replace it?", { ok: "Replace main video", cancel: "Add after" });
    if (!replace) { await window.nstudioJoinVideos([file]); return true; }
  }
  return load(n, file, file.name);
}
for (const row of document.querySelectorAll(".timelineTracks .track")) {
  const kind = row.dataset.track;
  row.addEventListener("dragover", (e) => {
    if (busy || !Array.from(e.dataTransfer?.types || []).includes("Files"))
      return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    row.classList.add("dropReady");
  });
  row.addEventListener("dragleave", (e) => {
    if (!row.contains(e.relatedTarget)) row.classList.remove("dropReady");
  });
  row.addEventListener("drop", (e) => {
    e.preventDefault();
    e.stopPropagation();
    row.classList.remove("dropReady");
    dropTimelineFile(kind, e.dataTransfer?.files?.[0]);
  });
}
// Dropping a file anywhere else (caption lane, ruler, preview, inspector) must not
// navigate the tab away from the edit. Only the explicit track targets import.
const fileDrag = (e) => Array.from(e.dataTransfer?.types || []).includes("Files");
const dropLane = (e) => (e.target instanceof Element ? e.target.closest(".timelineTracks .track") : null);
document.addEventListener("dragover", (e) => {
  if (fileDrag(e)) e.preventDefault();
});
document.addEventListener("drop", (e) => {
  // Only the three wired tracks import drops; the caption lane and ruler are not targets.
  const lane = dropLane(e);
  if (fileDrag(e) && !(lane && ["main", "secondary", "audio"].includes(lane.dataset.track))) {
    e.preventDefault();
    showStatus("Drop the file onto the Main, Secondary or Audio track.");
  }
});
// Drag audio freely. Trim the selected main segment by dragging either edge inward.
// Main segments remain ripple-ordered in source time; arbitrary reordering is not offered.
let trackDrag = null,
  suppressTrackClick = false;
function edgeOf(el, e) {
  const r = el.getBoundingClientRect(),
    edge = Math.min(10, r.width / 3);
  return e.clientX - r.left <= edge
    ? "left"
    : r.right - e.clientX <= edge
      ? "right"
      : "move";
}
function beginTrackDrag(e) {
  if (e.button !== 0 || busy || !validTrim()) return;
  const el = e.target.closest(".segment,.audioSegment");
  if (!el) return;
  const kind = el.classList.contains("audioSegment") ? "audio" : "main",
    idx = Number(kind === "audio" ? el.dataset.audio : el.dataset.piece),
    edge = edgeOf(el, e),
    d = editedDuration(),
    r = el.closest(".trackBody").getBoundingClientRect();
  if (!d || r.width < 1) return;
  const a = extraAudioTracks[idx],
    p = pieces()[idx];
  if (kind === "main" && edge === "move") return;
  if ((kind === "audio" && !a) || (kind === "main" && !p)) return;
  e.preventDefault();
  e.stopPropagation();
  trackDrag = {
    kind,
    idx,
    edge,
    x: e.clientX,
    d,
    px: r.width,
    el,
    oldAt: a?.at,
    oldOffset: a?.offset,
    oldLength: a ? audioLength(a, d) : 0,
    oldLoop: a?.loop,
    p: p?.slice(),
    dx: 0,
    moved: false,
  };
  if (!media[0].paused) $("play").click();
  document.body.classList.add("trackDragging");
}
// Magnetic snapping (v35): dragged edges stick to the playhead, the start/end of
// the edit, main clip boundaries and other audio clips within 8 screen pixels.
// Hold Alt while dragging to place freely.
const snapLine = document.createElement("i");
snapLine.id = "snapLine35";
snapLine.hidden = true;
snapLine.setAttribute("aria-hidden", "true");
$("timelineTracks").append(snapLine);
function snapTargets(t) {
  const out = [0, t.d, previewPosition()];
  let cursor = 0;
  for (const [a, b] of sourceSegments()) { cursor += b - a; out.push(cursor); }
  extraAudioTracks.forEach((a, i) => {
    if (t.kind === "audio" && i === t.idx) return;
    out.push(a.at, a.at + audioLength(a, t.d));
  });
  return out;
}
function snapDelta(t, delta, e) {
  snapLine.hidden = true;
  if (e?.altKey) return delta;
  const start = t.kind === "audio" ? t.oldAt : editTime(t.p[0]),
    len = t.kind === "audio" ? t.oldLength : t.p[1] - t.p[0];
  const edges = t.edge === "move" ? [start, start + len] : t.edge === "left" ? [start] : [start + len];
  const limit = (8 * t.d) / t.px;
  let best = null;
  for (const target of snapTargets(t))
    for (const edge of edges) {
      const shift = target - (edge + delta);
      if (Math.abs(shift) <= limit && (!best || Math.abs(shift) < Math.abs(best.shift))) best = { shift, target };
    }
  if (!best) return delta;
  snapLine.hidden = false;
  snapLine.style.left = `calc(var(--track-label) + (100% - var(--track-label)) * ${clamp(best.target / t.d, 0, 1)})`;
  return delta + best.shift;
}
function updateTrackDrag(e) {
  if (!trackDrag) return;
  const t = trackDrag;
  t.dx = ((e.clientX - t.x) * t.d) / t.px;
  t.moved = t.moved || Math.abs(e.clientX - t.x) > 3;
  if (!t.moved) return;
  t.dx = snapDelta(t, t.dx, e);
  const shiftPx = (t.dx * t.px) / t.d;
  if (t.edge === "move") {
    t.el.style.transform = `translateX(${shiftPx}px)`;
  } else {
    const width=t.el.clientWidth, minimum=Math.max(2,.05*t.px/t.d);
    const dx=clamp((t.edge==="left"?1:-1)*shiftPx,0,Math.max(0,width-minimum));
    t.el.style.clipPath=t.edge==="left"?`inset(0 0 0 ${dx}px)`:`inset(0 ${dx}px 0 0)`;
  }
}
function finishTrackDrag(e, cancel = false) {
  if (!trackDrag) return;
  const t = trackDrag;
  trackDrag = null;
  snapLine.hidden = true;
  document.body.classList.remove("trackDragging");
  t.el.style.transform = "";
  t.el.style.clipPath = "";
  if (cancel || !t.moved) return;
  const min = 0.05,
    delta = t.dx;
  if (t.kind === "audio") {
    const a = extraAudioTracks[t.idx];
    if (!a) return;
    let at = t.oldAt,
      offset = t.oldOffset,
      len = t.oldLength;
    if (t.edge === "move") {
      at = clamp(at + delta, 0, Math.max(0, t.d - len));
    } else if (t.edge === "left") {
      const dx = clamp(
        delta,
        -Math.min(at, t.oldLoop ? at : offset),
        len - min,
      );
      at += dx;
      offset = t.oldLoop
        ? (((offset + dx) % a.duration) + a.duration) % a.duration
        : offset + dx;
      len -= dx;
    } else {
      len = clamp(
        len + delta,
        min,
        Math.max(
          min,
          Math.min(t.d - at, t.oldLoop ? Infinity : a.duration - offset),
        ),
      );
    }
    a.anchor = null;
    a.at = at;
    a.offset = offset;
    if (t.edge !== "move") a.length = len;
    focusTimeline("audio", t.idx);
    syncExtraAudio(true);
  } else {
    const [a, b] = t.p,
      point =
        t.edge === "left"
          ? clamp(a + delta, a, b - min)
          : clamp(b + delta, a + min, b);
    if (Math.abs(point - (t.edge === "left" ? a : b)) < 0.01) return;
    cutCommit();
    cutPoints.push(point);
    removedRanges.push(t.edge === "left" ? [a, point] : [point, b]);
    normalizeRemoved();
    selectedPiece = -1;
    selectedAudio = -1;
    selectedSecondary = false;
    lastTrackKey = "";
    changeCuts();
  }
  clearFinished();
  suppressTrackClick = true;
  setTimeout(() => {
    suppressTrackClick = false;
  }, 0);
}
$("timelineTracks").addEventListener("pointerdown", beginTrackDrag, true);
document.addEventListener("pointermove", updateTrackDrag);
document.addEventListener("pointerup", (e) => finishTrackDrag(e));
document.addEventListener("pointercancel", (e) => finishTrackDrag(e, true));
$("timelineTracks").addEventListener(
  "click",
  (e) => {
    if (suppressTrackClick) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  },
  true,
);
// Effects use the same drawing functions for preview and encoder; no CSS-only filter.
const geometry = { rotation: 0, left: 0, right: 0, top: 0, bottom: 0 };
const defaultFx = () => ({
  ...geometry,
  preset: "none",
  brightness: 100,
  contrast: 100,
  saturation: 100,
  hue: 0,
  temperature: 0,
  intensity: 100,
  effect: "none",
  exposure: 0,
  sharpen: 0,
  strength: 100,
  clipBlur: 0,
  transition: "none",
  duration: 0.3,
});
let videoFx = [defaultFx(), defaultFx()];
const fxIndex = () => Number($("fxTarget").value);
const controlsFx = {
  fxPreset: "preset",
  fxBrightness: "brightness",
  fxContrast: "contrast",
  fxSaturation: "saturation",
  fxEffect: "effect",
  fxTransition: "transition",
  fxTransitionTime: "duration",
};
const rangesFx = [
  ["rotation", "Rotation", -180, 180, "°"],
  ["left", "Left", 0, 45, "%"],
  ["right", "Right", 0, 45, "%"],
  ["top", "Top", 0, 45, "%"],
  ["bottom", "Bottom", 0, 45, "%"],
  ["exposure", "Exposure", -2, 2, " EV"],
  ["temperature", "Temperature", -100, 100, ""],
  ["hue", "Hue", -180, 180, "°"],
  ["intensity", "Filter intensity", 0, 100, "%"],
  ["sharpen", "Sharpen", 0, 100, "%"],
  ["strength", "Effect strength", 0, 100, "%"],
];
const cropPanel = document.createElement("details");
cropPanel.innerHTML = "<summary>Crop &amp; rotate</summary>";
$("clipFitBox").before(cropPanel);
for (const [k, title, min, max, unit] of rangesFx) {
  const row = document.createElement("label");
  row.innerHTML = `${title} <output id="read${k}"></output><input type="range" id="range${k}" min="${min}" max="${max}" step="${k === "exposure" ? 0.1 : 1}">`;
  if (k in geometry) cropPanel.append(row);
  else $("fxTransition").parentElement.before(row);
  const slider = $("range" + k);
  slider.oninput = () => {
    if(k in geometry)editableFx(clipTrack)[k]=+slider.value;
    else setLookValue(k,+slider.value);
    $("read" + k).value = slider.value + unit;
    clearFinished();
    draw();
  };
}
for (const [id, options] of Object.entries({
  fxPreset: {
    amber:"Amber", glacier:"Glacier", faded:"Matte", noir:"Noir", sunset:"Sunset",
    chrome:"Chrome", mint:"Mint", blush:"Blush", dusk:"Dusk", punchy:"Pop",
    silver:"Silver", retro:"Retro",
  },
  fxEffect: {
    punch: "Punch in at cuts",
    shake: "Camera shake",
    drift: "Slow push in",
    flicker: "Film flicker",
    sway: "Handheld",
    bloom: "Soft glow",
    pull: "Pull back",
  },
  fxTransition: { flash: "Flash to white", smooth: "Smooth dip",
    zoom:"Zoom in", focus:"Blur in", wipe:"Wipe right", iris:"Iris open" },
}))
  for (const [value, label] of Object.entries(options))
    $(id).add(new Option(label, value));
$("fxTransition").closest("label").firstChild.textContent =
  "Transition at edit points";
$("visualEffects").querySelector("small").textContent =
  "Transitions affect the selected layer at main timeline cuts. The 4K look improves edge contrast without adding resolution.";
$("fxPreset").querySelector('[value="4k"]').textContent =
  "4K look · crisp gaming";
function editableFx(n) { return typeof segmentFx === "function" ? segmentFx(n) : videoFx[n]; }
function setLookValue(key,value){
  const n=fxIndex();
  editableFx(n)[key]=value;
  // Existing split clips have their own settings. Change only the edited field.
  if(!n && typeof selectedSpan==="function" && !selectedSpan()){
    for(const s of segmentEdits)s.fx[key]=value;
  }
}
function syncFxUI() {
  const v = {...defaultFx(),...editableFx(fxIndex())};
  for (const [id, k] of Object.entries(controlsFx)) $(id).value = v[k];
  for (const [k, , , , unit] of rangesFx) {
    const value = (k in geometry ? editableFx(clipTrack) : v)[k];
    $("range" + k).value = value;
    $("read" + k).value = value + unit;
  }
  window.syncLookBrowser?.();
}
const previousClipSync = syncClipInspector;
let syncedTrack = -1;
syncClipInspector = function () {
  previousClipSync();
  if (syncedTrack !== clipTrack) {
    syncedTrack = clipTrack;
    syncFxUI();
  }
};
function resetSourceCrop(n) {
  Object.assign(videoFx[n], geometry,{clipBlur:0});
  syncFxUI();
}
const priorTransform = resetClipTransform;
resetClipTransform = function (n) {
  if (busy) return;
  Object.assign(videoFx[n], geometry);
  syncFxUI();
  priorTransform(n);
};
function resetVisualEffects() {
  videoFx = [defaultFx(), defaultFx()];
  syncFxUI();
  clearFinished();
  draw();
}
$("reset_visualEffects").onclick = () => {
  if (busy) return;
  const v = editableFx(fxIndex()),
    defaults = defaultFx();
  for (const k of Object.keys(defaults))
    if (!(k in geometry)) v[k] = defaults[k];
  syncFxUI();
  clearFinished();
  draw();
};
$("fxTarget").onchange = syncFxUI;
for (const [id, k] of Object.entries(controlsFx))
  $(id).oninput = () => {
    setLookValue(k,$(id).type === "range" ? Number($(id).value) : $(id).value);
    clearFinished();
    draw();
  };
$("clipEffects").onclick = () => {
  $("fxTarget").value = String(clipTrack);
  syncFxUI();
  tab("visualEffects");
};
const originalOpenClipInspector = openClipInspector;
openClipInspector = function (n) {
  originalOpenClipInspector(n);
  $("fxTarget").value = String(n);
  syncFxUI();
};

// Quantised convolution kernels stay cached while playback runs.
const fxSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
fxSvg.setAttribute("width", "0");
fxSvg.setAttribute("height", "0");
fxSvg.style.position = "absolute";
fxSvg.setAttribute("aria-hidden", "true");
let kernelMarkup = "";
for (let i = 1; i <= 20; i++) {
  const w = i / 80;
  kernelMarkup += `<filter id="nsharp${i}" color-interpolation-filters="sRGB"><feConvolveMatrix order="3" kernelMatrix="0 ${-w} 0 ${-w} ${1 + 4 * w} ${-w} 0 ${-w} 0" preserveAlpha="true"/></filter>`;
}
fxSvg.innerHTML = kernelMarkup;
document.body.append(fxSvg);
function filterFor(n,v=videoFx[n]) {
  const p = (v.intensity ?? v.strength) / 100,
    temp=(v.temperature||0)/100,
    detail = Math.min(
      20,
      Math.round(v.sharpen / 5 + (v.preset === "4k" ? 7 * p : 0)),
    );
  const filter = {
    "4k": `contrast(${1 + 0.1 * p}) saturate(${1 + 0.08 * p}) brightness(${1 + 0.025 * p})`,
    mono: `grayscale(${p})`,
    warm: `sepia(${0.23 * p}) saturate(${1 + 0.12 * p})`,
    cool: `hue-rotate(${9 * p}deg) saturate(${1 - 0.1 * p})`,
    vivid: `saturate(${1 + 0.25 * p}) contrast(${1 + 0.06 * p})`,
    cinema: `contrast(${1 + 0.12 * p}) saturate(${1 - 0.18 * p})`,
    soft: `contrast(${1 - 0.12 * p}) brightness(${1 + 0.06 * p})`,
    sepia: `sepia(${0.8 * p})`,
    amber: `sepia(${.5*p}) saturate(${1+.55*p}) contrast(${1+.14*p})`,
    glacier: `sepia(${.32*p}) hue-rotate(${155*p}deg) saturate(${1+.2*p})`,
    faded: `contrast(${1-.24*p}) brightness(${1+.15*p}) saturate(${1-.24*p})`,
    noir: `grayscale(${p}) contrast(${1+.6*p}) brightness(${1-.12*p})`,
    sunset: `sepia(${.4*p}) hue-rotate(${-21*p}deg) saturate(${1+.65*p})`,
    chrome: `contrast(${1+.32*p}) saturate(${1-.45*p}) brightness(${1+.05*p})`,
    mint: `hue-rotate(${24*p}deg) brightness(${1+.08*p}) contrast(${1-.1*p})`,
    blush: `sepia(${.22*p}) hue-rotate(${-29*p}deg) brightness(${1+.12*p})`,
    dusk: `hue-rotate(${-16*p}deg) brightness(${1-.25*p}) contrast(${1+.19*p})`,
    punchy: `saturate(${1+.68*p}) contrast(${1+.16*p})`,
    silver: `grayscale(${.9*p}) brightness(${1+.21*p}) contrast(${1-.12*p})`,
    retro: `sepia(${.62*p}) contrast(${1-.19*p}) saturate(${1+.4*p})`,
  }[v.preset];
  return (
    [
      filter,
      v.hue && `hue-rotate(${v.hue}deg)`,
      temp && `sepia(${Math.abs(temp)*.38}) saturate(${1+Math.abs(temp)*.25}) hue-rotate(${temp<0?160:-8}deg)`,
      detail && `url(#nsharp${detail})`,
      (v.brightness !== 100 || v.exposure) &&
        `brightness(${v.brightness * 2 ** v.exposure}%)`,
      v.contrast !== 100 && `contrast(${v.contrast}%)`,
      v.saturation !== 100 && `saturate(${v.saturation}%)`,
      // Legacy blur effect is now a background-only effect.
      // Clip blur is rendered on the source canvas by picture(), including on Safari.
    ]
      .filter(Boolean)
      .join(" ") || "none"
  );
}
const cleanPicture = picture;
picture = function (n, y, h) {
  const v = videoFx[n],
    zoom = views[n][2],
    viewX = views[n][0],
    viewY = views[n][1],
    time =
      outputTime == null ? media[0]?.currentTime || 0 : start()+outputTime;
  const p = v.strength / 100;
  const segs =
    validTrim() && (v.effect === "punch" || v.transition !== "none")
      ? sourceSegments()
      : [];
  const i = segs.findIndex(([a, b]) => time >= a && time < b);
  const elapsed = i < 0 ? 0 : time - segs[i][0];
  const entrance=i>0?clamp(1-elapsed/Math.min(v.duration,(segs[i][1]-segs[i][0])/2),0,1):0;
  const motion=entrance*entrance*(3-2*entrance)*p;
  ctx.save();
  // Declared outside try so finally sees it. Inside try, finally's `follow` fell back to
  // window.follow (the "Follow text" button) and only worked by accident (v33 bug).
  let follow = null;
  try {
    ctx.beginPath();
    ctx.rect(0, y, W, h);
    ctx.clip();
    if (!media[n]) {
      cleanPicture(n, y, h);
      return;
    }
    let factor = window.nstudioAutoZoom?.(n, time) ?? 1;
    if(v.transition==="zoom")factor*=1+.55*motion;
    if(v.effect==="pull")factor*=1+.26*p*(1-clamp(currentEditTime()/Math.max(.01,editedDuration()),0,1));
    if(v.effect==="sway"){
      ctx.translate(W*.014*p*Math.sin(time*3),h*.012*p*Math.cos(time*4));
      factor*=1+.05*p;
    }
    // Follow-cam (AI Clips reframe): a per-time view offset + zoom. Read from
    // `time` like the zoom above, so preview and export render identically.
    follow = !n ? window.nstudioFollowCam?.(time) : null;
    if (v.effect === "pulse")
      factor *= 1 + (0.025 * p * (1 - Math.cos(time * Math.PI * 2))) / 2;
    if (v.effect === "drift")
      factor *=
        1 +
        0.22 *
          p *
          clamp(currentEditTime() / Math.max(0.01, editedDuration()), 0, 1);
    if (v.effect === "punch") factor *= 1 + 0.24 * p * Math.exp(-elapsed * 5);
    if (v.effect === "shake") {
      ctx.translate(10 * p * Math.sin(time * 72), 8 * p * Math.cos(time * 54));
      factor *= 1 + 0.11 * p;
    }
    if (n && $("fit").checked && factor !== 1) {
      ctx.translate(W / 2, y + h / 2);
      ctx.scale(factor, factor);
      ctx.translate(-W / 2, -y - h / 2);
    } else views[n][2] = zoom * factor;
    if (follow) { views[n][0] = clamp(follow.x, 0, 1); views[n][1] = clamp(follow.y, 0, 1); views[n][2] = zoom * factor * follow.zoom; }
    const extra=[];
    if(v.transition==="focus"&&motion)extra.push(`blur(${W*.016*motion}px)`);
    if(v.effect==="flicker")extra.push(`brightness(${1+p*(.075*Math.sin(time*49)+.05*Math.cos(time*23))})`);
    if(v.effect==="bloom")extra.push(`blur(${W*.0016*p}px) brightness(${1+.18*p})`);
    ctx.filter = [filterFor(n),...extra].filter(f=>f!=="none").join(" ")||"none";
    cleanPicture(n, y, h, v);
  } finally {
    views[n][2] = zoom;
    if (follow) { views[n][0] = viewX; views[n][1] = viewY; }
    ctx.restore();
  }
  if (!media[n]) return;
  ctx.save();
  if (v.effect === "vignette") {
    const g = ctx.createRadialGradient(
      W / 2,
      y + h / 2,
      Math.min(W, h) * 0.17,
      W / 2,
      y + h / 2,
      Math.hypot(W, h) / 2,
    );
    g.addColorStop(0, "#0000");
    g.addColorStop(1, `rgba(0,0,0,${0.6 * p})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, y, W, h);
  }
  if(motion && ["wipe","iris"].includes(v.transition)){
    ctx.fillStyle="black";
    if(v.transition==="wipe")ctx.fillRect(W*(1-motion),y,W*motion,h);
    else {
      ctx.beginPath();ctx.rect(0,y,W,h);
      ctx.moveTo(W/2+Math.hypot(W,h)*(1-motion)/2,y+h/2);
      ctx.arc(W/2,y+h/2,Math.hypot(W,h)*(1-motion)/2,0,Math.PI*2);
      ctx.fill("evenodd");
    }
  }
  if (i >= 0 && ["dip","smooth","fade","flash"].includes(v.transition)) {
    const [a, b] = segs[i],
      d = Math.min(v.duration, (b - a) / 2);
    let mix = clamp(
      Math.max(
        i ? 1 - elapsed / d : 0,
        i < segs.length - 1 && ["dip", "smooth"].includes(v.transition)
          ? 1 - (b - time) / d
          : 0,
      ),
      0,
      1,
    );
    if (v.transition === "smooth") mix = mix * mix * (3 - 2 * mix);
    ctx.globalAlpha = mix * p;
    ctx.fillStyle = v.transition === "flash" ? "white" : "black";
    ctx.fillRect(0, y, W, h);
  }
  ctx.restore();
};
const saveManualTimeline = saveTimelineMedia,
  restoreManualTimeline = restoreTimelineMedia;
saveTimelineMedia = function () {
  return {
    ...saveManualTimeline(),
    videoFx: structuredClone(videoFx),
    autoZooms: [],
  };
};
restoreTimelineMedia = async function (v) {
  videoFx = [defaultFx(), defaultFx()].map((x, i) => ({
    ...x,
    intensity:v?.videoFx?.[i]?.strength??100,
    ...v?.videoFx?.[i],
  }));
  if (v?.transitionFx && !v.videoFx?.[0]?.transition) {
    videoFx[0].transition = v.transitionFx.type;
    videoFx[0].duration = v.transitionFx.duration;
  }
  await restoreManualTimeline({ ...v, autoZooms: [] });
  syncFxUI();
  draw();
};
syncFxUI();
draw();
// Optional live split proportions. This is drawn only on the preview, never by the export renderer.
function setSplitPercent(v) {
  if (busy) return;
  if (!split) mode(true);
  $("ratio").value = Math.round((clamp(Number(v), 10, 90) * H) / 100 / 2) * 2;
  clearFinished();
  draw();
}
$("showSplitRatio").onchange = () => draw();
$("ratioTrim").oninput = () => setSplitPercent($("ratioTrim").value);
for (const [id, v] of [
  ["split5050", 50],
  ["split6535", 65],
  ["split3565", 35],
])
  $(id).onclick = () => setSplitPercent(v);
function ratioText() {
  const n = Math.round((topH() / H) * 100);
  return [n, 100 - n];
}
function paintSplitRatios(c) {
  const [a, b] = ratioText(),
    h = topH();
  c.save();
  c.font = "600 40px Arial";
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (const [label, y] of [
    [`MAIN ${a}%`, h / 2],
    [`SECONDARY ${b}%`, h + (H - h) / 2],
  ]) {
    const w = c.measureText(label).width + 40;
    c.fillStyle = "rgba(5,12,22,.8)";
    c.beginPath();
    c.roundRect(W / 2 - w / 2, y - 32, w, 64, 12);
    c.fill();
    c.fillStyle = "#fff";
    c.fillText(label, W / 2, y);
  }
  c.strokeStyle = window.nstudioTheme?.accent || "#87baff";
  c.lineWidth = 4;
  c.setLineDash([16, 10]);
  c.beginPath();
  c.moveTo(0, h);
  c.lineTo(W, h);
  c.stroke();
  c.restore();
}
const drawManual = draw;
draw = function () {
  drawManual();
  const [a, b] = ratioText();
  $("ratioSummary").textContent = split ? `${a}% / ${b}%` : "Single video";
  $("ratioTrim").value = split ? a : 50;
  $("totalClock").textContent =
    "/ " +
    formatTime(previewDuration());
  if (split && $("showSplitRatio").checked && !previewClean() && !busy)
    paintSplitRatios(previewContext);
};
// Keep the accessible button label in sync with the editor's playback state.
for (const id of ["play", "fullPlay"]) {
  const el = $(id),
    sync = () => {
      const pause = el.textContent.trim() === "Pause";
      el.dataset.playing = String(pause);
      el.setAttribute("aria-label", pause ? "Pause" : "Play");
    };
  new MutationObserver(sync).observe(el, {
    childList: true,
    characterData: true,
    subtree: true,
  });
  sync();
}
draw();

const playProject = $("play").onclick;
let playPending = false;
$("play").onclick = async function () {
  if (busy) return;
  if(playPending){stopEditorPlayback();draw();return;}
  playPending = true;
  stopAllAudioPreviews();
  try {
    return await playProject.call(this);
  } finally {
    playPending = false;
    $("play").textContent = previewClock() && !previewClock().paused ? "Pause" : "Play";
    syncFullPreview();
  }
};

$("tiktokAudioImport").onclick = async () => {
  const btn = $("tiktokAudioImport"),
    status = $("tiktokAudioStatus"),
    url = $("tiktokAudioLink").value.trim(),
    main = media[0];
  if (busy || !main) return showStatus("Add a main video first.");
  let parsed;
  try {
    parsed = new URL(url);
    if (
      parsed.protocol !== "https:" ||
      ![
        "www.tiktok.com",
        "tiktok.com",
        "vm.tiktok.com",
        "vt.tiktok.com",
        "m.tiktok.com",
      ].includes(parsed.hostname) ||
      parsed.username ||
      parsed.password ||
      parsed.port
    )
      throw Error();
  } catch {
    return (status.textContent =
      "Paste a valid HTTPS TikTok video or sound link.");
  }
  btn.disabled = true;
  const controller=new AbortController();
  const task=taskProgress.begin("TikTok sound", "Requesting audio…",{cancel:()=>controller.abort(),cancelLabel:"Cancel import"});
  status.textContent = "Importing audio…";
  try {
    stopAllAudioPreviews();
    const r = await localImportFetch("/api/tiktok/audio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, permission: true }),
      signal: controller.signal,
    });
    if (!r.ok)
      throw Error(
        "Audio could not be retrieved. Try an accessible video link or import an MP3.",
      );
    const blob = await taskProgress.blob(r,task,"Downloading sound",50*1024*1024,controller.signal);
    controller.signal.throwIfAborted(); task.cancellation(null); task.update("Adding audio to timeline…");
    if (main !== media[0]) throw Error("Main clip changed; retry.");
    await addAudio(
      new File([blob], "TikTok sound.m4a", { type: blob.type }),
      "TikTok sound",
      0,
      0.55,
      null,
      { loop: true },
    );
    status.textContent =
      "Sound added. Check reuse permissions before publishing.";
    draw();
  } catch (e) {
    status.textContent = e.message;
  } finally {
    task.end(); btn.disabled = false;
  }
};
