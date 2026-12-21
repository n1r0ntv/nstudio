"use strict";
// One dispatcher for all editor shortcuts. Preferences are not part of a project or the Buffer key.
const shortcutStoreKey = "nstudio.keyboard.v1";
const shortcutDefinitions = [
  ["play", "Play / pause", "Space", "play"],
  ["split", "Split at playhead", "Ctrl+B", "splitAt"],
  ["delete", "Delete selection", "Delete", "deleteSegment"],
  ["deleteAlt", "Delete selection (alternate)", "Backspace", "deleteSegment"],
  ["undo", "Undo", "Ctrl+Z", "trimUndo"],
  ["redo", "Redo", "Ctrl+Y", "trimRedo"],
  ["redoAlt", "Redo (alternate)", "Ctrl+Shift+Z", "trimRedo"],
  ["back", "Seek back 1 second", "Left"],
  ["forward", "Seek forward 1 second", "Right"],
  ["frameBack", "Previous frame", "Shift+Left"],
  ["frameForward", "Next frame", "Shift+Right"],
  ["start", "Jump to start", "Home", "jumpStart"],
  ["end", "Jump to end", "End", "jumpEnd"],
  ["save", "Save project", "Ctrl+S", "saveProject"],
  ["fullscreen", "Fullscreen preview", "F11", "fullscreenPreview"],
  ["stopAudio", "Stop audio preview", "Esc"],
  ["cover", "Save cover image", null, "saveCover"],
  ["removeSecondary", "Remove secondary clip", null, "remove"],
  ["deselect", "Deselect everything", "Shift+Esc"],
  ["zoomIn", "Zoom selected video in", "Shift+Up"],
  ["zoomOut", "Zoom selected video out", "Shift+Down"],
  ["zoomReset", "Reset selected video zoom", "Alt+0"],
  ["muteMonitor", "Mute preview audio", "M", "monitorMute"],
  ["markIn", "Set trim start", "I", "markIn"],
  ["markOut", "Set trim end", "O", "markOut"],
  ["resetSection", "Reset current section", null],
  ["selectMain", "Select main clip at playhead", "Alt+1"],
  ["selectSecondary", "Select secondary clip", "Alt+2"],
  ["detachAudio", "Detach selected audio", "Ctrl+Shift+A", "detachAudio"],
  ["openMedia", "Import main video", null, "f0"],
  ["openSecondary", "Import secondary media", null, "f1"],
  ["openPublish", "Open publishing workspace", "Alt+P"],
  ["openCaptions", "Open captions", "Alt+C"],
  ["openAudio", "Open audio tools", "Alt+A"],
  ["openText", "Open headline tools", "Alt+T"],
  ["toggleGuides", "Toggle safe zones", "G", "safeGuides"],
  ["splitLayout", "Toggle split-screen", "Alt+S"],
  ["exportPanel", "Open export settings", "Alt+E"],
];
const shortcutDefaults = Object.fromEntries(
  shortcutDefinitions.map(([id, , key]) => [id, key]),
);
const keyNames = {
  " ": "Space",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  ArrowUp: "Up",
  ArrowDown: "Down",
  Escape: "Esc",
};
const browserReserved = new Set([
  "Ctrl+L",
  "Ctrl+T",
  "Ctrl+W",
  "Ctrl+N",
  "Ctrl+Shift+N",
  "Ctrl+Shift+T",
  "Ctrl+R",
  "Ctrl+Shift+R",
  "Ctrl+P",
  "Ctrl+F",
  "Ctrl+H",
  "Ctrl+J",
  "Ctrl+D",
  "Ctrl+U",
  "Ctrl+Shift+I",
  "Ctrl+Shift+J",
  "Ctrl+Shift+C",
  "Ctrl+Tab",
  "Ctrl+Shift+Tab",
  "Alt+Left",
  "Alt+Right",
  "Alt+F4",
  "F5",
  "F12",
  "Tab",
  "Shift+Tab",
  "Enter",
]);
function shortcutKey(e) {
  if (
    !e.key ||
    [
      "Control",
      "Shift",
      "Alt",
      "Meta",
      "AltGraph",
      "Dead",
      "Unidentified",
      "Process",
    ].includes(e.key) ||
    e.getModifierState?.("AltGraph")
  )
    return null;
  const k =
    keyNames[e.key] || (e.key.length === 1 ? e.key.toUpperCase() : e.key);
  if (
    !/^(?:[A-Z0-9]|Space|Left|Right|Up|Down|Esc|Backspace|Delete|Home|End|PageUp|PageDown|Insert|F(?:[1-9]|1[0-2]))$/.test(
      k,
    )
  )
    return null;
  return [
    e.ctrlKey || e.metaKey ? "Ctrl" : "",
    e.altKey ? "Alt" : "",
    e.shiftKey ? "Shift" : "",
    k,
  ]
    .filter(Boolean)
    .join("+");
}
function validShortcut(v) {
  return (
    v === null ||
    (typeof v === "string" &&
      /^(?:Ctrl\+)?(?:Alt\+)?(?:Shift\+)?(?:[A-Z0-9]|Space|Left|Right|Up|Down|Esc|Backspace|Delete|Home|End|PageUp|PageDown|Insert|F(?:[1-9]|1[0-2]))$/.test(
        v,
      ) &&
      !browserReserved.has(v))
  );
}
function readShortcuts() {
  try {
    const saved = JSON.parse(localStorage.getItem(shortcutStoreKey) || "null");
    if (!saved || typeof saved !== "object") return { ...shortcutDefaults };
    if (saved.fullscreen === "F") saved.fullscreen = "F11";
    if (saved.redo === "Ctrl+Shift+Z" && saved.redoAlt === "Ctrl+Y") {
      saved.redo = "Ctrl+Y";
      saved.redoAlt = "Ctrl+Shift+Z";
    }
    const next = { ...shortcutDefaults };
    for (const [id] of shortcutDefinitions)
      if (Object.hasOwn(saved, id) && validShortcut(saved[id]))
        next[id] = saved[id];
    const used = new Set();
    for (const [id] of [...shortcutDefinitions].sort((a,b)=>Number(Object.hasOwn(saved,b[0]))-Number(Object.hasOwn(saved,a[0])))) {
      const k = next[id];
      if (k && used.has(k)) { next[id] = null; continue; }
      if (k) used.add(k);
    }
    return next;
  } catch {
    return { ...shortcutDefaults };
  }
}
let shortcutBindings = readShortcuts(),
  capturingShortcut = null;
