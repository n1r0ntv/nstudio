"use strict";
// v1.0: gentle "Support NStudio" popup after every hour of active use.
// Counts only time the editor is visible, never interrupts an export or another dialog,
// and can be turned off for good. The Ko-fi link lives in DONATE_URL.
(() => {
  const DONATE_URL = "https://ko-fi.com/n1r0ntv";
  const HOUR = 3600, KEY = "nstudioDonate37";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const save = s => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };
  const state = Object.assign({ used: 0, off: false }, load());

  const d = document.createElement("dialog");
  d.id = "donate37";
  d.innerHTML = `<div class="don37">
    <div class="donTop37"><img src="nstudio-profile.png" alt=""><span>NStudio</span><button type="button" id="donateX37" class="donX37" aria-label="Close">&times;</button></div>
    <h3>Keep NStudio free</h3>
    <div class="donText37">
      <p>I'm a Kick clipper too. I make NStudio in my free time so clipping is easier for all of us, with no paywalls and no subscriptions.</p>
      <p>If it's saving you time, a tip on Ko-fi helps me keep it free and keep adding features.</p>
    </div>
    <div class="donBtns37">
      <button type="button" id="donateLater37" class="donGhost37">Not now</button>
      <button type="button" id="donateGo37" autofocus>Support on Ko-fi</button>
    </div>
    <label class="donOff37"><input type="checkbox" id="donateOff37"> Don't show this again</label>
    <div class="donSign37">n1r0ntv &middot; Made by a Clipper for a Clipper</div>
  </div>`;
  document.body.append(d);
  const close = () => {
    if ($("donateOff37").checked) state.off = true;
    state.used = 0; save(state);
    if (d.open) d.close();
  };
  $("donateGo37").onclick = () => { window.open(DONATE_URL, "_blank", "noopener"); close(); };
  $("donateLater37").onclick = close;
  $("donateX37").onclick = close;
  d.addEventListener("cancel", e => { e.preventDefault(); close(); });
  d.addEventListener("click", e => { if (e.target === d) close(); });

  const busyNow = () => (typeof busy !== "undefined" && busy) || !!document.querySelector("dialog[open]") || document.fullscreenElement;
  const show = () => { if (!d.open) { $("donateOff37").checked = false; d.showModal(); $("donateGo37").focus({ focusVisible: false }); } };
  const tick = () => {
    if (state.off || document.hidden) return;
    state.used += 15;
    if (state.used >= HOUR && !busyNow()) show();
    save(state);
  };
  setInterval(tick, 15000);
  window.nstudioDonate37 = { url: DONATE_URL, state, tick, show };
})();
