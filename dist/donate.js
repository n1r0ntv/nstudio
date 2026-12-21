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
    <div class="donHead37"><span class="heart37">♥</span><div><h3>Thank you for using NStudio</h3><small>Free and open source · made by n1r0ntv</small></div></div>
    <div class="donText37">
      <p>Hey, thank you for taking the time to check this out, it really means a lot. 🙏</p>
      <p>I'm a Kick clipper myself, and I built NStudio to make clipping easier for people like me. It's a free, open-source video editor for clippers and content creators, no paywalls, no subscriptions.</p>
      <p>If you want to donate, feel free, there's absolutely no pressure. Every bit helps keep NStudio free and online and lets me keep adding new features. And if you can't, that's totally fine too, just enjoy the tool.</p>
      <p>Thanks again for being here. 🎬💙</p>
    </div>
    <button type="button" id="donateGo37" class="primary">♥ Donate</button>
    <div class="donRow37">
      <label><input type="checkbox" id="donateOff37"> Don't show this again</label>
      <button type="button" id="donateLater37" class="quietButton">Maybe later</button>
    </div>
  </div>`;
  document.body.append(d);
  const close = () => {
    if ($("donateOff37").checked) state.off = true;
    state.used = 0; save(state);
    if (d.open) d.close();
  };
  $("donateGo37").onclick = () => { window.open(DONATE_URL, "_blank", "noopener"); close(); };
  $("donateLater37").onclick = close;
  d.addEventListener("cancel", e => { e.preventDefault(); close(); });
  d.addEventListener("click", e => { if (e.target === d) close(); });

  const busyNow = () => (typeof busy !== "undefined" && busy) || !!document.querySelector("dialog[open]") || document.fullscreenElement;
  const show = () => { if (!d.open) { $("donateOff37").checked = false; d.showModal(); } };
  const tick = () => {
    if (state.off || document.hidden) return;
    state.used += 15;
    if (state.used >= HOUR && !busyNow()) show();
    save(state);
  };
  setInterval(tick, 15000);
  window.nstudioDonate37 = { url: DONATE_URL, state, tick, show };
})();
