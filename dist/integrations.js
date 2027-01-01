"use strict";
const extPost = async (url, data, raw = false, allowSetup = true, signal, activity = null) => {
  const r = await localImportFetch(
    url,
    {
      method: "POST",
      headers: { "Content-Type": raw ? "video/mp4" : "application/json" },
      body: raw ? data : JSON.stringify(data),
      signal,
    },
    allowSetup, activity,
  );
  if (!r.ok) {
    let msg;
    try {
      msg = String((await r.json()).error||"").replace(/\s*\(Details:[\s\S]*\)\s*$/,""); // show the plain message, keep details in the engine log
    } catch {}
    throw Error(msg || (r.status===409 ? "Another media download is running. Wait for it to finish and retry." : r.status===428 ? "Media tools are not ready. Close NStudio and open it again." : "Local service returned " + r.status));
  }
  return r;
};
let kickBusy = false,
  kickFeedBusy = false,
  kickForceQueued = false,
  kickRenderedKey = "",
  kickList = [];
// Visible channel suggestions work on Safari/iOS, unlike datalist.
const kickFeatured = [["clavicular","Clavicular"],["xqc","xQc"],["asmongold","Asmongold"],["adinross","Adin Ross"],["n3on","N3on"],["lospollostv","LosPollosTV"],["cuffem","Cuffem"],["deenthegreat","DeenTheGreat"],["gymskin","GymSkin"]];
// Kick and Twitch share this page: same search, sorting, cards and import, one list of saved streamers each.
const CLIP_SITES = {
  kick: { name: "Kick", home: "https://kick.com/", first: "clavicular", store: "nstudio-streamers", featured: kickFeatured, link: "https://kick.com/…/clips/…" },
  twitch: { name: "Twitch", home: "https://www.twitch.tv/", first: "xqc", store: "nstudio-streamers-twitch", link: "https://www.twitch.tv/…/clip/…",
    featured: [["xqc","xQc"],["kaicenat","Kai Cenat"],["jynxzi","Jynxzi"],["caseoh_","CaseOh"],["zackrawrr","Asmongold"],["hasanabi","HasanAbi"],["stableronaldo","StableRonaldo"],["loltyler1","Tyler1"],["summit1g","summit1g"]] },
};
let clipSite = "kick";
try { if (localStorage.getItem("nstudio-clip-site") === "twitch") clipSite = "twitch"; } catch {}
const site = () => CLIP_SITES[clipSite];
const siteOf = url => CLIP_SITES[/(^|\.)twitch\.tv$/.test(new URL(url).hostname) ? "twitch" : "kick"];
const siteClips = name => site().home + name + (clipSite === "twitch" ? "/clips?filter=clips&range=7d" : "/clips");
function loadSavedStreamers() {
  kickList = [site().first];
  try {
    const old = JSON.parse(localStorage.getItem(site().store) || "null");
    if (Array.isArray(old) && old.every((x) => typeof x === "string" && /^[\w-]{1,60}$/.test(x))) kickList = old.slice(0, 40);
  } catch {}
}
loadSavedStreamers();
for (const s of Object.values(CLIP_SITES)) s.names = new Map(s.featured);
const kickDirectory = CLIP_SITES.kick.names;
const kickSearchInput = $("kickSlug");
const kickName = () => kickSearchInput.value.trim().replace(/^@/, "").toLowerCase();
const kickSearchKey = value => String(value).toLowerCase().replace(/[^a-z0-9]/g, "");
function selectKickStreamer(slug) {
  if(kickName()!==slug){kickRequestEpoch++;kickRenderedKey="";$("kickCards").replaceChildren();}
  kickSearchInput.value = slug;
  kickSaved(); renderKickSuggestions();
  kickSearchInput.blur();
  restartKickFeed(true);
}
function renderKickSuggestions() {
  const q = kickSearchKey(kickName());
  const known = site().names, names = new Map([...known, ...kickList.filter(x=>!known.has(x)).map(x=>[x,x])]);
  const rank = ([slug,label]) => { const a=kickSearchKey(slug), b=kickSearchKey(label); return a===q?0:a.startsWith(q)||b.startsWith(q)?1:a.includes(q)||b.includes(q)?2:3; };
  const matches = [...names].filter(x=>!q||rank(x)<3).sort((a,b)=>rank(a)-rank(b)).slice(0,8);
  const make = ([slug,label]) => { const b=document.createElement("button"); b.type="button";b.textContent=label;b.title="Search @"+slug;b.dataset.slug=slug;b.setAttribute("aria-label","Search clips from "+label);b.onclick=()=>selectKickStreamer(slug);return b; };
  $("kickQuickPicks").replaceChildren(...site().featured.map(make));
  $("kickSuggestionButtons").replaceChildren(...matches.map(make));
  $("kickSuggestionHint").textContent=matches.length ? "Tap a suggestion to search its clips." : "No saved or suggested match. Search any "+site().name+" username above.";
  $("kickSearch").disabled=!kickValid();
}
window.addEventListener("DOMContentLoaded", () => {
  for (const opt of $("bannerPreset").options) if(opt.value&&!kickDirectory.has(opt.value))kickDirectory.set(opt.value,opt.text.split(" · @")[0]);
  renderKickSuggestions();
});
kickSearchInput.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.isComposing && kickValid()) {e.preventDefault();selectKickStreamer(kickName());}
});
$("kickSearch").onclick=()=>{if(kickValid())selectKickStreamer(kickName());};
$("bufferCaptions").addEventListener("input", refreshPublishUI);
const kickValid = () => /^[a-z0-9_-]{1,60}$/.test(kickName());
function kickSaved() {
  const sel = $("kickSaved");
  sel.replaceChildren(
    new Option("Choose saved streamer", ""),
    ...kickList.map((x) => new Option(x, x)),
  );
  sel.value = kickName();
  renderKickSuggestions();
  try {
    localStorage.setItem(site().store, JSON.stringify(kickList));
  } catch {}
}
kickSaved();
$("kickSaved").onchange = () => {
  if ($("kickSaved").value) {
    selectKickStreamer($("kickSaved").value);
  }
};
$("kickAdd").onclick = () => {
  if (!kickValid())
    return ($("kickStatus").textContent = "Enter a valid channel name.");
  if (!kickList.includes(kickName()) && kickList.length < 40)
    kickList.push(kickName());
  kickSaved();
};
$("kickRemove").onclick = () => {
  kickList = kickList.filter((x) => x !== kickName());
  kickSaved();
};
function paintClipSite() {
  for (const b of document.querySelectorAll("#clipSites button")) { const on = b.dataset.site === clipSite; b.classList.toggle("active", on); b.setAttribute("aria-pressed", String(on)); }
  kickSearchInput.placeholder = "Search " + site().name + " username";
  $("kickOpen").textContent = "Open on " + site().name;
  $("kickOpen").href = siteClips(kickName() || site().first);
  $("kickLink").placeholder = site().link;
  $("kickLinkName").textContent = site().name;
}
function setClipSite(next) {
  if (!CLIP_SITES[next] || next === clipSite) return;
  site().last = kickName();
  clipSite = next;
  try { localStorage.setItem("nstudio-clip-site", next); } catch {}
  loadSavedStreamers();
  if ($("kickClipSearch")) $("kickClipSearch").value = "";
  $("kickLink").value = "";
  kickSearchInput.value = site().last || site().first;
  kickLastSelection = ""; kickRenderedKey = ""; $("kickCards").replaceChildren();
  kickSaved(); paintClipSite();
  restartKickFeed(false);
}
for (const b of document.querySelectorAll("#clipSites button")) b.onclick = () => setClipSite(b.dataset.site);
if (clipSite !== "kick") { kickSearchInput.value = site().first; kickSaved(); }
paintClipSite();
function resetKick() {
  if($("kickClipSearch"))$("kickClipSearch").value="";
  kickRequestEpoch++;
  kickQueued = kickForceQueued = false;
  kickSearchInput.value = site().first;
  kickSaved();
  $("kickOpen").href = siteClips(site().first);
  kickLimit = 30;
  kickRenderedKey = "";
  $("kickMore").hidden = true;
  $("kickPeriod").value = "all";
  $("kickSort").value = "date";
  $("kickAuto").checked = false;
  $("kickLink").value = "";
  $("kickStatus").textContent = "";
  $("kickCards").replaceChildren();
}
function kickUrl(url) {
  try {
    const u = new URL(url);
    if (/(^|\.)twitch\.tv$/.test(u.hostname)) {
      const [who, clip, id, more] = u.pathname.split("/").filter(Boolean), ok = v => /^[\w-]{4,120}$/.test(v || "");
      if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
      if (u.hostname === "clips.twitch.tv") return !clip && ok(who) ? "https://clips.twitch.tv/" + who : null;
      return ["twitch.tv", "www.twitch.tv", "m.twitch.tv"].includes(u.hostname) && clip === "clip" && !more && /^\w{1,30}$/.test(who) && ok(id) ? "https://www.twitch.tv/" + who.toLowerCase() + "/clip/" + id : null;
    }
    if (
      u.protocol !== "https:" ||
      !["kick.com", "www.kick.com"].includes(u.hostname) ||
      u.username ||
      u.password ||
      u.port
    )
      return null;
    const path = u.pathname.split("/").filter(Boolean);
    const id =
      path.length === 3 && path[1] === "clips"
        ? path[2]
        : path.length === 1
          ? u.searchParams.get("clip")
          : null;
    return /^[\w-]{1,60}$/.test(path[0] || "") &&
      /^clip_[\w-]{1,95}$/.test(id || "")
      ? "https://kick.com/" + path[0].toLowerCase() + "/clips/" + id
      : null;
  } catch {
    return null;
  }
}
const CLIP_LIMIT = 256 * 1024 * 1024; // same as MAX_CLIP in integrations.py
let kickChoice = null;
let kickRecent = null;
const pcKickMedia = new Map(), pcKickAlternates=new Map();
async function refreshKickMedia(url,signal){
 const [,slug,,id]=new URL(url).pathname.split('/');
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000);
 const cancel=()=>ctrl.abort();signal?.addEventListener('abort',cancel,{once:true});
 try{
  const res=await fetch('https://kick.com/api/v2/clips/'+id,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:ctrl.signal});
  if(!res.ok)throw Error('Metadata HTTP '+res.status);
  return kickDetail(await res.json(),id,slug);
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
}
// Kick can refuse the single-clip lookup for a pasted link while its channel clip list still works.
async function kickMediaFromChannel(url,signal){
 const slug=new URL(url).pathname.split('/')[1];
 for(const [sort,period] of [['date','all'],['view','month'],['view','all']]){
  signal?.throwIfAborted();
  try{await pcKickFeed({slug,sort,period,limit:100},false);}catch{}
  signal?.throwIfAborted();
  const found=pcKickAlternates.get(url)||[pcKickMedia.get(url)].filter(Boolean);
  if(found.length)return found;
 }
 return [];
}
// Independent browser transfer for public provider media when the Windows path fails.
async function browserKickTransfer(sources, task, signal){
 let last;
 for(const src of [...new Set(sources)].slice(0,2)){
  signal?.throwIfAborted();
  try{return await new Promise((resolve,reject)=>{
   let worker,settled=false,timer;
   const abort=()=>finish(null,new Error('Import cancelled.'));
   function finish(bytes,error){if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);worker?.terminate();error?reject(error):resolve(bytes instanceof Blob?bytes:new Blob([bytes],{type:'video/mp4'}));}
   try{worker=new Worker('kick-remux.js?v=27',{type:'module'});}
   catch(e){finish(null,e);return;}
   timer=setTimeout(()=>finish(null,Error('NStudio media transfer timed out.')),70000);
   signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted){abort();return;}
   worker.onmessage=({data})=>{if(data.status){task?.update(data.status);return;}if(data.error||!data.bytes)finish(null,Error(data.error||'No video came back.'));else finish(data.bytes);};
   worker.onerror=()=>finish(null,Error('NStudio media helper could not load.'));
   task?.update('Trying another way to get the clip…');worker.postMessage({src});
  });}catch(e){signal?.throwIfAborted();last=e;}
 }
 throw last||Error('No public playback link for this clip.');
}
// The PC fetches the clip before it answers, so ask it how far it is.
async function withClipProgress(task,work){
 let over=false;
 const timer=setInterval(async()=>{
  try{const {done,total}=await (await fetch('/api/kick/progress',{cache:'no-store'})).json();
   if(!over&&total>0)task?.update(done<total?'Downloading clip from Kick · '+Math.floor(done/total*100)+'%':'Preparing MP4…',done,total);}catch{}
 },500);
 try{return await work;}finally{over=true;clearInterval(timer);}
}
async function recentKickFile(url, task, signal) {
  if (kickRecent?.url === url && Date.now() - kickRecent.time < 300000)
    return kickRecent.file;
  kickRecent = null;
  const twitch = siteOf(url) === CLIP_SITES.twitch;
  task?.update(twitch ? "Getting the clip from Twitch…" : "Fetching public Kick media · preparing MP4…");
  let sources=pcKickAlternates.get(url)||[pcKickMedia.get(url)].filter(Boolean);
  if(!twitch&&!sources.length){try{sources=await refreshKickMedia(url,signal)}catch{}signal?.throwIfAborted();}
  if(!twitch&&!sources.length){task?.update('Looking for the clip on the channel…');sources=await kickMediaFromChannel(url,signal);}
  let blob;
  const request=rows=>extPost('/api/kick/import',{url,permission:true,media_url:rows[0]||null,media_urls:rows},false,true,signal,task);
  if(twitch)blob=await taskProgress.blob(await extPost('/api/twitch/import',{url,permission:true},false,true,signal,task),task,'Downloading clip',CLIP_LIMIT,signal);
  else try{const response=await withClipProgress(task,request(sources));blob=await taskProgress.blob(response,task,'Loading clip',CLIP_LIMIT,signal);}catch(first){
    signal?.throwIfAborted();let fresh=[];try{fresh=await refreshKickMedia(url,signal)}catch{}signal?.throwIfAborted();
    const candidates=[...new Set([...fresh,...sources])];
    try{blob=await browserKickTransfer(candidates,task,signal)}catch(second){signal?.throwIfAborted();throw Error(first.message+' | Second try: '+second.message);}
  }
  if (
    !blob.size ||
    blob.size > CLIP_LIMIT ||
    /text\/|json/.test(blob.type)
  )
    throw Error("Invalid clip file.");
  const file = new File([blob], (twitch ? "twitch-" : "kick-") + url.split("/").pop() + ".mp4", {
    type: "video/mp4",
  });
  if (file.size <= 64 * 1024 ** 2) {
    kickRecent = { url, file, time: Date.now() };
    setTimeout(() => {
      if (kickRecent?.url === url && Date.now() - kickRecent.time >= 300000)
        kickRecent = null;
    }, 300500);
  }
  return file;
}
const kickDialog = $("kickTargetDialog");
function syncKickChoice() {
  const allowed = !kickBusy && !busy;
  $("kickTargetMain").disabled = !allowed;
  $("kickTargetBoth").disabled = !allowed;
  $("kickTargetBothNote").textContent = "Add the same clip to Main and Secondary, replacing both existing tracks. Secondary audio starts muted.";
  $("kickTargetSecondary").disabled = !allowed || !media[0];
  $("kickTargetMainNote").textContent = media[0]
    ? "Replace the main video; keep the secondary track."
    : "Set the main video and clip duration.";
  $("kickTargetSecondaryNote").textContent = !media[0]
    ? "Add a main video first."
    : media[1]
      ? "Replace the secondary track; keep the main video and trim."
      : "Add below the main video (silent by default).";
}
function chooseKick(url, title = "Clip", prepared = null) {
  url = kickUrl(url);
  if (!url)
    return ($("kickStatus").textContent = "Paste a valid Kick or Twitch clip link.");
  if (kickBusy || busy || kickDialog.open) return showStatus("Finish the current task first.");
  kickChoice = { url, title, prepared };
  kickDialog.returnValue = "cancel";
  $("kickTargetName").textContent = title;
  syncKickChoice();
  kickDialog.showModal();
}
function finishKickChoice(target) {
  const choice=kickChoice;
  if(!choice)return;
  const destinations={main:0,secondary:1,both:2};
  if(Object.prototype.hasOwnProperty.call(destinations,target)){
    const slot=destinations[target];
    if(slot===1&&!media[0]){syncKickChoice();return;}
    if(kickBusy||busy)return;
    kickChoice=null;
    kickDialog.close("cancel");
    importKick(choice.url,false,slot,choice.title,choice.prepared);
  }else{kickChoice=null;kickDialog.close("cancel");}
}
// Do not rely on implicit form submission: on touch/keyboard it may select
// the first submit button rather than the destination that was tapped.
for(const [id,slot] of [["kickTargetMain","main"],["kickTargetSecondary","secondary"],["kickTargetBoth","both"],["kickTargetCancel","cancel"]]){
  $(id).onclick=e=>{e.preventDefault();finishKickChoice(slot);};
}
kickDialog.querySelector("form").addEventListener("submit",e=>e.preventDefault());
kickDialog.addEventListener("close",()=>{if(!kickDialog.open)kickChoice=null;});
async function importKick(
  url,
  download = false,
  target = 0,
  title = "Clip",
  prepared = null,
) {
  url = kickUrl(url);
  if (!url)
    return ($("kickStatus").textContent = "Paste a valid Kick or Twitch clip link.");
  if (kickBusy || busy) return showStatus("Finish the current task first.");
  if(!download && ![0,1,2].includes(target))return showStatus("Choose Main, Secondary or Both explicitly.");
  if (!download && target === 1 && !media[0])
    return ($("kickStatus").textContent = "Choose the main video first.");
  const snapshot = libraryImportSnapshot();
  kickBusy = true;
  const controller = new AbortController();
  let timedOut=false;const deadline=setTimeout(()=>{timedOut=true;controller.abort()},390000);
  const task = taskProgress.begin(title, "Requesting clip from " + siteOf(url).name + "…", {cancel: () => controller.abort(), cancelLabel: "Cancel import"});
  $("kickImportStatus").textContent = download
    ? "Downloading clip…"
    : "Importing into " + libraryDestinationName(target) + "…";
  let file,downloadLink,failedMessage;
  try {
    file = prepared || await recentKickFile(url, task, controller.signal);
    controller.signal.throwIfAborted();
    task.cancellation(null);
    task.update(download ? "Preparing download…" : "Opening clip in editor…");
    if (download) {
      const a = document.createElement("a");
      const href = URL.createObjectURL(file);
      a.href = href;
      a.download = file.name;
      document.body.append(a); a.click(); a.remove();
      downloadLink=a; a.textContent="Save MP4 again";
      setTimeout(() => { URL.revokeObjectURL(href); a.remove(); }, 120000);
    } else {
      await placeLibraryMedia(target,file,title,{gesture:!!prepared,onStage:n=>{$("kickImportStatus").textContent="Opening "+libraryDestinationName(n)+"…";}},snapshot);
      openClipInspector(target===2?0:target);
      showStatus(
        siteOf(url).name + " clip added as " + libraryDestinationName(target) + ".",
      );
    }
    $("kickImportStatus").textContent = download
      ? "Download ready."
      : "Clip added as " + libraryDestinationName(target) + ".";
    if(downloadLink)$("kickImportStatus").append(" ",downloadLink);
  } catch (e) {
    const message = timedOut ? "Clip request timed out. Retry or check the media tools." : controller.signal.aborted ? "Clip import cancelled." : e.message;
    $("kickImportStatus").textContent = message;
    if(file&&!download&&snapshot.media.every((m,i)=>m===media[i])){
      const retry=document.createElement("button");
      retry.textContent="Retry edit";
      retry.onclick=()=>importKick(url,false,target,title,file);
      $("kickImportStatus").append(retry);
    }
    if(!file&&!controller.signal.aborted){const retry=document.createElement("button");retry.type="button";retry.textContent="Retry";retry.onclick=()=>importKick(url,download,target,title);$("kickImportStatus").append(retry);}
    showStatus(message);
    if(timedOut||!controller.signal.aborted)failedMessage=message;
  } finally {
    clearTimeout(deadline);task.end();
    kickBusy = false;
    if(failedMessage){
      const dlg=document.createElement("dialog"),heading=document.createElement("h3"),msg=document.createElement("p"),retry=document.createElement("button"),close=document.createElement("button");
      heading.textContent=siteOf(url).name+" clip could not be opened";msg.textContent=failedMessage;retry.textContent="Retry";close.textContent="Close";
      retry.onclick=()=>{dlg.close();importKick(url,download,target,title,snapshot.media.every((m,i)=>m===media[i])?file:null)};close.onclick=()=>dlg.close();dlg.onclose=()=>dlg.remove();dlg.className='kickWatchDialog';
      const copy=document.createElement('button');copy.textContent='Copy error';copy.onclick=async()=>{try{await navigator.clipboard.writeText(failedMessage);copy.textContent='Copied';}catch{const t=document.createElement('textarea');t.value=failedMessage;dlg.append(t);t.select();}};
      const update=document.createElement('button');update.textContent='Update importer';update.onclick=()=>{dlg.close();$('kickUpdateImporter').click();};
      const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Open on '+siteOf(url).name;
      const actions=document.createElement('div');actions.className='row';actions.append(retry,update,copy,link,close);
      dlg.append(heading,msg,actions);document.body.append(dlg);dlg.showModal();
    }
  }
}
function kickThumb(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password && !u.port
      ? u.href
      : null;
  } catch {
    return null;
  }
}
function kickDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  const n = Math.floor(seconds);
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
}
function kickCard(clip) {
  return buildKickBrowserCard(clip);
}
let publicFeed;
async function pcKickFeed(params,allowSetup){
 if(params.site==="twitch"){
  const rows=await(await extPost('/api/twitch/feed',params,false,allowSetup)).json();
  return {json:async()=>rows,more:rows.length>=params.limit};
 }
 // Keep the Windows importer as a fallback when the browser cannot reach Kick.
 try{
  publicFeed??=makeKickFeed(async (path,version="v2")=>{
   const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),18000);
   try{
    const response=await fetch((version==='v1'?'https://web.kick.com/api/v1/':'https://kick.com/api/v2/')+path,{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:controller.signal});
    if(!response.ok)throw Error('Kick returned '+response.status);
    return await response.json();
   }finally{clearTimeout(timeout)}
  },(url,src,sources)=>{if(pcKickMedia.size>=400){const old=pcKickMedia.keys().next().value;pcKickMedia.delete(old);pcKickAlternates.delete(old)}pcKickMedia.set(url,src);pcKickAlternates.set(url,sources||[src])});
  const result=await publicFeed.feed(params);
  if(params.sort==="date"&&result.legacy&&!((await result.json()).length))throw Error("The newest-first clip list came back empty.");
  return result;
 }catch(error){
  const response=await extPost('/api/kick/feed',params,false,allowSetup);
  const rows=await response.json();
  if(!Array.isArray(rows)||!rows.length)throw error;
  return {json:async()=>rows,more:rows.length>=params.limit,importer:true};
 }
}
let kickRequestEpoch=0;
let kickLastSelection="",kickLimit = 30,
  kickQueued = false;
