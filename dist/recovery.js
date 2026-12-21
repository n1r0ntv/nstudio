"use strict";
// A separate rolling snapshot never overwrites an explicitly named project.
(() => {
  const key = "recovery/latest",
    status = $("recoveryState"),
    enabled = $("recoveryEnabled");
  let last = "",
    writing = false;
  const names = new WeakMap();
  let next = 0;
  function fingerprint(v) {
    return JSON.stringify(v, (_, x) => {
      if (!(x instanceof Blob)) return x;
      if (!names.has(x)) names.set(x, ++next);
      return names.get(x);
    });
  }
  async function checkpoint() {
    if (
      !enabled.checked ||
      busy ||
      projectOperation ||
      writing ||
      !media[0]?.paused ||
      !validTrim()
    )
      return;
    writing = true;
    try {
      const snap = projectSnapshot();
      snap.recoveryName = $("projectName").value.trim();
      const sig = fingerprint(snap);
      if (last === sig) return;
      await db("put", key, snap);
      last = sig;
      $("recoverLast").disabled = false;
      status.textContent =
        "Recovery saved at " + new Date().toLocaleTimeString();
    } catch {
      status.textContent =
        "Recovery unavailable. Check device storage and save manually.";
    } finally {
      writing = false;
    }
  }
  $("recoverLast").onclick = () => openSavedProject(key);
  enabled.onchange = () => {
    if (enabled.checked) checkpoint();
    else status.textContent = "Paused. Last copy kept.";
  };
  db("count", key)
    .then((n) => {
      $("recoverLast").disabled = !n;
    })
    .catch(() => {
      status.textContent = "Device storage unavailable.";
    });
  setInterval(checkpoint, 45000);
})();
