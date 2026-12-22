"use strict";
// Workspace UI state is preview-only; export uses the shared layer painters.
const identityTitle = document.querySelector(".identity strong");
if (identityTitle && !document.querySelector(".identity small")) {
  const credit = document.createElement("small");
  credit.textContent = "Made by n1r0ntv";
  identityTitle.after(credit);
}
let selectedLayer = 0;
const layerNames = {0:"Main video",1:"Gameplay",bar:"Banner",cap:"Headline",cue:"Captions",line:"Neon line",ratio:"Split divider"};
const layerPicker = $("layerPicker");
function selectLayer(k) {
  selectedLayer=k;
  layerPicker.value=String(k);
  $("selectionName").textContent=layerNames[k];
  $("resetLayer").disabled=false;
  if(typeof k==="number") {focusLayer(k);if(!$("clipEdit").hidden){clipTrack=k;syncClipInspector();}}
}
function selectionRect(k=selectedLayer){
  if(k===0 && media[0])return footageBounds(0);
  if(k===1 && split && media[1])return footageBounds(1);
  if(k==="bar")return logoBox;
  if(k==="cap")return captionBox;
  if(k==="cue")return cueBox;
  if(k==="line" && lineY!==null)return [lineX,lineY-12,lineW,24];
  if(k==="ratio" && split)return [0,topH()-6,W,12];
  return null;
}
function handles(r,k){
  const [x,y,w,h]=r, scale=W/Math.max(1,cv.getBoundingClientRect().width), inset=7*scale;
  if(k==="ratio")return [[W-inset,y+h/2]];
  if(k==="line")return [[clamp(x+inset,inset,W-inset),y+h/2],[clamp(x+w-inset,inset,W-inset),y+h/2]];
  return [[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(([a,b])=>[clamp(a,inset,W-inset),clamp(b,inset,H-inset)]);
}
// The selection box only shows while the pointer is on the preview (or a finger is
// dragging), so the video is never covered by an outline you did not ask for.
let previewPointerOver=false,previewTouchTimer=0;
cv.addEventListener("pointerenter",e=>{if(e.pointerType!=="touch"){previewPointerOver=true;draw();}});
cv.addEventListener("pointerleave",e=>{if(e.pointerType!=="touch"&&!drag){previewPointerOver=false;draw();}});
cv.addEventListener("pointerdown",e=>{if(e.pointerType==="touch"){clearTimeout(previewTouchTimer);previewPointerOver=true;}});
window.addEventListener("pointerup",e=>{
  if(e.pointerType==="touch"){clearTimeout(previewTouchTimer);previewTouchTimer=setTimeout(()=>{previewPointerOver=false;draw();},1200);}
  else if(!cv.matches(":hover")&&previewPointerOver){previewPointerOver=false;requestAnimationFrame(()=>draw());}
});
function drawSelection(){
  if(previewClean() || busy || (!previewPointerOver && !drag))return;
  const r=selectionRect(); if(!r)return;
  const c=previewContext, scale=W/Math.max(1,cv.getBoundingClientRect().width), d=4.5*scale;
  const lw=Math.max(1,scale*1.25), inset=lw/2+1;
  // Thin white outline with a soft dark edge so it reads on bright and dark footage alike.
  c.save();
  const box=()=>c.strokeRect(r[0]+inset,r[1]+inset,Math.max(0,r[2]-2*inset),Math.max(0,r[3]-2*inset));
  c.lineWidth=lw*2.6;c.strokeStyle="rgba(0,0,0,.28)";box();
  c.lineWidth=lw;c.strokeStyle="rgba(255,255,255,.92)";box();
  if(previewClock()?.paused!==false&&!safeGuideEnabled)for(const [x,y] of handles(r,selectedLayer)){
    c.beginPath();c.arc(x,y,d,0,Math.PI*2);c.fillStyle="#fff";c.fill();
    c.lineWidth=lw;c.strokeStyle="rgba(0,0,0,.35)";c.stroke();
  }
  c.restore();
}
function beginResize(e){
  if(busy || previewClean() || safeGuideEnabled || previewClock()?.paused===false)return false;
  const r=selectionRect();if(!r)return false;
  const [x,y]=point(e), radius=(e.pointerType==="touch"?20:10)*W/Math.max(1,cv.getBoundingClientRect().width);
  const handle=handles(r,selectedLayer).find(([a,b])=>Math.hypot(x-a,y-b)<=radius);
  if(!handle)return false;
  const k=selectedLayer,center=[r[0]+r[2]/2,r[1]+r[3]/2];
  drag={k,resize:true,x,y,center,rect:r.slice(),z:views[k]?.[2],size:Number($("size").value),width:Number($("width").value),pt:Number($("pt").value),span:Number($("span").value),h:topH(),sharp:Number($("sharp").value)};
  cv.setPointerCapture(e.pointerId);e.preventDefault();return true;
}
function setRange(id,v){const el=$(id);el.value=clamp(v,Number(el.min)||0,Number(el.max)||1e9);}
function resizeSelected(x,y){
  const d=drag,k=d.k,[cx,cy]=d.center;
  const scale=Math.max(.05,Math.hypot(x-cx,y-cy)/Math.max(1,Math.hypot(d.x-cx,d.y-cy)));
  if(k===0||k===1){
    views[k][2]=clamp(d.z*scale,.1,4);focusLayer(k);
  }else if(k==="bar"){
    setRange("width",Math.round(d.width*scale));bar=[cx,cy+logoBox[3]/2];
  }else if(k==="cap"){
    setRange("size",Math.round(d.size*scale));cap=[cx,cy];
  }else if(k==="cue"){
    setRange("pt",Math.round(d.pt*scale));cuePos=[cx,cy];
  }else if(k==="line"){
    setRange("span",Math.round(d.span*scale));manualX=cx;
  }else if(k==="ratio")setRange("ratio",Math.round((d.h+y-d.y)/2)*2);
  clearFinished();draw();
}
layerPicker.onchange=()=>{const k=layerPicker.value;selectLayer(/^\d$/.test(k)?Number(k):k);draw();};
// Individual sections reset their controls without destroying imported media,
// saved projects, headline copy or transcript text.
function resetSection(id,quiet=false){
  if(busy)return;
  const val=(k,v)=>{$(k).value=v;};const check=(k,v)=>{$(k).checked=v;};
  switch(id){
    case "frame": mode(true);setBlur(true);val("ratio",Math.round(H/4)*2);val("sharp",52);val("bandY",48);$("percent").textContent="52%";views.forEach((_,i)=>views[i]=[.5,.5,1]);check("fit",false);bar=null;focusLayer(0);break;
    case "clipEdit": resetClipTransform(clipTrack);resetClipAudio(clipTrack);break;
    case "library": val("gameFilter","Minecraft");val("gameSearch","");$("gameStatus").textContent="";renderGameplay();break;
    case "trim": $("whole").click();if($("showSplitRatio"))$("showSplitRatio").checked=false;break;
    case "mixer": if(typeof stopAllAudioPreviews === "function") stopAllAudioPreviews();normalMuted=splitMuted=false;check("mute0",false);check("mute1",true);val("vol0",100);val("vol1",100);val("offset",0);mix();sync();break;
    case "brand": check("blue",false);val("width",1080);val("bannerBg","#000000");val("bannerLogo","#53fc18");val("bannerText","#ffffff");val("bannerScale",100);bar=null;check("mark",!!logo);break;
    case "headline": check("headlineCustomColors",false);val("headlineInk","#ffffff");val("headlinePaper","#171717");val("headlineEdge","#000000");cap=null;val("size",55);val("headlineWidth",62);val("style","card");val("intro",0);check("below",true);break;
    case "words": val("cueAccent1","#ffda39");val("cueAccent2","#52b3ff");val("cueAccent3","#ff79c6");val("cueEmoji","🔥");cuePos=null;val("look","Streamer");$("look").onchange();check("visible",true);val("accuracy","base");val("lang","auto");break;
    case "glow": check("neon",false);val("tint","#168aff");val("hex","#168AFF");val("power",70);val("thick",10);val("span",100);manualY=null;manualX=540;pinned=false;$("neon").onchange();break;
    case "watermark": if(typeof watermark==="object"){watermark.restoreV3();watermark.state.image=null;if(typeof syncWatermarkUI==="function")syncWatermarkUI();}break;
    case "visualEffects": if(typeof resetVisualEffects === "function") resetVisualEffects();break;
    case "safeZones": check("guideOutline",false); val("guidePlatform","tiktok");val("guideOpacity",35);$("guideOpacityText").textContent="35%";check("guideUI",true);showGuideInspector(false);break;
    case "quality": $("socialPreset").click();break;
    case "streamers": if(typeof resetKick === "function") resetKick();break;
    // AI Clips: restore the default clip settings only; the source and its clips stay.
    case "aiClips": if(typeof window.nstudioResetAiClipSettings === "function") window.nstudioResetAiClipSettings();break;
    case "publish": if(typeof resetVideoPublish === "function") resetVideoPublish();break;
    case "bufferSettings": return;
    case "projects": if(!projectOperation){setWorkspaceName(currentSavedProject?.slice(8)||"");$("projectsList").value=currentSavedProject||"";}break;
  }
  if(!["library","streamers","publish","bufferSettings","projects","safeZones","aiClips"].includes(id))clearFinished();
  draw();if(!quiet)showStatus(pages[id][0]+" settings reset.");
}
for(const id of Object.keys(pages)){
  if(id==="bufferSettings")continue; // Never reset credentials with editor settings.
  const heading=$(id).querySelector("h2"), row=document.createElement("div"), resetButton=document.createElement("button");
  row.className="panelHeading"; heading.before(row);row.append(heading);resetButton.textContent="Reset";resetButton.className="sectionReset";resetButton.id="reset_"+id;resetButton.title="Reset "+pages[id][0].toLowerCase()+" settings";resetButton.onclick=()=>resetSection(id);row.append(resetButton);
}
$("resetAll").onclick=()=>{
  if(busy)return; // v1.0: no popup, resets straight away (media, text and projects are kept)
  for(const id of Object.keys(pages))if(!["projects","streamers","bufferSettings"].includes(id))resetSection(id,true);
  setSafeGuide(false);$("clean").checked=false;
  for(const n of [0,1]){views[n]=[.5,.5,1];$("mute"+n).checked=!!n;$("vol"+n).value=100;}
  if(typeof resetVisualEffects==="function")resetVisualEffects();
  if(typeof extraAudioTracks!=="undefined"){for(const a of extraAudioTracks){a.volume=.65;}syncExtraAudio(true);}
  mix();
  selectLayer(0);draw();showStatus("Editing settings reset.");
};
// Direct clip inspector: all controls use the existing renderer and mixer state.
let clipTrack=0;
function syncClipInspector(){
 const n=clipTrack,m=media[n],active=!!m&&(!n||split),audio=active&&!!m.play&&!(n&&secondarySilent),fit=!!n&&$("fit").checked;
 $("clipTarget").value=String(n);$("clipTarget").options[1].disabled=!split;
 $("clipInfo").textContent=active?($("file"+n).textContent+(m.duration?" · "+m.duration.toFixed(1)+"s":""))+(n&&secondarySilent?" · Silent library footage":""):"Choose a clip first.";
 $("clipMute").checked=!!(n&&secondarySilent)||$("mute"+n).checked;$("clipVolume").value=$("vol"+n).value;$("clipVolumeLabel").textContent=$("clipVolume").value+"%";
 $("clipZoom").value=views[n][2];$("clipZoomLabel").textContent=Math.round(views[n][2]*100)+"%";$("clipX").value=Math.round(views[n][0]*100);$("clipY").value=Math.round(views[n][1]*100);
 $("clipFitBox").hidden=$("clipOffsetBox").hidden=!n;$("clipFit").checked=fit;
 if(document.activeElement!==$("clipOffset"))$("clipOffset").value=$("offset").value;
 for(const id of ["clipMute","clipVolume","clipResetAudio"])$(id).disabled=!audio||busy;
 for(const id of ["clipZoom","clipX","clipY"])$(id).disabled=!active||fit||busy;
 for(const id of ["clipResetTransform","clipFit"])$(id).disabled=!active||busy;
 $("clipOffset").disabled=!active||!m?.play||busy;$("clipTiming").disabled=!media[0]||busy;$("clipReplace").disabled=busy||!!n&&!media[0];
}
function openClipInspector(n){if(busy||n&&!split)return;clipTrack=n;selectLayer(n);tab("clipEdit");draw();}
function resetClipTransform(n){if(busy)return;views[n]=[.5,.5,1];if(n)$("fit").checked=false;focusLayer(n);clearFinished();draw();}
function resetClipAudio(n){if(busy)return;$("mute"+n).checked=!!n;$("vol"+n).value=100;mix();clearFinished();draw();}
$("clipTarget").onchange=()=>openClipInspector(Number($("clipTarget").value));
$("editSelected").onclick=()=>openClipInspector(typeof selectedLayer==="number"?selectedLayer:0);
$("clipReplace").onclick=()=>$("f"+clipTrack).click();
$("clipMute").onchange=()=>{if(busy)return;$("mute"+clipTrack).checked=$("clipMute").checked;mix();clearFinished();draw();};
$("clipVolume").oninput=()=>{if(busy)return;$("vol"+clipTrack).value=$("clipVolume").value;mix();clearFinished();draw();};
for(const [id,i,factor] of [["clipX",0,100],["clipY",1,100],["clipZoom",2,1]])$(id).oninput=()=>{if(busy)return;views[clipTrack][i]=Number($(id).value)/factor;focusLayer(clipTrack);clearFinished();draw();};
$("clipFit").onchange=()=>{if(busy||!clipTrack)return;$("fit").checked=$("clipFit").checked;focusLayer(1);clearFinished();draw();};
$("clipOffset").onchange=()=>{if(busy||!clipTrack)return;if(!$("clipOffset").checkValidity()){ $("clipOffset").reportValidity();return;}$("offset").value=$("clipOffset").value;sync();clearFinished();draw();};
$("clipResetTransform").onclick=()=>resetClipTransform(clipTrack);$("clipResetAudio").onclick=()=>resetClipAudio(clipTrack);$("clipTiming").onclick=()=>tab("trim");
cv.addEventListener("dblclick",e=>{if(busy||previewClean()&&$("stage").classList.contains("previewFull"))return;const [,y]=point(e),n=+(split&&y>topH());if(media[n]&&footageHit(n,...point(e))){e.preventDefault();drag=null;openClipInspector(n);}});
$("timelineTracks").addEventListener("dblclick",e=>{const tracks=["main","secondary"].map(n=>document.querySelector(`#timelineTracks .track[data-track="${n}"]`));const i=tracks.findIndex(t=>{const r=t.getBoundingClientRect();return e.clientY>=r.top&&e.clientY<=r.bottom;});if(i>=0&&i<2&&media[i]&&(!i||split))openClipInspector(i);});
// Fullscreen stays on the same canvas, so playback, trim and current edit are preserved.
const fullStage=$("stage");let fullFallback=false;
function syncFullPreview(){if(!fullStage.classList.contains("previewFull"))return;if($("fullPlay").textContent!==$("play").textContent)$("fullPlay").textContent=$("play").textContent;$("fullPlay").disabled=!previewClock()||busy;$("fullSeek").disabled=!previewClock()||busy;$("fullSeek").max=$("seek").max;$("fullSeek").value=$("seek").value;$("fullClock").textContent=$("clock").textContent+" "+$("totalClock").textContent;}
function setFullPreview(value){fullStage.classList.toggle("previewFull",value);$("fullControls").hidden=!value;$("fullscreenPreview").setAttribute("aria-pressed",String(value));if(!value)fullFallback=false;draw();}
async function exitFullPreview(){if(document.fullscreenElement===fullStage){try{await document.exitFullscreen();}catch{if(document.fullscreenElement===fullStage){showStatus("Use Esc to leave fullscreen.");return;}}}setFullPreview(false);$("fullscreenPreview").focus();}
$("fullscreenPreview").onclick=async()=>{if(busy)return;if(fullStage.classList.contains("previewFull"))return exitFullPreview();fullFallback=false;setFullPreview(true);try{if(!fullStage.requestFullscreen)throw Error("Unavailable");await fullStage.requestFullscreen();}catch{fullFallback=true;}$("fullExit").focus();};
$("fullExit").onclick=exitFullPreview;$("fullPlay").onclick=async()=>{await $("play").onclick();syncFullPreview();};
$("fullSeek").oninput=()=>{$("seek").value=$("fullSeek").value;$("seek").oninput();};
document.addEventListener("fullscreenchange",()=>{if(document.fullscreenElement===fullStage)setFullPreview(true);else if(!fullFallback&&fullStage.classList.contains("previewFull"))setFullPreview(false);});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&fullStage.classList.contains("previewFull")){e.preventDefault();exitFullPreview();}});
$("resetLayer").onclick=()=>{
  if(busy)return;
  if(typeof selectedLayer==="number")resetClipTransform(selectedLayer);
  else if(selectedLayer==="ratio")$("ratio").value=Math.round(H/4)*2;
  else resetSection({bar:"brand",cap:"headline",cue:"words",line:"glow"}[selectedLayer],true);
  clearFinished();draw();showStatus(layerNames[selectedLayer]+" reset.");
};
// Click or scrub the timeline, with a continuously updated playhead.
const timeline=$("timelineTracks"), playhead=$("timelinePlayhead");
function scrub(e){if(!previewClock()||busy)return;const r=timeline.getBoundingClientRect();const label=timeline.querySelector(".trackBody").getBoundingClientRect();const fraction=clamp((e.clientX-label.left)/label.width,0,1);$("seek").value=fraction*previewDuration();$("seek").oninput();}
timeline.addEventListener("pointerdown",e=>{if(e.button!==0||!previewClock())return;timeline.setPointerCapture(e.pointerId);scrub(e);});
timeline.addEventListener("pointermove",e=>{if(timeline.hasPointerCapture(e.pointerId))scrub(e);});
const baseTimeline=updateTimeline;
updateTimeline=function(){baseTimeline();const duration=media[0]?.duration||0;playhead.style.left=`calc(var(--track-label) + (100% - var(--track-label)) * ${duration?clamp(media[0].currentTime/duration,0,1):0})`;};
function setWorkspaceName(name){$("projectName").value=name;$("workspaceName").textContent=name||"Untitled project";$("workspaceName").title=(name||"Untitled project")+" · Double-click to rename";}
const renameField=$("workspaceRename");
function startProjectRename(){if(busy||projectOperation||!renameField.hidden)return;renameField.value=$("projectName").value.trim()||"Untitled project";$("workspaceName").hidden=true;renameField.hidden=false;renameField.focus();renameField.select();}
function endProjectRename(){renameField.hidden=true;$("workspaceName").hidden=false;}
async function commitProjectRename(){
 if(renameField.hidden||projectOperation)return;
 const name=renameField.value.trim(); if(!name){endProjectRename();return;}
 endProjectRename();
 const key="project/"+name;
 if(currentSavedProject&&key!==currentSavedProject){
  projectOperation=true;
  try{await db("renameProject",currentSavedProject,key);currentSavedProject=key;setWorkspaceName(name);await listProjects();$("projectsList").value=key;showStatus("Saved project renamed.");}
  catch(e){showStatus(e.message||"Could not rename project.");}
  finally{projectOperation=false;}
 }else{setWorkspaceName(name);showStatus("Project name updated." + (!currentSavedProject?" Save it in Projects to keep your edit.":""));}
}
$("workspaceName").ondblclick=startProjectRename;$("renameProject").onclick=startProjectRename;
$("workspaceName").onkeydown=e=>{if(e.key==="Enter"||e.key==="F2"){e.preventDefault();startProjectRename();}};
renameField.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();commitProjectRename();}else if(e.key==="Escape"){e.preventDefault();endProjectRename();$("workspaceName").focus();}};
renameField.onblur=commitProjectRename;
$("projectName").addEventListener("input",()=>{$("workspaceName").textContent=$("projectName").value.trim()||"Untitled project";});
// Reusable, non-destructive text clearing controls.
for(const [page,id,label] of [["headline","text","Clear headline"],["words","cues","Clear captions"]]){const b=document.createElement("button");b.textContent=label;b.className="quietButton";b.onclick=async()=>{if($(id).value&&!await nConfirm(label+"?"))return;$(id).value="";if(id==="cues")captionEngine.restore();clearFinished();draw();};$(page).append(b);}
selectLayer(0);draw();