const shortcutDialog = $("shortcutDialog");
function shortcutMessage(msg) {
  $("shortcutStatus").textContent = msg;
}
function saveShortcuts() {
  try {
    localStorage.setItem(shortcutStoreKey, JSON.stringify(shortcutBindings));
    return true;
  } catch {
    return false;
  }
}
function shortcutConflict(id, key) {
  return (
    key &&
    shortcutDefinitions.find(
      ([other]) => other !== id && shortcutBindings[other] === key,
    )
  );
}
function renderShortcuts() {
  const list = $("shortcutList");
  list.replaceChildren();
  for (const [id, label, defaultKey] of shortcutDefinitions) {
    const row = document.createElement("div");
    row.className = "shortcutRow";
    const name = document.createElement("span");
    name.textContent = label;
    const key = document.createElement("button");
    key.type = "button";
    key.className = "shortcutKey";
    key.dataset.shortcut = id;
    key.textContent =
      capturingShortcut === id
        ? "Press keys…"
        : shortcutBindings[id] || "Not set";
    key.setAttribute(
      "aria-label",
      `${label}: ${key.textContent}. Change shortcut`,
    );
    key.setAttribute("aria-pressed", String(capturingShortcut === id));
    key.onclick = () => {
      capturingShortcut = id;
      renderShortcuts();
      $("shortcutList").querySelector(`[data-shortcut="${id}"]`).focus();
      shortcutMessage("Press a key or combination. Esc cancels.");
    };
    const reset = document.createElement("button");
    reset.type = "button";
    reset.className = "shortcutReset";
    reset.textContent = "Reset";
    reset.title = `Restore ${defaultKey || "unassigned"}`;
    reset.disabled = shortcutBindings[id] === defaultKey;
    reset.onclick = () => changeShortcut(id, defaultKey);
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "shortcutClear";
    clear.textContent = "×";
    clear.title = "Remove shortcut";
    clear.setAttribute("aria-label", `Remove shortcut for ${label}`);
    clear.disabled = !shortcutBindings[id];
    clear.onclick = () => changeShortcut(id, null);
    row.append(name, key, reset, clear);
    list.append(row);
  }
  // Keep tooltips current after rebinding, including alternate keys.
  for (const [, label, , target] of shortcutDefinitions) {
    if (!target) continue;
    const entries = shortcutDefinitions
      .filter((x) => x[3] === target)
      .map((x) => shortcutBindings[x[0]])
      .filter(Boolean);
    const el = $(target);
    if (el)
      el.title =
        label.replace(" (alternate)", "") +
        (entries.length ? ` (${entries.join(" / ")})` : "");
  }
}
function changeShortcut(id, key) {
  if (!validShortcut(key)) {
    shortcutMessage(
      "That key is reserved by Windows or NStudio, or is not supported. Choose another.",
    );
    return false;
  }
  const conflict = shortcutConflict(id, key);
  if (conflict) {
    shortcutMessage(
      `${key} is already assigned to ${conflict[1]}. Choose another key or clear that shortcut first.`,
    );
    return false;
  }
  shortcutBindings[id] = key;
  capturingShortcut = null;
  const saved = saveShortcuts();
  renderShortcuts();
  shortcutMessage(
    saved
      ? "Shortcut saved."
      : "Changed for this session only: NStudio storage unavailable.",
  );
  return true;
}
function closeShortcutSettings() {
  capturingShortcut = null;
  shortcutDialog.close();
}
$("shortcuts").onclick = () => {
  capturingShortcut = null;
  renderShortcuts();
  shortcutMessage("");
  shortcutDialog.showModal();
};
$("closeShortcuts").onclick = $("doneShortcuts").onclick =
  closeShortcutSettings;
