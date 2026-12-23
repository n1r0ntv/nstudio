"use strict";
// v1.0: NStudio's own message boxes instead of the browser's "localhost:8765 says" popups.
// nConfirm(message) -> Promise<boolean>; alert() shows an NStudio notice that never blocks the editor.
(() => {
  const css = document.createElement("style");
  css.textContent = `
#nDialog37{width:min(440px,92vw);padding:0;border:1px solid var(--stroke-2,#343a45);border-radius:14px;background:var(--panel,#171a20);color:var(--text,#e9eef3);box-shadow:0 22px 70px #000b}
#nDialog37::backdrop{background:#06080c88}
#nDialog37 .nd37{display:flex;flex-direction:column;gap:12px;padding:18px 20px 16px}
#nDialog37 .ndHead37{display:flex;align-items:center;gap:9px;font-weight:600;font-size:14px}
#nDialog37 .ndHead37 img{width:22px;height:22px;border-radius:50%}
#nDialog37 .ndText37{margin:0;color:var(--text-2,#c3ccd5);font-size:13.5px;line-height:1.5;white-space:pre-wrap;max-height:50vh;overflow:auto}
#nDialog37 .ndBtns37{display:flex;justify-content:flex-end;gap:8px;margin-top:4px}
#nDialog37 .ndBtns37 button{min-width:92px;min-height:34px;border-radius:8px}
#nDialogOk37{background:var(--blue-2,#51e6d2);color:#04191b;border:0;font-weight:600}
#nDialog37 .ndBtns37 button:focus-visible{outline:2px solid var(--blue-2,#51e6d2);outline-offset:2px}`;
  document.head.append(css);
  const d = document.createElement("dialog");
  d.id = "nDialog37";
  d.innerHTML = '<div class="nd37"><div class="ndHead37"><img src="nstudio-icon-small.png" alt="">NStudio</div><p class="ndText37"></p><div class="ndBtns37"><button type="button" id="nDialogCancel37">Cancel</button><button type="button" id="nDialogOk37">OK</button></div></div>';
  const ready = () => { if (!d.isConnected) document.body.append(d); };
  if (document.body) ready(); else document.addEventListener("DOMContentLoaded", ready);
  const text = d.querySelector(".ndText37"), ok = d.querySelector("#nDialogOk37"), cancel = d.querySelector("#nDialogCancel37");
  const nativeConfirm = window.confirm.bind(window), queue = [];
  let current = null;
  // Automated test browsers keep the native dialogs (their handlers accept them) unless a test asks for these.
  const useNative = () => navigator.webdriver && !window.nstudioForceDialog37;
  function next() {
    if (current || !queue.length) return;
    current = queue.shift(); ready();
    text.textContent = current.message;
    ok.textContent = current.ok; cancel.textContent = current.cancel; cancel.hidden = current.info;
    d.showModal(); ok.focus();
  }
  function finish(value) {
    if (!current) return;
    const done = current; current = null;
    if (d.open) d.close();
    done.resolve(value); next();
  }
  ok.onclick = () => finish(true);
  cancel.onclick = () => finish(false);
  d.addEventListener("cancel", e => { e.preventDefault(); finish(false); });
  window.nConfirm = (message, options = {}) => {
    if (useNative()) return Promise.resolve(nativeConfirm(String(message)));
    return new Promise(resolve => { queue.push({ message: String(message), ok: options.ok || "OK", cancel: options.cancel || "Cancel", info: false, resolve }); next(); });
  };
  window.nAlert = message => new Promise(resolve => { queue.push({ message: String(message), ok: "OK", cancel: "", info: true, resolve }); next(); });
  if (!navigator.webdriver) window.alert = message => { window.nAlert(message); };
  window.nstudioDialog37 = { finish, get open() { return d.open; } };
})();
