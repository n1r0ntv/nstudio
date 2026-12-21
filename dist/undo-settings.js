// v1.0: Undo / Redo for editing settings (sliders, checkboxes, dropdowns, text boxes, clip position,
// effects, watermark, headline, captions style...). Trims and cuts keep their own history; this file
// slots settings changes into the same Undo / Redo buttons and Ctrl+Z / Ctrl+Y, in the order they happened.
(function(){
 const tools=document.getElementById("tools");if(!tools)return;
 const SKIP_IN="#publish,#bufferSettings,#published,#streamers,#aiClips,#captionTimelinePanel,#projects,#nDialog37,dialog";
 const SKIP_ID=/^(recoveryEnabled|projectsList|slot|link|projectName|canvasRatio|timelinePanelHeight|monitorVolume|zoom|trackArea|cues|seek|clipTarget|fxTarget|gameTarget|target|gameFilter|gameSearch|bannerSearch|bannerPreset|tagPlatform|socialPreviewPlatform|socialSeek|ytLink.*|kick.*|music.*|aiClip.*|caption(Source|Model)|buffer.*)$/;
 const inClip=el=>!!el.closest("#clipEdit");
 const tracked=el=>el&&el.id&&/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)&&el.type!=="file"&&el.type!=="button"&&!SKIP_ID.test(el.id)&&!el.closest(SKIP_IN)&&tools.contains(el);
 const valueOf=el=>el.type==="checkbox"||el.type==="radio"?el.checked:el.value;
 const controls=()=>[...tools.querySelectorAll("input,select,textarea")].filter(tracked);
 const clone=v=>{try{return structuredClone(v)}catch{return v==null?v:JSON.parse(JSON.stringify(v))}};
 function snapshot(){
  const inputs={};for(const el of controls())inputs[el.id]=valueOf(el);
  return {inputs,
   views:typeof views!=="undefined"?clone(views):null,
   fx:typeof videoFx!=="undefined"?clone(videoFx):null,
   seg:typeof snapshotSegmentEdits==="function"?snapshotSegmentEdits():null};
 }
 const same=(a,b)=>JSON.stringify(a.inputs)===JSON.stringify(b.inputs)&&JSON.stringify(a.views)===JSON.stringify(b.views)&&JSON.stringify(a.fx)===JSON.stringify(b.fx)&&JSON.stringify(a.seg)===JSON.stringify(b.seg);
 let past=[],future=[],redoKinds=[],baseline=null,pending=null,applying=false,source=null;
 const marks=()=>({cl:typeof cutHistory!=="undefined"?cutHistory.length:0,ct:typeof cutHistory!=="undefined"?cutHistory[cutHistory.length-1]:null,tl:typeof trimPast!=="undefined"?trimPast.length:0,tt:typeof trimPast!=="undefined"?trimPast[trimPast.length-1]:null});
 const laterThan=m=>{const n=marks();return n.cl>m.cl||(n.cl===m.cl&&n.ct!==m.ct)||n.tl>m.tl||(n.tl===m.tl&&n.tt!==m.tt);};
 function resetIfNewVideo(){const m=typeof media!=="undefined"?media[0]:null;if(m!==source){source=m;past=[];future=[];redoKinds=[];pending=null;baseline=snapshot();refreshButtons();}}
 function begin(e){if(applying||!tracked(e.target))return;resetIfNewVideo();if(!pending)pending=snapshot();}
 function commit(e){
  if(applying||!tracked(e.target))return;
  resetIfNewVideo();
  // Let the control's own handler run first, then record what changed.
  setTimeout(()=>{
   const before=pending||baseline,now=snapshot();pending=null;baseline=now;
   if(!before||same(before,now))return;
   before.marks=marks();past.push(before);if(past.length>60)past.shift();future=[];redoKinds=[];
   refreshButtons();
  },0);
 }
 for(const t of ["pointerdown","focusin","keydown"])tools.addEventListener(t,begin,true);
 tools.addEventListener("change",commit,true);
 // Range sliders driven by code (no pointer) still need a starting point.
 setTimeout(()=>{baseline=snapshot();},1500);setInterval(()=>{if(!applying)resetIfNewVideo();},700);
 function apply(state){
  applying=true;
  try{
   for(const el of controls()){
    if(!(el.id in state.inputs))continue;
    const want=state.inputs[el.id];if(valueOf(el)===want)continue;
    if(el.type==="checkbox"||el.type==="radio")el.checked=want;else el.value=want;
    if(inClip(el))continue; // clip panel mirrors other settings; it is refreshed below
    el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}));
   }
   if(state.views&&typeof views!=="undefined")for(let i=0;i<state.views.length;i++)views[i]=clone(state.views[i]);
   if(state.fx&&typeof videoFx!=="undefined")videoFx=clone(state.fx);
   if(state.seg&&typeof restoreSegmentEdits==="function")restoreSegmentEdits(state.seg);
   try{typeof mix==="function"&&mix()}catch{}
   try{typeof syncClipInspector==="function"&&syncClipInspector()}catch{}
   try{typeof clearFinished==="function"&&clearFinished()}catch{}
   try{typeof changeCuts==="function"?changeCuts():draw()}catch{try{draw()}catch{}}
  }finally{applying=false;baseline=snapshot();}
 }
 const undoBtn=document.getElementById("trimUndo"),redoBtn=document.getElementById("trimRedo");
 const oldUndo=undoBtn.onclick,oldRedo=redoBtn.onclick;
 undoBtn.onclick=e=>{
  if(typeof busy!=="undefined"&&busy)return;
  const top=past[past.length-1];
  if(top&&!laterThan(top.marks)){
   const now=snapshot();now.marks=top.marks;future.push(now);apply(past.pop());redoKinds.push({k:"s",m:marks()});
   showStatus?.("Undid the last settings change.");
  }else{oldUndo?.call(undoBtn,e);redoKinds.push({k:"o"});}
  refreshButtons();
 };
 redoBtn.onclick=e=>{
  if(typeof busy!=="undefined"&&busy)return;
  const k=redoKinds.pop();
  if(k?.k==="s"){
   const n=marks();if(n.cl!==k.m.cl||n.tl!==k.m.tl||!future.length){future=[];redoKinds=[];refreshButtons();return;}
   const now=snapshot();now.marks=marks();past.push(now);apply(future.pop());
   showStatus?.("Redid the settings change.");
  }else oldRedo?.call(redoBtn,e);
  refreshButtons();
 };
 // Other scripts set the buttons' disabled state from their own history; keep them usable for settings too.
 let fixing=false;
 function refreshButtons(){
  if(fixing)return;fixing=true;
  const b=typeof busy!=="undefined"&&busy;
  if(!b&&past.length&&undoBtn.disabled)undoBtn.disabled=false;
  if(!b&&redoKinds.length&&redoKinds[redoKinds.length-1].k==="s"&&future.length&&redoBtn.disabled)redoBtn.disabled=false;
  fixing=false;
 }
 new MutationObserver(refreshButtons).observe(undoBtn,{attributes:true,attributeFilter:["disabled"]});
 new MutationObserver(refreshButtons).observe(redoBtn,{attributes:true,attributeFilter:["disabled"]});
 window.nstudioSettingsHistory={get past(){return past.length},get future(){return future.length}};
})();