async function refreshKick(allowSetup = true, force = false) {
  if (!kickValid())
    return ($("kickStatus").textContent = "Enter a valid channel name.");
  if (kickFeedBusy) {
    kickQueued = true;
    kickForceQueued ||= force;
    return;
  }
  const slug = kickName(),
    sort = $("kickSort").value,
    period = $("kickPeriod").value,
    limit = kickLimit;
  kickFeedBusy = true;
  $("kickMore").disabled = true;
  $("kickRefresh").disabled = true;
  $("kickUpdateImporter").disabled = true;
  $("kickOpen").href = siteClips(slug);
  $("kickStatus").textContent = "Loading clips…";
  const epoch=kickRequestEpoch;
  const where=clipSite,current=()=>where===clipSite&&epoch===kickRequestEpoch&&slug===kickName()&&sort===$("kickSort").value&&period===$("kickPeriod").value&&limit===kickLimit;
  const selection=JSON.stringify([where,slug,sort,period]);
  if(kickLastSelection!==selection){
    $("kickCards").replaceChildren();kickRenderedKey="";kickLastSelection=selection;
  }
  try {
    const params={site:where,slug,sort,period,limit,force,onFallback:()=>{
      if(current())$("kickStatus").textContent="Checking compatible Kick feed for @"+slug+"…";
    }};
    const feedResponse=await pcKickFeed(params,allowSetup);
    const rows=await feedResponse.json();
    if(!current())return;
    const metric = sort === "view" ? "view_count" : "timestamp";
    const sorted = Array.isArray(rows)
      ? rows
          .filter((x) => x && typeof x === "object")
          .sort(
            (a, b) =>
              (Number.isFinite(b[metric]) ? b[metric] : -1) -
              (Number.isFinite(a[metric]) ? a[metric] : -1),
          )
      : [];
    const seen = new Set();
    const cards = [];
    for (const row of sorted) {
      const url = kickUrl(row.url);
      if (!url || seen.has(url.toLowerCase())) continue;
      seen.add(url.toLowerCase());
      if(typeof row.media_url==="string")pcKickMedia.set(url,row.media_url);
      const card = kickCard(row);
      if (card) cards.push(card);
      if (cards.length >= limit) break;
    }
    const key=JSON.stringify([selection,limit,sorted.map(x=>[x.url,x.title,x.timestamp,x.view_count,x.thumbnail,x.duration,x.category,x.channel_name,x.avatar])]);
    const status=$("kickStatus");
    if(!cards.length){
      $("kickMore").hidden=true;
      $("kickCards").replaceChildren();kickRenderedKey="";
      status.textContent=site().name+" has no public clips for @"+slug+" in this period."+
        (period==="all"?" Check the spelling, or try Open on "+site().name+".":" Try All time.");
      return;
    }
    if(key!==kickRenderedKey){$("kickCards").replaceChildren(...cards);kickRenderedKey=key}
    $("kickMore").hidden=limit>=150||feedResponse.more===false;
    const order=sort==="date"?"Newest first":"Most viewed";
    status.textContent=cards.length+" clips · @"+slug+" · "+order+" · "+new Date().toLocaleTimeString()+
      (feedResponse.partial?" · Some pages could not be verified. Refresh to retry.":"");
  } catch(e) {
    if(current())$("kickStatus").textContent=e.message+($("kickCards").childElementCount?" Showing previous results (not refreshed).":"");
  } finally {
    kickFeedBusy = false;
    $("kickMore").disabled = false;
    $("kickRefresh").disabled = false;
    $("kickUpdateImporter").disabled = false;
    if (kickQueued) {
      const queuedForce = kickForceQueued;
      kickQueued = kickForceQueued = false;
      refreshKick(false, queuedForce);
    }
  }
}
function restartKickFeed(force = true) {
  kickRequestEpoch++;
  kickLimit = 30;
  $("kickMore").hidden = true;
  refreshKick(true, force === true);
}
$("kickSort").onchange = $("kickPeriod").onchange = () => restartKickFeed();
$("kickMore").onclick = () => {
  kickLimit = { 30: 60, 60: 100, 100: 150 }[kickLimit] || 150;
  refreshKick();
};
$("kickRefresh").onclick = () => restartKickFeed(true);
$("kickUpdateImporter").onclick = async () => {
  if (kickBusy || kickFeedBusy) return;
  if (!await nConfirm("Install or update the free media importer (yt-dlp and FFmpeg if needed) from PyPI? This is a one-time setup on this PC.")) return;
  kickFeedBusy = true;
  $("kickUpdateImporter").disabled = true;
  $("kickStatus").textContent = "Updating media importer… This can take a few minutes on first setup.";
  try {
    const r = await fetch('/api/importer/setup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({consent:true,update:true})});
    if (!r.ok) {let detail;try{detail=(await r.json()).error}catch{}throw Error(detail||'Media tools update failed. Close NStudio and open it again.');}
    $("kickStatus").textContent = "Media importer updated.";
  } catch(e) { $("kickStatus").textContent=e.message; }
  finally {kickFeedBusy=false; $("kickUpdateImporter").disabled=false;}
};
$("kickImport").onclick = () => chooseKick($("kickLink").value);
$("kickSlug").oninput = () => {
  kickRequestEpoch++;
  kickQueued = kickForceQueued = false;
  renderKickSuggestions();
  kickLimit = 30;
  kickRenderedKey = "";
  $("kickCards").replaceChildren();
  $("kickStatus").textContent = "Tap Search clips or choose a suggested streamer.";
  $("kickMore").hidden = true;
  if (kickValid())
    $("kickOpen").href = siteClips(kickName());
};
$("kickAuto").onchange = () => {
  if ($("kickAuto").checked) refreshKick(false, true);
};
setInterval(() => {
  if (
    $("kickAuto").checked &&
    !document.hidden &&
    !$("streamers").hidden &&
    !kickBusy && !kickFeedBusy
  )
    refreshKick(false, true);
}, 180000);
let bufferChannels = [],
  bufferBusy = false;
const platformLabel = (c) =>
  ({
    youtube: "YouTube Shorts",
    instagram: "Instagram Reels",
    tiktok: "TikTok",
    twitter: "X",
  })[String(c.service).toLowerCase()] || c.service;
// X counts every link as 23 characters and emoji or CJK characters as 2.
const X_FREE_LIMIT = 280;
function xPostLength(text) {
  const plain = String(text || "").replace(/https?:\/\/\S+/g, "x".repeat(23));
  let n = 0;
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(plain))
    n += /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(segment)
      ? 2
      : Array.from(segment).reduce((s, c) => s + (c.codePointAt(0) > 0x10ff && !/[\u2000-\u200d\u2010-\u201f\u2032-\u2037]/.test(c) ? 2 : 1), 0);
  return n;
}
function autoShortTitle() {
  const custom = $("bufferTitle").value.trim();
  const override = [...document.querySelectorAll(".channelCaption")]
    .find((f) =>
      bufferChannels.some(
        (c) =>
          c.id === f.dataset.channel &&
          String(c.service).toLowerCase() === "youtube",
      ),
    )
    ?.value.trim();
  const caption = (override || $("desc").value.trim()).split(/\r?\n/)[0];
  const clean = (x) =>
    Array.from(x.replace(/[<>]/g, "").replace(/\s+/g, " ").trim())
      .slice(0, 100)
      .join("");
  return (
    clean(custom) || clean(caption || "") || "New Short"
  );
}
function refreshPublishUI() {
  const checked = [...document.querySelectorAll(".bufferChannel:checked")];
  const services = new Set(
    bufferChannels
      .filter((c) => checked.some((x) => x.value === c.id))
      .map((c) => String(c.service).toLowerCase()),
  );
  for (const el of document.querySelectorAll("[data-platform]"))
    el.hidden = !el.dataset.platform.split(",").some((x) => x === (window.nstudioPublishDrafts?.active() || $("site").value.toLowerCase()));
  for (const el of document.querySelectorAll("#bufferCaptions label"))
    el.hidden = !checked.some(
      (x) => x.value === el.querySelector("textarea")?.dataset.channel,
    );
  $("bufferSend").disabled = bufferBusy || !finishedFile || !checked.length;
  $("bufferSend").textContent =
    {
      shareNow: "Publish now",
      customScheduled: "Schedule posts",
    }[$("bufferMode").value] || "Send to Buffer";
  $("bufferTitlePreview").textContent =
    "YouTube Shorts title: " + autoShortTitle();
  $("ready").disabled = bufferBusy;
}
function bufferRender() {
  const node = $("bufferChannels"),
    prior = new Set(
      [...node.querySelectorAll(".bufferChannel:checked")].map((x) => x.value),
    );
  node.replaceChildren();
  $("bufferAccountList").replaceChildren();
  for (const c of bufferChannels) {
    const l = document.createElement("label"),
      input = document.createElement("input");
    input.type = "checkbox";
    input.value = c.id;
    input.className = "bufferChannel";
    input.checked = prior.has(c.id);
    input.onchange = refreshPublishUI;
    const span = document.createElement("span");
    span.textContent =
      platformLabel(c) +
      " · " +
      (c.displayName || c.name) +
      (c.isQueuePaused ? " (queue paused)" : "");
    l.append(input, span);
    node.append(l);
    const info = document.createElement("p");
    info.textContent = platformLabel(c) + " · " + (c.displayName || c.name);
    $("bufferAccountList").append(info);
  }
  if (!bufferChannels.length) {
    node.textContent = "Connect your accounts in Buffer settings.";
    $("bufferAccountList").textContent = "No connected publishing channels.";
  }
  $("publishConnection").textContent = bufferChannels.length
    ? "Buffer connected · " + bufferChannels.length + " channels"
    : "Buffer not connected";
  renderBufferManage();
  refreshPublishUI();
}
function resetBufferForm() {
  window.nstudioPublishDrafts?.reset();
  $("bufferMode").value = "shareNow";
  $("bufferDate").value = "";
  $("bufferDateBox").hidden = true;
  $("bufferKids").checked = false;
  $("bufferFeed").checked = true;
  $("bufferFirstComment").value = "";
  $("bufferCover").value = "";
  document.querySelectorAll(".channelCaption").forEach((x) => (x.value = ""));
  $("bufferTitle").value = "";
  $("bufferResults").replaceChildren();
  $("bufferPublishStatus").textContent = "";
  document
    .querySelectorAll(".bufferChannel")
    .forEach((x) => (x.checked = false));
  refreshPublishUI();
}
function resetVideoPublish() {
  resetBufferForm();
  for (const id of ["title", "desc", "tags"]) $(id).value = "";
  $("site").value = window.nstudioPublishDrafts?.active() ? {tiktok:"TikTok",instagram:"Instagram",youtube:"YouTube",twitter:"X"}[window.nstudioPublishDrafts.active()] : "TikTok";
  updatePost();
}
$("bufferMode").onchange = () => {
  $("bufferDateBox").hidden = $("bufferMode").value !== "customScheduled";
  refreshPublishUI();
};
$("bufferTitle").oninput = () => updatePost();
$("openBufferSettings").onclick = () => tab("bufferSettings");
$("openPublish").onclick = () => tab("publish");
// The API supplies no verified expiry instant; count down to the start of
// the user's entered date in their local timezone, not a guessed UTC deadline.
let bufferExpiryDate = null;
function expiryCountdown(date, now = new Date()) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date))
    return null;
  const [y, m, d] = date.split("-").map(Number),
    target = new Date(y, m - 1, d);
  if (
    target.getFullYear() !== y ||
    target.getMonth() !== m - 1 ||
    target.getDate() !== d
  )
    return null;
  const next = new Date(y, m - 1, d + 1);
  if (now >= next) return { state: "expired", label: "Expiration date passed" };
  if (now >= target)
    return { state: "today", label: "Expires today · exact time unknown" };
  let seconds = Math.ceil((target - now) / 1000);
  const days = Math.floor(seconds / 86400);
  seconds %= 86400;
  const hours = Math.floor(seconds / 3600);
  seconds %= 3600;
  const minutes = Math.floor(seconds / 60);
  seconds %= 60;
  const pad = (n) => String(n).padStart(2, "0");
  return {
    state: days < 7 ? "soon" : "normal",
    label:
      days +
      "d " +
      pad(hours) +
      "h " +
      pad(minutes) +
      "m " +
      pad(seconds) +
      "s left",
  };
}
function updateBufferCountdown(now = new Date()) {
  const node = $("bufferCountdown"),
    status = expiryCountdown(bufferExpiryDate, now);
  node.hidden = !status;
  node.textContent = status?.label || "";
  node.dataset.state = status?.state || "";
  if (bufferExpiryDate && status) {
    const formatted = new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(bufferExpiryDate + "T00:00:00Z"));
    $("bufferExpiryStatus").textContent =
      (status.state === "expired"
        ? "Expiration date passed: "
        : status.state === "today"
          ? "Expires today: "
          : "Expires ") + formatted;
  }
}
setInterval(updateBufferCountdown, 1000);
document.addEventListener("visibilitychange", () => updateBufferCountdown());
function applyBufferSession(result) {
  const expiry = result.expires_on;
  const verified=Boolean(result.connected);
  $("bufferSetup").hidden=verified;$("bufferSetupActions").hidden=verified;
  $("bufferRemember").dataset.connected=String(verified);
  $("bufferConnection").textContent = result.connected
    ? "Buffer key connected" + (result.saved ? " · Saved on this PC" : "")
    : result.saved
      ? "Saved Buffer key · Not connected"
      : "Buffer not connected";
  bufferExpiryDate =
    (result.connected || result.saved) && expiryCountdown(expiry)
      ? expiry
      : null;
  if (bufferExpiryDate) {
    $("bufferExpiry").value = bufferExpiryDate;
  } else {
    $("bufferExpiryStatus").textContent =
      result.connected || result.saved ? "Expiration date not set" : "";
  }
  updateBufferCountdown();
  bufferChannels = Array.isArray(result.channels) ? result.channels : [];
  $("bufferStatus").textContent =
    (result.message ||
      (result.connected ? "Buffer connected." : "Buffer not connected.")) +
    (result.connected
      ? " " + bufferChannels.length + " eligible channels."
      : "");
  $("bufferRetry").disabled = !result.saved;
  $("bufferRemember").checked = !!result.saved || !result.connected;
  $("bufferKey").value = "";
}
function bufferConnectionBusy(value) {
  bufferBusy = value;
  for (const id of [
    "bufferConnect",
    "bufferDisconnect",
    "bufferKey",
    "bufferRemember",
    "bufferExpiry",
  ])
    $(id).disabled = value;
  if (value) {
    $("bufferRetry").disabled = true;
    $("bufferSend").disabled = true;
  }
}
$("bufferConnect").onclick = async () => {
  if (bufferBusy || bufferListBusy) return;
  const key = $("bufferKey").value.trim();
  if (!key) return ($("bufferStatus").textContent = "Enter your API key.");
  bufferConnectionBusy(true);
  $("bufferStatus").textContent = "Validating Buffer key…";
  try {
    applyBufferSession(
      await (
        await extPost("/api/buffer/connect", {
          key,
          remember: $("bufferRemember").checked,
          expires_on: $("bufferExpiry").value || null,
        })
      ).json(),
    );
  } catch (e) {
    $("bufferStatus").textContent = e.message;
    $("bufferRetry").disabled = false;
  } finally {
    bufferConnectionBusy(false);
    bufferRender();
  }
};
$("bufferDisconnect").onclick = async () => {
  if (bufferBusy || bufferListBusy) return;
  if (
    !await nConfirm(
      "Disconnect Buffer and remove the saved API key from this PC? Scheduled posts already in Buffer will not be cancelled.",
    )
  )
    return;
  bufferConnectionBusy(true);
  try {
    applyBufferSession(
      await (await extPost("/api/buffer/disconnect", {})).json(),
    );
    bufferCursor = null;
  } catch (e) {
    $("bufferStatus").textContent = e.message;
    $("bufferRetry").disabled = false;
  } finally {
    bufferConnectionBusy(false);
    bufferRender();
  }
};
async function restoreBuffer(retry = false) {
  if (bufferBusy || bufferListBusy) return;
  bufferConnectionBusy(true);
  $("bufferStatus").textContent = "Checking saved Buffer connection…";
  try {
    applyBufferSession(
      await (await extPost("/api/buffer/session", { retry })).json(),
    );
  } catch (e) {
    $("bufferStatus").textContent = e.message;
    $("bufferRetry").disabled = false;
  } finally {
    bufferConnectionBusy(false);
    bufferRender();
  }
}
$("bufferRetry").onclick = () => restoreBuffer(true);
$("bufferRemember").addEventListener("change",async()=>{
 if((typeof webEdition!=="undefined"&&webEdition) || $("bufferRemember").dataset.connected!=="true" || bufferBusy)return;
 const remember=$("bufferRemember").checked;bufferConnectionBusy(true);
 try{applyBufferSession(await (await extPost("/api/buffer/remember",{remember})).json());}
 catch(e){$("bufferRemember").checked=!remember;$("bufferStatus").textContent=e.message;}
 finally{bufferConnectionBusy(false);bufferRender();}
});
const transferProgress = document.createElement("progress");
transferProgress.setAttribute("aria-label", "Video bytes accepted by Buffer");
transferProgress.hidden = true;
transferProgress.style.width = "100%";
const cancelTransfer = document.createElement("button");
cancelTransfer.textContent = "Stop upload";
cancelTransfer.hidden = true;
$("bufferPublishStatus").after(transferProgress, cancelTransfer);
async function sendBufferVideo(file, org, task) {
  const block = 8 * 1024 ** 2, uploadStart=performance.now();
  let transfer = "";
  const controller = new AbortController();
  cancelTransfer.onclick = () => controller.abort();
  task?.cancellation(() => controller.abort(), "Stop upload");
  task?.update("Uploading MP4 to Buffer…", 0, file.size);
  transferProgress.max = file.size;
  transferProgress.value = 0;
  transferProgress.hidden = cancelTransfer.hidden = false;
  try {
    for (let offset = 0; offset < file.size; offset += block) {
      if (file !== finishedFile)
        throw Error("Video changed. Upload stopped before creating posts.");
      const end = Math.min(file.size, offset + block);
      const url =
        "/api/buffer/part?" +
        new URLSearchParams({ org, offset, size: file.size });
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "video/mp4",
          "X-NStudio-Transfer": transfer,
        },
        signal: controller.signal,
        body: file.slice(offset, end),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result)
        throw Error(result?.error || "Upload interrupted. No posts created.");
      transferProgress.value = end;
      const elapsed=(performance.now()-uploadStart)/1000, remaining=elapsed*(file.size-end)/end;
      const eta=end<file.size&&elapsed>0.15 ? " · ~"+Math.ceil(remaining)+"s left" : "";
      task?.update("Uploading to Buffer · " + Math.floor(end / file.size * 100) + "%"+eta, end, file.size);
      $("bufferPublishStatus").textContent =
        "Uploading to Buffer · " + Math.floor((end / file.size) * 100) + "%"+eta;
      if (
        end === file.size &&
        result.id &&
        file === finishedFile &&
        !controller.signal.aborted
      )
        return result.id;
      if (!result.transfer || result.offset !== end)
        throw Error("Upload changed or interrupted. No posts created.");
      transfer = result.transfer;
    }
    throw Error("Choose a non-empty MP4.");
  } catch (err) {
    if (controller.signal.aborted)
      throw Error("Upload stopped. No posts created.");
    throw err;
  } finally {
    transferProgress.hidden = cancelTransfer.hidden = true;
    cancelTransfer.onclick = null;
    task?.cancellation(null);
  }
}
$("bufferSend").onclick = async () => {
  if (bufferBusy || bufferListBusy) return;
  const file = finishedFile,
    ids = [...document.querySelectorAll(".bufferChannel:checked")].map(
      (x) => x.value,
    ),
    selected = bufferChannels.filter((c) => ids.includes(c.id)),
    mode = $("bufferMode").value,
    title = autoShortTitle(),
    text = $("desc").value.trim();
  if(!["shareNow","customScheduled"].includes(mode))return ($("bufferPublishStatus").textContent="Choose Publish now or Schedule.");
  if (!file || !ids.length)
    return ($("bufferPublishStatus").textContent =
      "Choose an exported video and at least one channel.");
  if (ids.length > 4 || selected.length !== ids.length || new Set(selected.map((c) => c.org)).size !== 1)
    return ($("bufferPublishStatus").textContent =
      "Choose up to four accounts from the same Buffer organization.");
  if (file.size > 1024 ** 3)
    return ($("bufferPublishStatus").textContent =
      "Video exceeds 1 GiB; reduce bitrate or use Buffer manually.");
  let dueAt = null;
  if (mode === "customScheduled") {
    const date = new Date($("bufferDate").value);
    if (!Number.isFinite(+date) || date <= new Date())
      return ($("bufferPublishStatus").textContent = "Choose a future time.");
    dueAt = date.toISOString();
  }
  const video = $("finalVideo");
  const targets = selected.map((c) => String(c.service).toLowerCase());
  if (video.readyState >= 1 && targets.includes("youtube")) {
    const w = video.videoWidth,
      h = video.videoHeight;
    if (video.duration > 180.05 || w > h)
      return ($("bufferPublishStatus").textContent =
        "YouTube Shorts need a square or vertical video up to 3 minutes. Re-export or deselect YouTube.");
  }
  if (video.readyState >= 1 && targets.includes("twitter") && (video.duration > 1200 || video.duration < 0.5))
    return ($("bufferPublishStatus").textContent =
      "X videos through Buffer need to be between half a second and 20 minutes. Trim it or deselect X.");
  const draftFor=service=>window.nstudioPublishDrafts?.get(service)||{desc:text,bufferTitle:title,bufferCover:$("bufferCover").value,bufferFeed:$("bufferFeed").checked,bufferFirstComment:$("bufferFirstComment").value,bufferKids:$("bufferKids").checked};
  const youtube=draftFor('youtube'),instagram=draftFor('instagram');
  const youtubeTitle=Array.from((youtube.bufferTitle||youtube.title||youtube.desc.split(/\r?\n/)[0]||'New Short').replace(/[<>]/g,'').trim()).slice(0,100).join('')||'New Short';
  const channelText={},channelCover={};
  for(const c of selected){const service=String(c.service).toLowerCase(),draft=draftFor(service);channelText[c.id]=draft.desc.trim();
    if(['tiktok','instagram'].includes(service)&&draft.bufferCover!==''){const offset=Math.round(Number(draft.bufferCover)*1000);if(!Number.isFinite(offset)||offset<0||offset>3600000||(video.readyState>=1&&offset>=video.duration*1000))return ($("bufferPublishStatus").textContent="Choose a valid cover frame for "+platformLabel(c)+".");channelCover[c.id]=offset;}}
  const summary = selected
    .map(
      (c) =>
        platformLabel(c) +
        " / " +
        c.name +
        "\n" +
        (channelText[c.id] || "(no caption)").slice(0, 160) +
        (String(c.service).toLowerCase() === "twitter" && xPostLength(channelText[c.id]) > X_FREE_LIMIT
          ? "\nThis is " + xPostLength(channelText[c.id]) + " characters. X only allows " + X_FREE_LIMIT + " without X Premium, so this post may fail."
          : ""),
    )
    .join("\n\n");
  if (
    !await nConfirm(
      $("bufferSend").textContent +
        " — " +
        file.name +
        (dueAt ? " · " + new Date(dueAt).toLocaleString() : "") +
        "\n\n" +
        summary +
        "\n\nConfirm you have permission to publish the footage.",
    )
  )
    return;
  const payload = {
    channels: ids,
    mode,
    title:youtubeTitle,
    text,
    dueAt,
    madeForKids: youtube.bufferKids,
    channelText,
    channelCover,
    shareToFeed: instagram.bufferFeed,
    firstComment: instagram.bufferFirstComment.trim(),
  };
  bufferBusy = true;
  refreshPublishUI();
  $("bufferResults").replaceChildren();
  $("bufferPublishStatus").textContent = "Uploading MP4 to Buffer…";
  const task = taskProgress.begin("Publish video", "Preparing upload…");
  try {
    payload.assetId = await sendBufferVideo(file, selected[0].org, task);
    task.update("Creating " + mode + " posts…");
    $("bufferPublishStatus").textContent = "Creating " + mode + " posts…";
    const results = await (
      await extPost("/api/buffer/publish", payload)
    ).json();
    if (file !== finishedFile) {
      showStatus(
        "Previous upload accepted. Check publishing history for delivery.",
      );
      return;
    }
    for (const r of results) {
      const p = document.createElement("p"),
        c = selected.find((x) => x.id === r.id);
      p.textContent =
        (c ? platformLabel(c) : r.id) +
        ": " +
        (r.ok
          ? (r.status || "Accepted by Buffer") + " · " + r.post
          : r.message);
      $("bufferResults").append(p);
      if (r.ok) {
        const check = [...document.querySelectorAll(".bufferChannel")].find(
          (x) => x.value === r.id,
        );
        if (check) check.checked = false;
      }
    }
    trackPublishing(results, selected, mode);
    const accepted = results.filter((r) => r.ok).length;
    $("bufferPublishStatus").textContent =
      accepted +
      " of " +
      results.length +
      " accepted by Buffer. " +
      (accepted !== results.length
        ? "Check NStudio publishing history before retrying remaining channels."
        : "Check NStudio publishing history for final delivery.");
  } catch (e) {
    $("bufferPublishStatus").textContent =
      e.message + " Check NStudio publishing history before retrying.";
  } finally {
    task.end();
    bufferBusy = false;
    refreshPublishUI();
  }
};

