"use strict";
// v1.0: the secondary video (gameplay) is no longer muted without asking. When it has sound,
// NStudio asks: keep the sound, or mute it. Escape or closing the box mutes it, as before.
// Reopened projects and Swap keep their saved choice and never ask.
(() => {
  const baseLoad = load;
  async function hasSound(file) {
    let input;
    try { input = await openInput(file); return !!(await input.getPrimaryAudioTrack()); }
    catch { return false; }
    finally { input?.dispose(); }
  }
  async function ask(file) {
    if (!(await hasSound(file)) || media[1]?.file !== file) return;
    const keep = await nConfirm("The secondary video has sound. Do you want to keep it, or mute it?", { ok: "Keep the sound", cancel: "Mute it" });
    if (media[1]?.file !== file) return;
    if (keep) { secondarySilent = false; $("mute1").checked = false; showStatus("Secondary video sound is on. Change it any time in the mixer."); }
    else { $("mute1").checked = true; showStatus("Secondary video muted. Unmute it any time in the mixer."); }
    mix(); if (typeof clearFinished === "function") clearFinished(); draw();
  }
  load = async function (n, file, label, options = {}) {
    const ok = await baseLoad(n, file, label, options);
    if (ok && n === 1 && !options.restore && media[1]?.play) ask(file);
    return ok;
  };
})();