// Safe-area controls are purely preview state, never passed into the export renderer.
function showGuideInspector(enabled){
  if(enabled)$("clean").checked=false;
  $("guideUI").disabled=$("guidePlatform").value==="all";
  setSafeGuide(enabled);
}
$("guideShow").onchange=()=>showGuideInspector($("guideShow").checked);
$("safeGuides").addEventListener("click",()=>showGuideInspector(safeGuideEnabled));
$("guidePlatform").onchange=()=>showGuideInspector(true);
$("guideUI").onchange=draw;
$("guideOpacity").oninput=()=>{$("guideOpacityText").textContent=$("guideOpacity").value+"%";draw();};
// Non-destructive range trimming and history. A trim is a contiguous selection, not a multi-clip sequence.
let trimPast=[],trimFuture=[],trimSource=null;
const trimState=()=>({a:$("begin").value,b:$("end").value,cues:$("cues").value,words:captionEngine.save(),offset:$("offset").value});
function trimRefresh(){
 if(trimSource!==media[0]){trimSource=media[0];trimPast=[];trimFuture=[];}
 const enabled=!!media[0]&&!busy&&validTrim();
 for(const id of ["trimLeft","trimRight","trimReset"])$(id).disabled=!enabled;
 $("trimUndo").disabled=!enabled||!trimPast.length;$("trimRedo").disabled=!enabled||!trimFuture.length;
 $("timelineRemove").disabled=busy||!media[1];
}
function restoreTrim(s){
 $("begin").value=s.a;$("end").value=s.b;$("cues").value=s.cues;captionEngine.restore(s.words);$("offset").value=s.offset;
 if(media[0]){media[0].pause();$("play").textContent="Play";$("seek").value=0;$("seek").oninput();}
 clearFinished();draw();trimRefresh();
}
function cutRange(side){
 if(busy||!validTrim())return;
 const a=start(),b=end(),t=Math.round(clamp(media[0].currentTime,a,b)*1000)/1000;
 if(t-a<.05||b-t<.05)return showStatus("Move the playhead inside the clip first.");
 const nextA=side==="start"?t:a,nextB=side==="end"?t:b,s=trimState();
 if(s.cues.trim()&&$("cues").validationMessage)return showStatus("Fix invalid caption timing before trimming.");
 trimPast.push(s);if(trimPast.length>30)trimPast.shift();trimFuture=[];
 const rows=[],stamps=[];const oldWords=new Map(s.words),fmt=v=>Number(v.toFixed(3));
 for(const line of s.cues.split(/\n/)){
   const [x,y,...text]=line.trim().split(/\s+/),from=Math.max(+x+a,nextA),to=Math.min(+y+a,nextB);
   if(!text.length||!(to>from))continue;
   const moments=oldWords.get(line.trim()), kept=moments?.filter(m=>m.b+a>nextA&&m.a+a<nextB).map(m=>({a:fmt(Math.max(m.a+a,nextA)-nextA),b:fmt(Math.min(m.b+a,nextB)-nextA),text:m.text})).filter(m=>m.b>m.a);
   const row=[fmt(from-nextA),fmt(to-nextA),kept?.length?kept.map(m=>m.text).join(" "):text.join(" ")].join(" ");rows.push(row);if(kept?.length)stamps.push([row,kept]);
 }
 restoreTrim({a:String(nextA),b:String(nextB),cues:rows.join("\n"),words:stamps,offset:String(Number(s.offset)||0)});
 showStatus(side==="start"?"Trimmed before playhead. Undo to restore.":"Trimmed after playhead. Undo to restore.");
}
$("trimLeft").onclick=()=>cutRange("start");$("trimRight").onclick=()=>cutRange("end");
$("trimUndo").onclick=()=>{if(!busy&&trimPast.length){trimFuture.push(trimState());restoreTrim(trimPast.pop());}};
$("trimRedo").onclick=()=>{if(!busy&&trimFuture.length){trimPast.push(trimState());restoreTrim(trimFuture.pop());}};
$("trimReset").onclick=()=>{if(!busy&&validTrim()){
 const current=trimState(),shift=start();if(!shift&&end()>=media[0].duration-.01)return;
 const fmt=v=>Number(v.toFixed(3)),rows=[],words=[],oldWords=new Map(current.words);
 // Keep captions and their real source positions when restoring the full source.
 for(const line of current.cues.split(/\n/)){
  const [a,b,...text]=line.trim().split(/\s+/);if(!text.length||!Number.isFinite(+a)||!Number.isFinite(+b))continue;
  const row=[fmt(+a+shift),fmt(+b+shift),text.join(" ")].join(" ");rows.push(row);
  const times=oldWords.get(line.trim());if(times)words.push([row,times.map(m=>({...m,a:fmt(m.a+shift),b:fmt(m.b+shift)}))]);
 }
 trimPast.push(current);trimFuture=[];restoreTrim({...current,a:"0",b:"",cues:rows.join("\n"),words});showStatus("Full video restored. Trimmed-out caption text can be recovered with Undo.");
}};
$("timelineRemove").onclick=async()=>{if(!busy&&media[1]&&await nConfirm("Remove the secondary video from this edit?")){$("remove").click();trimRefresh();}};
const timelineWithPlayhead=updateTimeline;updateTimeline=function(){timelineWithPlayhead();trimRefresh();};trimRefresh();
