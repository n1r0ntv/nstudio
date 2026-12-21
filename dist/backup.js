"use strict";
// v1.0: back up every saved project (with its media) to one file, and restore it.
// Also how projects saved in Chrome move into the NStudio app window, which has its own storage:
// open NStudio in Chrome, Back up all projects, then Restore the file in the app.
(() => {
  const MAGIC = "NSTUDIO-BACKUP-1\n";
  const section = $("projects");
  if (!section || typeof db !== "function") return;
  const box = document.createElement("div");
  box.id = "backup37";
  box.innerHTML = '<b>Back up or move projects</b><small>One file with every saved project and its media. Use it to keep a copy, or to move projects to another PC or into the NStudio app.</small>' +
    '<div class="row"><button type="button" id="backupAll37">Back up all projects</button><button type="button" id="backupRestore37">Restore a backup</button></div>' +
    '<input type="file" id="backupFile37" accept=".nstudio-backup" hidden><small id="backupState37" aria-live="polite"></small>';
  section.append(box);
  const say = (t) => { $("backupState37").textContent = t; showStatus(t); };

  // Structured values -> JSON, with files and binary data moved to a list of blobs.
  function encode(value, blobs) {
    if (value instanceof Blob) {
      blobs.push(value);
      return { $b: blobs.length - 1, name: value.name, type: value.type, mod: value.lastModified, file: value instanceof File };
    }
    if (value instanceof ArrayBuffer) { blobs.push(new Blob([value])); return { $ab: blobs.length - 1 }; }
    if (ArrayBuffer.isView(value)) { blobs.push(new Blob([value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength)])); return { $ta: blobs.length - 1, kind: value.constructor.name }; }
    if (value instanceof Date) return { $d: value.getTime() };
    if (value instanceof Map) return { $m: [...value].map(([k, v]) => [encode(k, blobs), encode(v, blobs)]) };
    if (value instanceof Set) return { $s: [...value].map((v) => encode(v, blobs)) };
    if (Array.isArray(value)) return value.map((v) => encode(v, blobs));
    if (value && typeof value === "object") {
      const out = {};
      for (const [k, v] of Object.entries(value)) out[k.startsWith("$") ? "$$" + k : k] = encode(v, blobs);
      return out;
    }
    if (typeof value === "number" && !Number.isFinite(value)) return { $n: String(value) };
    return value === undefined ? { $u: 1 } : value;
  }
  async function decode(value, part) {
    if (Array.isArray(value)) return Promise.all(value.map((v) => decode(v, part)));
    if (!value || typeof value !== "object") return value;
    if ("$b" in value) { const b = part(value.$b); return value.file ? new File([b], value.name || "media", { type: value.type || b.type, lastModified: value.mod || Date.now() }) : b.slice(0, b.size, value.type || ""); }
    if ("$ab" in value) return part(value.$ab).arrayBuffer();
    if ("$ta" in value) { const C = globalThis[value.kind]; const buf = await part(value.$ta).arrayBuffer(); return C?.BYTES_PER_ELEMENT ? new C(buf) : new Uint8Array(buf); }
    if ("$d" in value) return new Date(value.$d);
    if ("$m" in value) return new Map(await Promise.all(value.$m.map(async ([k, v]) => [await decode(k, part), await decode(v, part)])));
    if ("$s" in value) return new Set(await Promise.all(value.$s.map((v) => decode(v, part))));
    if ("$n" in value) return Number(value.$n);
    if ("$u" in value) return undefined;
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k.startsWith("$$") ? k.slice(2) : k] = await decode(v, part);
    return out;
  }

  window.nstudioMakeBackup = async () => {
    const keys = (await db("all")).filter((k) => typeof k === "string");
    const blobs = [], entries = [];
    for (const k of keys) entries.push([k, encode(await db("get", k), blobs)]);
    const settings = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); settings[k] = localStorage.getItem(k); }
    const manifest = new TextEncoder().encode(JSON.stringify({ app: "NStudio", version: window.NSTUDIO_VERSION || "1.0", made: new Date().toISOString(), entries, settings, sizes: blobs.map((b) => b.size) }));
    const len = new Uint8Array(8); new DataView(len.buffer).setBigUint64(0, BigInt(manifest.length));
    return { blob: new Blob([MAGIC, len, manifest, ...blobs], { type: "application/octet-stream" }), projects: keys.filter((k) => k.startsWith("project/")).length, keys: keys.length };
  };

  window.nstudioRestoreBackup = async (file, replace = false) => {
    const head = new TextDecoder().decode(await file.slice(0, MAGIC.length).arrayBuffer());
    if (head !== MAGIC) throw Error("This is not an NStudio backup file.");
    const len = Number(new DataView(await file.slice(MAGIC.length, MAGIC.length + 8).arrayBuffer()).getBigUint64(0));
    const start = MAGIC.length + 8;
    if (!(len > 0) || start + len > file.size) throw Error("This backup file is damaged.");
    const info = JSON.parse(new TextDecoder().decode(await file.slice(start, start + len).arrayBuffer()));
    let pos = start + len;
    const offsets = info.sizes.map((s) => { const o = pos; pos += s; return [o, s]; });
    if (pos > file.size) throw Error("This backup file is incomplete.");
    const part = (i) => file.slice(offsets[i][0], offsets[i][0] + offsets[i][1]);
    const existing = new Set(await db("all"));
    let added = 0, skipped = 0;
    for (const [k, v] of info.entries) {
      if (existing.has(k) && !replace) { skipped++; continue; }
      await db("put", k, await decode(v, part)); added++;
    }
    for (const [k, v] of Object.entries(info.settings || {})) if (replace || localStorage.getItem(k) === null) localStorage.setItem(k, v);
    return { added, skipped, projects: info.entries.filter(([k]) => k.startsWith("project/")).length };
  };

  $("backupAll37").onclick = async () => {
    if (busy || projectOperation) return;
    const task = taskProgress.begin("Backup", "Collecting projects and media…");
    try {
      const { blob, projects } = await window.nstudioMakeBackup();
      if (!projects) { say("There are no saved projects to back up yet."); return; }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "NStudio projects " + new Date().toISOString().slice(0, 10) + ".nstudio-backup";
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      say("Backup saved to your Downloads folder (" + projects + " project" + (projects === 1 ? "" : "s") + ", " + (blob.size / 1e6).toFixed(1) + " MB).");
    } catch (e) { say("Backup failed: " + (e.message || e)); }
    finally { task.end(); }
  };
  $("backupRestore37").onclick = () => { if (!busy && !projectOperation) $("backupFile37").click(); };
  $("backupFile37").onchange = async (e) => {
    const file = e.target.files[0]; e.target.value = "";
    if (!file) return;
    const task = taskProgress.begin("Restore", "Reading the backup…");
    try {
      const keys = new Set(await db("all"));
      let replace = false;
      if ([...keys].some((k) => String(k).startsWith("project/")))
        replace = await nConfirm("If a project in the backup has the same name as one here, replace it? Press Cancel to keep yours and skip those.", { ok: "Replace", cancel: "Keep mine" });
      const r = await window.nstudioRestoreBackup(file, replace);
      if (typeof listProjects === "function") await listProjects();
      say("Restored " + r.projects + " project" + (r.projects === 1 ? "" : "s") + (r.skipped ? " (" + r.skipped + " kept as they were)" : "") + ". Open them from Saved projects.");
    } catch (err) { say(err.message || "Could not restore this backup."); }
    finally { task.end(); }
  };
})();
