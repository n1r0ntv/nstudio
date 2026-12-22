"use strict";
// Segment edits are keyed to source spans, not timeline indices. Reordering and
// trimming never modify the source. New cuts inherit a clone of their parent.
let segmentEdits = [];
function snapshotSegmentEdits() { return structuredClone(segmentEdits); }
function restoreSegmentEdits(value) { segmentEdits = Array.isArray(value) ? structuredClone(value) : []; }
function sourceDefaults() {
  return {view: views[0].slice(), fx: structuredClone(videoFx[0]), volume: +$("vol0").value, mute: false};
}
function spanAtTime(t) {
  const spans = sourceSegments();
  return spans.find(([a,b]) => t>=a && t<b) || (spans.length && t===spans.at(-1)[1] ? spans.at(-1) : null);
}
function selectedSpan() { const p = pieces()[selectedPiece]; return p && !removed(p) ? p : null; }
function editForSpan(p) {
  if (!p) return null;
  return segmentEdits.find(x=>Math.abs(x.a-p[0])<1e-6 && Math.abs(x.b-p[1])<1e-6) ||
    segmentEdits.slice().reverse().find(x=>x.a<=p[0]+1e-6 && x.b>=p[1]-1e-6) || null;
}
function ensureSegment(p) {
  const exact=segmentEdits.find(x=>Math.abs(x.a-p[0])<1e-6 && Math.abs(x.b-p[1])<1e-6);
  if(exact)return exact;
  const item={...structuredClone(editForSpan(p)||sourceDefaults()),a:p[0],b:p[1]};
  segmentEdits.push(item);return item;
}
function splitSegmentEdit(p,t) {
  const parent=structuredClone(editForSpan(p)||sourceDefaults());
  // The parent span no longer exists once it is split; keeping it would let
  // editForSpan resolve later nested cuts to stale settings.
  segmentEdits=segmentEdits.filter(x=>!(Math.abs(x.a-p[0])<1e-6 && Math.abs(x.b-p[1])<1e-6));
  segmentEdits.push({...structuredClone(parent),a:p[0],b:t},{...structuredClone(parent),a:t,b:p[1]});
}
// Drop empty/out-of-trim spans and exact duplicates so history restores stay consistent.
function normalizeSegmentEdits() {
  const a=start(),b=end(),seen=new Set();
  segmentEdits=segmentEdits.filter(s=>{
    if(![s.a,s.b].every(Number.isFinite)||s.b-s.a<=1e-6||s.a<a-1e-6||s.b>b+1e-6)return false;
    const key=s.a.toFixed(6)+"|"+s.b.toFixed(6);
    if(seen.has(key))return false;
    seen.add(key);return true;
  });
}
function segmentGain(t, fallback) {
 if($("mute0").checked||!+$("vol0").value)return 0;
 const s=editForSpan(spanAtTime(t));
 return s ? (s.mute||s.detached?0:s.volume/100) : fallback;
}
function segmentFx(n) { const p=selectedSpan(); return !n&&p ? ensureSegment(p).fx : videoFx[n]; }
const saveSegmentBase=saveTimelineMedia, restoreSegmentBase=restoreTimelineMedia;
saveTimelineMedia=()=>({...saveSegmentBase(),segmentEdits:snapshotSegmentEdits()});
restoreTimelineMedia=async v=>{await restoreSegmentBase(v);restoreSegmentEdits(v?.segmentEdits);draw();};
// Use exactly the same source-time state for live preview and exported frames.
const segmentPictureBase=picture;
picture=function(n,y,h) {
  const p=n?null:spanAtTime(outputTime==null?media[0]?.currentTime||0:start()+outputTime);
  const s=editForSpan(p);
  if(!s)return segmentPictureBase(n,y,h);
  const oldView=views[0],oldFx=videoFx[0];views[0]=s.view;videoFx[0]=s.fx;
  try{return segmentPictureBase(n,y,h);}finally{views[0]=oldView;videoFx[0]=oldFx;}
};
// Keep global source controls accessible: selecting Main video in the dropdown
// edits the source defaults; selecting a timeline clip edits only that clip.
const originalInspectorSync=syncClipInspector;
syncClipInspector=function(){
  originalInspectorSync();
  const p=clipTrack===0?selectedSpan():null;
  if(!p)return;
  const s=editForSpan(p)||sourceDefaults();
  $("clipInfo").textContent=`Clip ${clipNumber(selectedPiece)} · ${formatTime(p[0])} – ${formatTime(p[1])} · Independent settings`;
  $("clipMute").checked=s.mute||!!s.detached;$("clipMute").disabled=busy||!!s.detached;$("clipVolume").value=s.volume;$("clipVolumeLabel").textContent=s.volume+"%";
  $("clipZoom").value=s.view[2];$("clipZoomLabel").textContent=Math.round(s.view[2]*100)+"%";
  $("clipX").value=Math.round(s.view[0]*100);$("clipY").value=Math.round(s.view[1]*100);
  for(const [k,,, ,unit] of rangesFx.filter(r=>r[0] in geometry)){$("range"+k).value=s.fx[k];$("read"+k).value=s.fx[k]+unit;}
};
function changeSelectedSegment(fn, fallback){
  if(busy)return;
  const p=clipTrack===0?selectedSpan():null;
  if(!p)return fallback?.();
  fn(ensureSegment(p));clearFinished();draw();
}
for(const [id,fn] of Object.entries({clipMute:s=>s.mute=$("clipMute").checked,clipVolume:s=>s.volume=+$("clipVolume").value,clipX:s=>s.view[0]=+$("clipX").value/100,clipY:s=>s.view[1]=+$("clipY").value/100,clipZoom:s=>s.view[2]=+$("clipZoom").value})){
  const el=$(id),evt=id==="clipMute"?"onchange":"oninput",prior=el[evt];
  el[evt]=()=>changeSelectedSegment(fn,prior);
}
for(const [id,fn] of Object.entries({clipResetTransform:s=>{s.view=[.5,.5,1];Object.assign(s.fx,geometry);},clipResetAudio:s=>{s.volume=100;s.mute=!!s.detached;}})){
  const el=$(id),prior=el.onclick;el.onclick=()=>changeSelectedSegment(fn,prior);
}
const originalFocusTimeline=focusTimeline;
focusTimeline=function(kind,index){
  if(kind==="audio")selectedLayer=null;
  originalFocusTimeline(kind,index);
  if(kind==="audio"){layerPicker.value="none";$("selectionName").textContent=extraAudioTracks[index]?.name||"Audio";$("resetLayer").disabled=true;$("editSelected").disabled=true;}
  if(kind==="main"){ $("selectionName").textContent=`Clip ${clipNumber(index)}`;syncFxUI(); }
};
function clearSelection(redraw=true){
  selectedPiece=selectedAudio=-1;selectedSecondary=false;selectedLayer=null;alignmentGuides=null;
  layerPicker.value="none";$("selectionName").textContent="No selection";$("resetLayer").disabled=true;
  $("editSelected").disabled=true;
  if(redraw)draw();
}
const selectLayerBase=selectLayer;
selectLayer=function(k){if(k===null){clearSelection(false);return;}if(k!==0)selectedPiece=-1;selectedSecondary=k===1;selectedAudio=-1;selectLayerBase(k);$("editSelected").disabled=typeof k!=="number";};
const layerChange=layerPicker.onchange;
// Preserve the requested dropdown value while clearing the previous selection.
layerPicker.onchange=()=>{const k=layerPicker.value;clearSelection(false);if(k!=="none"){layerPicker.value=k;layerChange?.();}draw();};
const originalFocusLayer=focusLayer;
focusLayer=function(n){
  const p=!n?selectedSpan():null,s=editForSpan(p);
  if(s)return scopedView(s,()=>originalFocusLayer(n));
  originalFocusLayer(n);
};
for(const [id,axis,scale] of [["zoom",2,1],["panX",0,100],["panY",1,100]]){
  const prior=$(id).oninput;$(id).oninput=()=>{
    const p=$("target").selectedIndex===0?selectedSpan():null;
    if(!p)return prior?.();
    const s=ensureSegment(p);s.view[axis]=+$(id).value/scale;focusLayer(0);clearFinished();draw();
  };
}
const targetChange=$("clipTarget").onchange;
$("clipTarget").onchange=()=>{selectedPiece=-1;targetChange?.();};
$("editSelected").addEventListener("click",()=>{if(selectedSpan())syncFxUI();});
const resetLayerBase=$("resetLayer").onclick;
$("resetLayer").onclick=()=>{if(selectedLayer===null)return;const p=selectedLayer===0?selectedSpan():null;if(!p)return resetLayerBase();const s=ensureSegment(p);s.view=[.5,.5,1];Object.assign(s.fx,geometry);clearFinished();draw();};
function seekTimelineClick(e){if(!busy&&previewClock()&&e.detail!==0)scrub(e);}
// Keep selection stable on double click and scrub on clips as well as blank lanes.
timeline.addEventListener("dblclick",e=>{
  const el=e.target.closest(".segment,.audioSegment");if(!el||busy)return;
  e.preventDefault();e.stopImmediatePropagation();
  if(el.matches(".segment")){focusTimeline("main",+el.dataset.piece);openClipInspector(0);syncFxUI();}
  else focusTimeline("audio",+el.dataset.audio);
},true);
// One outside-pointer policy for all selection types. Do not exempt entire
// panels or toolbars: only the real target controls may keep the selection.
// Capture before click handlers, but never prevent focus, navigation or scrubbing.
const selectionActions = new Set(["layerPicker","editSelected","resetLayer","splitAt","deleteSegment","detachAudio","play","seek","fullPlay","fullSeek","monitorMute","monitorVolume"]);
const audioSelectionActions = new Set(["audioAt","audioRemove","audioLoop","extraVolume"]);
function hasEditorSelection(){return selectedLayer!==null||selectedPiece>=0||selectedAudio>=0||selectedSecondary||(typeof selectedCaption!=="undefined"&&selectedCaption!==null);}
function keepsEditorSelection(target){
  if(target.closest('#lookBrowser,#toptab_effects,#toptab_adjustment,#toptab_filters,#toptab_transitions,#visualEffects,#tab_visualEffects'))return true;
  // The canvas owns hit-testing, including empty pixels and resize handles.
  if(target.closest("#inspector34,#bin34,.overlayRow,.fxClip37,.cut37,#cv,.segment,.audioSegment,.captionSegment"))return true;
  if(target.closest("#bottomTrack")&&media[1]&&split)return true;
  if(target.closest("dialog[open]"))return true;
  // AI Clips is a browse surface like Streamers: its controls never clear a selection.
  if(target.closest("#aiClips"))return true;
  const control=target.closest("button,input,select,textarea,label,[role=button]");
  if(!control)return false;
  const actual=control.tagName==="LABEL"?control.control||control:control;
  const id=actual.id;
  if(selectionActions.has(id))return true;
  if(id==="previewBlur"||id==="previewRatio")return typeof selectedLayer==="number";
  if(selectedAudio>=0)return audioSelectionActions.has(id)||!!actual.closest("#mixer")||/^(audio|extra)(Fade|Trim|Start|End|Length|Offset|Volume)/.test(id)||numericPairs.some(([range,num])=>range.id==="extraVolume"&&num===actual);
  if(typeof selectedLayer==="number"){
    if(actual.closest("#clipEdit,#visualEffects"))return true;
    if(actual.closest("#frame")&&["target","zoom","panX","panY","ratio","fit"].includes(id))return true;
    // Exact-value inputs generated beside the corresponding sliders.
    if(actual.closest("#frame")&&numericPairs.some(([range,num])=>num===actual&&["zoom","panX","panY","ratio"].includes(range.id)))return true;
  }
  const panel={cue:"words",cap:"headline",bar:"brand",line:"glow",ratio:"frame",wm:"watermark"}[selectedLayer];
  return !!panel&&!!actual.closest("#"+panel);
}
document.addEventListener("pointerdown",e=>{
  if(busy||e.button!==0||e.isPrimary===false||!hasEditorSelection())return;
  const target=e.target instanceof Element?e.target:null;
  if(target&&!keepsEditorSelection(target))clearSelection();
},true);
// Preview panning/resizing acts on the current segment rather than its source.
let previewEditSpan=null;
const pointerDownBase=cv.onpointerdown, pointerMoveBase=cv.onpointermove;
function scopedView(s,fn){if(!s)return fn();const old=views[0];views[0]=s.view;try{return fn();}finally{s.view=views[0];views[0]=old;}}
cv.onpointerdown=e=>{
  if(busy||e.button!==0)return pointerDownBase(e);
  const p=spanAtTime(media[0]?.currentTime||0),s=editForSpan(p);
  scopedView(s,()=>pointerDownBase(e));
  previewEditSpan=null;
  if(drag?.k===0&&p){
    previewEditSpan=p.slice();selectedPiece=pieces().findIndex(q=>q[0]===p[0]&&q[1]===p[1]);selectedAudio=-1;selectedSecondary=false;
    $("selectionName").textContent=`Clip ${clipNumber(selectedPiece)}`;draw();
  }else if(drag && drag.k!==0){selectedPiece=-1;selectedSecondary=drag.k===1;draw();}
};
cv.onpointermove=e=>{
  if(drag?.k!==0||!previewEditSpan)return pointerMoveBase(e);
  const s=ensureSegment(previewEditSpan);scopedView(s,()=>pointerMoveBase(e));clearFinished();draw();
};
for(const evt of ["pointerup","pointercancel","lostpointercapture"])cv.addEventListener(evt,()=>{previewEditSpan=null;});
// Local monitor volume affects preview only, never the encoded soundtrack.
let monitorMuted=false;
function monitorGain(){return monitorMuted?0:+$("monitorVolume").value/100;}
function applyPreviewGain(){
 const g=levels(),m=monitorGain();
 if(window.secondaryMutedByCut?.())g[1]=0;
 for(let n=0;n<2;n++)if(media[n]?.play){
  const target=clamp((n?g[n]:segmentGain(media[0].currentTime,g[0]))*m,0,1);
  if(media[n].volume!==target)media[n].volume=target;
  if(media[n].muted!==!target)media[n].muted=!target;
 }
}
const originalMix=mix;mix=function(){originalMix();applyPreviewGain();};
$("monitorMute").onclick=()=>{monitorMuted=!monitorMuted;$("monitorMute").textContent=monitorMuted?"🔇":"🔊";$("monitorMute").classList.toggle("off37",monitorMuted);$("monitorMute").setAttribute("aria-label",monitorMuted?"Unmute preview":"Mute preview");applyPreviewGain();syncExtraAudio();};
$("monitorVolume").oninput=()=>{applyPreviewGain();syncExtraAudio();};
// Stereo PCM WAV extraction from a decoded video, only for the selected span.
function segmentWav(buf,a,b,name){
  const rate=buf.sampleRate,channels=Math.min(2,buf.numberOfChannels),lo=Math.round(a*rate),hi=Math.round(b*rate),frames=hi-lo;
  if(frames<=0)throw Error("No audio in this segment.");
  if(frames*channels*2>256*1024*1024)throw Error("Split this clip into shorter pieces before detaching audio.");
  const bytes=new ArrayBuffer(44+frames*channels*2),v=new DataView(bytes),str=(i,s)=>{for(let j=0;j<s.length;j++)v.setUint8(i+j,s.charCodeAt(j));};
  str(0,"RIFF");v.setUint32(4,bytes.byteLength-8,true);str(8,"WAVE");str(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,rate,true);v.setUint32(28,rate*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);str(36,"data");v.setUint32(40,frames*channels*2,true);
  const data=Array.from({length:channels},(_,i)=>buf.getChannelData(i));
  for(let i=0;i<frames;i++)for(let c=0;c<channels;c++){const x=clamp(data[c][lo+i]||0,-1,1);v.setInt16(44+(i*channels+c)*2,Math.round(x*(x<0?32768:32767)),true);}
  return new File([bytes],name+".wav",{type:"audio/wav"});
}
let detachingAudio=false;
$("detachAudio").onclick=async()=>{
  if(busy||detachingAudio||!validTrim())return;
  const p=selectedSpan()||(sourceSegments().length===1?sourceSegments()[0]:null);
  if(!p)return showStatus("Select the main video segment whose audio you want to remove.");
  const m=media[0],name=`Clip ${clipNumber(pieces().findIndex(q=>q[0]===p[0]))} audio`;
  if(editForSpan(p)?.detached)return showStatus("Audio already detached from this segment.");
  detachingAudio=true;$("detachAudio").disabled=true;showStatus("Extracting audio locally…");
  const task=taskProgress.begin("Detach audio", "Extracting selected soundtrack…");
  try{
    const buf=await readAudio(m);if(!buf)throw Error("This video has no audio track.");
    if(m!==media[0]||!sourceSegments().some(q=>q[0]===p[0]&&q[1]===p[1]))throw Error("The selected segment changed. Try again.");
    const wav=segmentWav(buf,p[0],p[1],name),s=editForSpan(p)||sourceDefaults();
    cutCommit();await addAudio(wav,name,editTime(p[0]),s.volume/100,null,{skipHistory:true,length:p[1]-p[0],detached:true,anchor:p[0]});
    const edit=ensureSegment(p);edit.mute=true;edit.detached=true;selectedLayer=null;layerPicker.value="none";$("selectionName").textContent=name;$("resetLayer").disabled=true;$("editSelected").disabled=true;tab("mixer");clearFinished();draw();showStatus("Audio moved to its own editable timeline clip. Original video is muted.");
  }catch(e){showStatus("Could not detach audio: "+e.message);}finally{task.end();detachingAudio=false;draw();}
};
// Aspect ratio controls the project canvas; blur belongs to each video segment.
const clipRatioButtons = [];
for(const [key,label] of [["original","Original"],["9:16","9:16"],["1:1","1:1"],["16:9","16:9"],["4:3","4:3"],["3:4","3:4"],["4:5","4:5"],["2:3","2:3"],["9:19.5","Tall phone"],["21:9","21:9"]]){
  const b=document.createElement("button"),shape=document.createElement("span");b.type="button";b.dataset.ratio=key;shape.className="ratioGlyph";const r=key==="original"?1:ratioValue(key);shape.style.width=24*Math.min(1,r)+"px";shape.style.height=24*Math.min(1,1/r)+"px";b.append(shape,document.createTextNode(label));b.onclick=()=>{if(!busy)setCanvasRatio(key);};$("clipRatioChoices").append(b);clipRatioButtons.push(b);
}
$("canvasRatio").onchange=()=>{if(!busy)setCanvasRatio($("canvasRatio").value);};
const clipBlurButtons=[];
for(const [value,label] of [[0,"None"],[25,"Light"],[50,"Medium"],[75,"Strong"],[100,"Maximum"]]){
  const b=document.createElement("button"),sample=document.createElement("span");b.type="button";b.dataset.blur=value;sample.className="blurSample";sample.style.setProperty("--sample-blur",value*.065+"px");b.append(sample,document.createTextNode(label));b.onclick=()=>setSelectedClipBlur(value);$("clipBlurChoices").append(b);clipBlurButtons.push(b);
}
function selectedClipBlur(){const s=clipTrack===0?editForSpan(selectedSpan()):null;return Number((s?.fx||videoFx[clipTrack]).clipBlur)||0;}
function setSelectedClipBlur(value,all=false){
  if(busy||!media[clipTrack]||(clipTrack&&!split))return;
  value=clamp(Math.round(Number(value)||0),0,100);
  if(!all&&selectedClipBlur()===value&&(clipTrack===0?editForSpan(selectedSpan())?.fx||videoFx[0]:videoFx[1]).effect!=="blur")return;
  const apply=f=>{f.clipBlur=value;if(f.effect==="blur")f.effect="none";};
  if(all){cutCommit();videoFx.forEach(apply);for(const s of segmentEdits)apply(s.fx);}
  else{const p=clipTrack===0?selectedSpan():null;if(p){cutCommit();apply(ensureSegment(p).fx);}else if(!clipTrack&&validTrim()){cutCommit();for(const span of sourceSegments())apply(ensureSegment(span).fx);apply(videoFx[0]);}else{cutCommit();apply(videoFx[clipTrack]);}}
  clearFinished();draw();
}
$("clipBlur").oninput=()=>setSelectedClipBlur($("clipBlur").value);
$("clipBlurAll").onclick=()=>setSelectedClipBlur(selectedClipBlur(),true);
function openPreviewOption(id){
  if(busy)return;
  openClipInspector(selectedLayer===1&&split?1:0);
  $(id).scrollIntoView({block:"nearest"});
}
$("previewRatio").onclick=()=>openPreviewOption("ratioHeading");
$("previewBlur").onclick=()=>openPreviewOption("blurHeading");
$("clipBackgroundBlur").onclick=()=>{if(busy)return;setSelectedClipBlur(selectedClipBlur()||50);$("blurHeading").scrollIntoView({block:"nearest"});};
// Middle and Blur background share the same framing. Selecting Middle clears
// only the main track background; clip Blur remains independently editable.
function mainLayoutBackground(value){
 if(busy)return;
 const apply=fx=>{fx.clipBlur=value;if(fx.effect==="blur")fx.effect="none";};
 if(media[0]&&validTrim())cutCommit();
 apply(videoFx[0]);for(const s of segmentEdits)apply(s.fx);
 $("backgroundBlurStrength").value=value;clearFinished();draw();
}
$("middle").onclick=()=>{if(busy)return;setBlur(true);mainLayoutBackground(0);};
$("blurBtn").onclick=()=>{if(busy)return;setBlur(true);mainLayoutBackground(50);};
const layoutNoteBase=updateLayoutNote;
updateLayoutNote=function(){
 layoutNoteBase();
 const fx=editForSpan(spanAtTime(outputTime==null?media[0]?.currentTime||0:start()+outputTime))?.fx||videoFx[0];
 const value=Number(fx.clipBlur)||(fx.effect==="blur"?Number(fx.strength):0);
 $("middle").classList.toggle("active",!split&&blurEnabled&&!value);
 $("blurBtn").classList.toggle("active",!split&&blurEnabled&&!!value);
 $("middle").setAttribute("aria-pressed",String(!split&&blurEnabled&&!value));
 $("blurBtn").setAttribute("aria-pressed",String(!split&&blurEnabled&&!!value));
 if(document.activeElement!==$("backgroundBlurStrength"))$("backgroundBlurStrength").value=value;
 if(!split&&blurEnabled)$("layoutMode").textContent=value?"Normal · blurred background":"Normal · middle";
};
$("backgroundBlurStrength").oninput=()=>{if(!busy)mainLayoutBackground(Number($("backgroundBlurStrength").value)||0);};