let bufferCursor = null,
  bufferListBusy = false;
function renderBufferManage() {
  const select = $("bufferManageChannel"),
    previous = select.value,
    old = new Map(
      [...document.querySelectorAll(".channelCaption")].map((x) => [
        x.dataset.channel,
        x.value,
      ]),
    );
  select.replaceChildren();
  $("bufferCaptions").replaceChildren();
  for (const c of bufferChannels) {
    const opt = document.createElement("option");
    opt.value = c.id;
    opt.textContent = c.service + " · " + (c.displayName || c.name);
    select.append(opt);
    const label = document.createElement("label");
    label.textContent = c.service + " caption override (optional)";
    const area = document.createElement("textarea");
    area.className = "channelCaption";
    area.dataset.channel = c.id;
    area.maxLength = 5000;
    area.rows = 2;
    area.placeholder = "Leave empty to use the shared caption";
    area.value = old.get(c.id) || "";
    label.append(area);
    $("bufferCaptions").append(label);
  }
  if (bufferChannels.some((c) => c.id === previous)) select.value = previous;
  clearBufferPosts();
  if(!$("published").hidden&&typeof openPublished==="function")openPublished();
}
function clearBufferPosts() {
  bufferCursor = null;
  $("bufferPosts").replaceChildren();
  $("bufferManageStatus").textContent = bufferChannels.length
    ? "Refresh to load posts."
    : "Connect Buffer first.";
  $("bufferRefresh").disabled =
    !bufferChannels.length || bufferBusy || bufferListBusy;
  $("bufferMore").disabled = true;
}
function bufferDateLabel(value) {
  const d = new Date(value || "");
  return Number.isFinite(+d) ? d.toLocaleString() : "No scheduled time";
}
function renderBufferPost(post, channel) {
  const card = document.createElement("div");
  card.className = "bufferPost";
  const heading = document.createElement("b");
  heading.textContent = deliveryLabel(post) + " · " + bufferDateLabel(post.sentAt || post.dueAt);
  card.append(heading);
  addPostLink(card,post);
  if(post.status==='sent'){
    const metrics=document.createElement('button'),report=document.createElement('div');metrics.type='button';metrics.textContent='View available performance';report.className='postMetrics';report.setAttribute('role','status');
    metrics.onclick=async()=>{if(bufferBusy||bufferListBusy)return;bufferListBusy=true;metrics.disabled=true;report.textContent='Loading metrics…';try{const r=await(await extPost('/api/buffer/metrics',{channel,id:post.id})).json();report.replaceChildren();if(!r.metrics?.length){report.textContent='No metrics reported for this post yet.';return;}for(const m of r.metrics){const row=document.createElement('p');row.textContent=m.name+': '+(Number.isFinite(m.value)?m.value.toLocaleString()+(m.unit==='percentage'?'%':''):'Unavailable');report.append(row);}const note=document.createElement('small');note.textContent=(r.metricsUpdatedAt?'Last refreshed: '+bufferDateLabel(r.metricsUpdatedAt)+'. ':'')+'Buffer metrics may lag and vary by channel.';report.append(note);}catch(e){report.textContent=e.message;}finally{bufferListBusy=false;metrics.disabled=false;}};
    card.append(metrics,report);
  }
  if(post.error?.message){const note=document.createElement("small");note.textContent=post.error.message;card.append(note);}
  const text = document.createElement("textarea");
  text.value = post.text || "";
  text.rows = 3;
  text.maxLength = 5000;
  text.readOnly = post.status !== "scheduled";
  card.append(text);
  if (!text.readOnly) {
    const mode = document.createElement("select");
    for (const [value, label] of [
      ["keep", "Save caption only"],
      ["customScheduled", "Schedule / reschedule"],
      ["shareNow", "Publish now"],
      
    ]) {
      const o = document.createElement("option");
      o.value = value;
      o.textContent = label;
      mode.append(o);
    }
    const date = document.createElement("input");
    date.type = "datetime-local";
    date.hidden = true;
    date.setAttribute("aria-label", "New scheduled date and time");
    mode.onchange = () => {
      date.hidden = mode.value !== "customScheduled";
    };
    const save = document.createElement("button");
    save.textContent = "Apply change";
    save.onclick = async () => {
      if (bufferBusy || bufferListBusy) return;
      let dueAt;
      if (mode.value === "customScheduled") {
        const d = new Date(date.value);
        if (!Number.isFinite(+d) || d <= new Date())
          return ($("bufferManageStatus").textContent =
            "Choose a future time.");
        dueAt = d.toISOString();
      }
      if (
        !await nConfirm(
          "Apply " +
            mode.options[mode.selectedIndex].text +
            " to this " +
            post.status +
            " post?",
        )
      )
        return;
      bufferListBusy = true;
      save.disabled = true;
      try {
        const result = await (
          await extPost("/api/buffer/edit", {
            channel,
            id: post.id,
            mode: mode.value,
            text: text.value,
            dueAt,
          })
        ).json();
        $("bufferManageStatus").textContent =
          "Buffer accepted change: " + result.status;
        card.remove();
      } catch (e) {
        $("bufferManageStatus").textContent = e.message;
      } finally {
        bufferListBusy = false;
        save.disabled = false;
      }
    };
    const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Cancel scheduled post";
    cancel.onclick=async()=>{if(bufferBusy||bufferListBusy||!await nConfirm("Cancel this scheduled post in Buffer? It will not be published."))return;bufferListBusy=true;cancel.disabled=true;try{await(await extPost("/api/buffer/cancel",{channel,id:post.id})).json();card.remove();$("bufferManageStatus").textContent="Scheduled post cancelled.";}catch(e){$("bufferManageStatus").textContent=e.message;}finally{bufferListBusy=false;cancel.disabled=false;}};
    card.append(mode, date, save, cancel);
  }
  return card;
}
async function loadBufferPosts(more = false) {
  if (bufferBusy || bufferListBusy || !bufferChannels.length || !$("bufferManageChannel").value) return;
  const channel = $("bufferManageChannel").value,
    status = $("bufferFilter").value,
    cursor = more ? bufferCursor : null;
  if (more && !cursor) return;
  bufferListBusy = true;
  $("bufferRefresh").disabled = true;
  $("bufferMore").disabled = true;
  $("bufferManageStatus").textContent = "Loading posts…";
  try {
    const data = await (
      await extPost("/api/buffer/posts", { channel, status, cursor })
    ).json();
    if (
      channel !== $("bufferManageChannel").value ||
      status !== $("bufferFilter").value
    )
      return;
    if (!more) $("bufferPosts").replaceChildren();
    for (const post of data.rows)
      $("bufferPosts").append(renderBufferPost(post, channel));
    bufferCursor = data.pageInfo.hasNextPage ? data.pageInfo.endCursor : null;
    $("bufferManageStatus").textContent =
      $("bufferPosts").children.length + " posts loaded · " + status;
  } catch (e) {
    $("bufferManageStatus").textContent = e.message;
  } finally {
    bufferListBusy = false;
    $("bufferRefresh").disabled = !bufferChannels.length;
    $("bufferMore").disabled = !bufferCursor;
  }
}
$("bufferManageChannel").onchange = clearBufferPosts;
$("bufferFilter").onchange = clearBufferPosts;
$("bufferRefresh").onclick = () => loadBufferPosts(false);
$("bufferMore").onclick = () => loadBufferPosts(true);
refreshPublishUI();
// Reconnect from the Windows user-scoped encrypted store, even after an update.
if (
  location.protocol === "http:" &&
  ["127.0.0.1", "localhost"].includes(location.hostname)
)
  restoreBuffer();