shortcutDialog.addEventListener("close", () => {
  capturingShortcut = null;
});
$("resetShortcuts").onclick = () => {
  shortcutBindings = { ...shortcutDefaults };
  capturingShortcut = null;
  const saved = saveShortcuts();
  renderShortcuts();
  shortcutMessage(
    saved
      ? "Default shortcuts restored."
      : "Defaults restored for this session only.",
  );
};
// The ruler, keyboard and step buttons use the same output frame grid.
function stepTimelineFrame(direction){
  if(!previewClock()||busy)return;
  stopEditorPlayback();
  // Step on the coarser of the output and source grids so every press shows a
  // new picture (a 25 fps source in a 60 fps project otherwise repeats frames).
  const out=Math.max(1,+$('fps').value||sourceRate||30);
  const src=media[0]?.play&&sourceRate>0?sourceRate:out;
  const fps=Math.min(out,src);
  const frame=previewPosition()*fps;
  // The seek slider stores ~6 decimals, so a frame boundary can read back as
  // 60.99996: treat values within 1% of a frame as on that frame.
  const nearest=Math.round(frame),on=Math.abs(frame-nearest)<0.01;
  const next=direction>0?(on?nearest:Math.floor(frame))+1:(on?nearest:Math.ceil(frame))-1;
  $('seek').step='any';
  $('seek').value=clamp(next/fps,0,previewDuration());
  $('seek').oninput();
}
function runShortcut(id) {
  if (typeof window.nstudioQuickAction === "function" && window.nstudioQuickAction(id)) return;
  const def = shortcutDefinitions.find((x) => x[0] === id);
  if (def?.[3]) {
    $(def[3])?.click();
    return;
  }
  if (id === "stopAudio") {
    stopAllAudioPreviews();
    return;
  }
  if (!previewClock()) return;
  if(id==="frameBack"||id==="frameForward")return stepTimelineFrame(id==="frameBack"?-1:1);
  $("seek").value = clamp(previewPosition() + (id==="back"?-1:1), 0, previewDuration());
  $("seek").oninput();
}
document.addEventListener(
  "keydown",
  (e) => {
    if (shortcutDialog.open) {
      if (!capturingShortcut) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === "Escape") {
        capturingShortcut = null;
        renderShortcuts();
        shortcutMessage("Change cancelled.");
        return;
      }
      if (e.repeat || e.isComposing) return;
      const k = shortcutKey(e);
      if (!k) return;
      changeShortcut(capturingShortcut, k);
      return;
    }
    if (
      e.defaultPrevented ||
      busy ||
      e.isComposing ||
      e.target?.isContentEditable ||
      /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || "") ||
      document.querySelector("dialog[open]")
    )
      return;
    const k = shortcutKey(e);
    if (!k) return;
    const id = shortcutDefinitions.find(
      ([id]) => shortcutBindings[id] === k,
    )?.[0];
    if (!id) return;
    // Holding an arrow keeps scrubbing; every other action fires once per press.
    if (e.repeat && !["back", "forward", "frameBack", "frameForward"].includes(id)) {
      e.preventDefault();
      return;
    }
    // Escape still exits browser fullscreen; native button activation and text editing remain accessible.
    if (k === "Esc" && document.fullscreenElement) return;
    // Let Space activate focused controls (buttons, disclosure summaries, links,
    // role=button tracks) outside the timeline instead of toggling playback.
    if (
      k === "Space" &&
      e.target?.closest("button,summary,a,[role=button]") &&
      !e.target.closest(".timeline")
    )
      return;
    e.preventDefault();
    runShortcut(id);
  },
  true,
);
renderShortcuts();