const syncClipBlurBase=syncClipInspector;
syncClipInspector=function(){syncClipBlurBase();const active=!!media[clipTrack]&&(!clipTrack||split),v=selectedClipBlur();$("clipBlur").value=v;$("clipBlurLabel").textContent=v+"%";$("clipBlur").disabled=$("clipBlurAll").disabled=!active||busy;for(const b of clipBlurButtons){b.disabled=!active||busy;b.classList.toggle("active",+b.dataset.blur===v);b.setAttribute("aria-pressed",String(+b.dataset.blur===v));}for(const b of clipRatioButtons){b.disabled=busy;b.classList.toggle("active",b.dataset.ratio===canvasRatio);b.setAttribute("aria-pressed",String(b.dataset.ratio===canvasRatio));}};
// Pair every editor slider with exact numeric entry; retain native range input
// and existing input/change handlers, so both editing methods use the same path.
const numericPairs=[];
for(const range of document.querySelectorAll('#tools input[type="range"],.timelineHead input[type="range"],#monitorVolume')){
  const num=document.createElement("input");num.type="number";num.className="exactValue";
  const label=range.id==="clipBlur"?"Blur strength":range.closest("label")?.textContent.trim().replace(/\s+/g," ");num.setAttribute("aria-label",(range.getAttribute("aria-label")||label||range.id||"Value")+" exact value");
  range.after(num);numericPairs.push([range,num]);
  num.addEventListener("change",()=>{if(range.disabled)return;if(num.value===""||!Number.isFinite(num.valueAsNumber)){num.value=range.value;return;}range.value=num.value;range.dispatchEvent(new Event("input",{bubbles:true}));range.dispatchEvent(new Event("change",{bubbles:true}));num.value=range.value;});
  num.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();num.blur();}});
}
function syncNumericPairs(){for(const [range,num] of numericPairs){num.min=range.min;num.max=range.max;num.step=range.step||"1";num.disabled=range.disabled;num.hidden=range.hidden;if(document.activeElement!==num&&num.value!==range.value)num.value=range.value;}}
const drawSegmentBase=draw;
draw=function(){drawSegmentBase();applyPreviewGain();syncNumericPairs();$("detachAudio").disabled=busy||detachingAudio||!validTrim()||(!selectedSpan()&&sourceSegments().length!==1)||!!editForSpan(selectedSpan()||sourceSegments()[0])?.detached;};
document.addEventListener("input",syncNumericPairs);document.addEventListener("change",syncNumericPairs);
draw();

// Escape uses the same clear path as clicking unused workspace space.
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!busy&&!document.querySelector("dialog[open]")&&hasEditorSelection())clearSelection();});