// v16: delivery monitoring and account history. No credential or platform mutation in the static Web edition.
function deliveryLabel(post){
  if(post.status==='sent')return post.schedulingType==='notification'?(post.notificationStatus==='markedAsPublished'?'Marked published':'Reminder sent · manual posting required'):post.schedulingType==='automatic'||post.externalLink?'Published (Buffer confirmed)':'Sent (Buffer status)';
  return ({scheduled:'Scheduled',sending:'Publishing…',error:'Failed',needs_approval:'Needs approval'})[post.status]||'Awaiting confirmation';
}
function addPostLink(node,post){
  try{const u=new URL(post.externalLink);if(u.protocol!=='https:')return;const a=document.createElement('a');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';a.className='publishedLink';a.textContent='Open on social platform ↗';node.append(a);}catch{}
}
let deliveryRun=0;
async function trackPublishing(results,channels,mode){
  if(typeof webEdition!=='undefined'&&webEdition)return;
  const generation=++deliveryRun,box=document.createElement('div');box.className='publishTracking';$('bufferResults').append(box);
  const list=results.filter(r=>r.ok&&r.post).map(r=>({...r,channel:r.id,id:r.post,service:platformLabel(channels.find(c=>c.id===r.id)||{service:r.id})}));
  if(!list.length)return;
  const note=document.createElement('small'),spinner=document.createElement('progress');spinner.setAttribute('aria-label','Checking publishing status');box.append(note,spinner);const rows=list.map(()=>{const row=document.createElement('p');box.append(row);return row;});
  const draw=()=>{list.forEach((r,i)=>{rows[i].textContent=r.service+': '+deliveryLabel(r)+(r.error?.message?' · '+r.error.message:'')+(r.dueAt&&r.status==='scheduled'?' · '+bufferDateLabel(r.dueAt):'');addPostLink(rows[i],r);});};
  draw();
  const final=r=>r.checked&&(['sent','error','needs_approval'].includes(r.status)||(mode==='customScheduled'&&r.status==='scheduled'));
  const deadline=Date.now()+120000;
  while(generation===deliveryRun&&box.isConnected&&Date.now()<deadline){
    if(list.every(final))break;
    note.textContent='Checking delivery with Buffer… Social platform processing time is not reported.';
    // Wait for provider locks to clear and do not poll while another upload is running.
    await new Promise(r=>setTimeout(r,5000));
    if(generation!==deliveryRun||!box.isConnected) return;
    if(bufferBusy||bufferListBusy)continue;
    for(const item of list){if(final(item))continue;try{const status=await(await extPost('/api/buffer/status',{channel:item.channel,id:item.id})).json();Object.assign(item,status,{checked:true});}catch(e){note.textContent='Status not available yet. Refresh Published to check again.';}}
    draw();
  }
  if(generation!==deliveryRun)return;
  spinner.hidden=true;note.textContent=list.every(final)?'Latest status from Buffer. Scheduled posts will publish at the selected time.':'Delivery not confirmed yet. Check Published for the latest status; do not submit again.';
}
let historyPlatform='tiktok';
function openPublished(){
  const tabs=$('publishedTabs'),hosted=typeof webEdition!=='undefined'&&webEdition;
  if(!tabs.children.length)for(const [key,name] of [['tiktok','TikTok'],['instagram','Instagram'],['youtube','YouTube'],['twitter','X']]){const b=document.createElement('button');b.textContent=name;b.type='button';b.dataset.platformTab=key;b.onclick=()=>{if(bufferListBusy)return;historyPlatform=key;openPublished();};tabs.append(b);}
  for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.platformTab===historyPlatform));
  $('publishedHosted').hidden=!hosted;$('bufferManage').hidden=hosted;if(hosted)return;
  const select=$('bufferManageChannel'),last=select.value;select.replaceChildren();for(const c of bufferChannels.filter(c=>String(c.service).toLowerCase()===historyPlatform)){const o=new Option(c.displayName||c.name||c.id,c.id);select.append(o);}if(!select.options.length)select.append(new Option('No account connected yet',''));
  if([...select.options].some(o=>o.value===last))select.value=last;
  clearBufferPosts();if(select.value&&!bufferBusy&&!bufferListBusy)loadBufferPosts(false);else if(!select.value){$('bufferManageStatus').textContent='No connected account for this platform.';$('bufferRefresh').disabled=true;}
}

setInterval(()=>{if(typeof webEdition!=="undefined"&&webEdition)return;if(!$("published").hidden&&!bufferBusy&&!bufferListBusy&&$("bufferManageChannel").value&&$("bufferPosts").children.length<=20&&["sending","scheduled","sent","error"].includes($("bufferFilter").value)&&!$("bufferPosts").contains(document.activeElement))loadBufferPosts(false);},30000);
