"use strict";
(()=>{
 const main=document.querySelector('main'),desktop=matchMedia('(min-width:981px)');
 const svg=d=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="'+d+'"/></svg>';
 const paths=['M2 6h8l2 3h10v11H2z M2 9h20',pages.headline[1],pages.mixer[1],'M10 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z M19 2v6m-3-3h6','M4 17L17 4l3 3L7 20z M12 9l3 3M4 3v6M1 6h6',pages.quality[1]];
 document.querySelectorAll('#topTabs button').forEach((b,i)=>b.insertAdjacentHTML('afterbegin',svg(paths[i])));
 $('quickMain').firstElementChild.innerHTML=svg('M3 5h18v14H3z M12 8v8m-4-4h8');
 $('quickGameplay').firstElementChild.innerHTML=svg('M7 6h10q4 0 5 12l-2 1-5-4H9l-5 4-2-1Q3 6 7 6z M8 9v5m-2-3h4m5 1h1m1-2h1');
 document.querySelector('.quickStartTitle').textContent='Source slots';
 // The NStudio logo and name open the project home (no separate home button).
 const identity=document.querySelector('.identity');identity.id='home34';identity.setAttribute('role','button');identity.tabIndex=0;identity.title='Back to editor';identity.setAttribute('aria-label','NStudio, back to editor');
 // v1.0 + creator credit, shown in the header, bottom bar, Projects, Export and the tab title.
 const VERSION='1.0',CREDIT='MADE BY n1r0ntv';window.NSTUDIO_VERSION=VERSION;
 identity.querySelectorAll('small:not([class])').forEach(s=>s.remove());
 identity.querySelector('strong').insertAdjacentHTML('afterend','<small class="ver37">v'+VERSION+'</small><small class="by37">'+CREDIT+'</small>');
 document.querySelector('.row.hint')?.insertAdjacentHTML('beforeend','<small class="credit37">NStudio v'+VERSION+' · '+CREDIT+'</small>');
 // Every tool page (Layout, Gameplay, Streamers, Audio, Captions, Export, Publish,
 // AI Studio, Projects...), every popup window and the media bin get the credit line.
 const creditLine='<p class="credit37 block37">NStudio v'+VERSION+' · '+CREDIT+'</p>';
 const stamp=el=>{if(el&&!el.querySelector(':scope > .credit37'))el.insertAdjacentHTML('beforeend',creditLine);};
 document.querySelectorAll('#tools > section, dialog').forEach(stamp);
 new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes)if(n.nodeType===1){if(n.matches('dialog,#tools > section'))stamp(n);n.querySelectorAll?.('dialog').forEach(stamp);}}).observe(document.body,{childList:true,subtree:true});
 window.nstudioCreditStamp37=()=>{stamp($('bin34'));};
 document.title='NStudio v'+VERSION+' · '+CREDIT;
 // The real version comes from dist/version.json (bumped by each update);
 // after an auto-update, say once what is new.
 fetch('version.json',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(info=>{
  if(!info?.version)return;
  const v=String(info.version).replace(/\.0$/,'');window.NSTUDIO_VERSION=v;
  document.querySelectorAll('.ver37').forEach(e=>e.textContent='v'+v);
  document.querySelectorAll('.credit37').forEach(e=>e.textContent=e.textContent.replace(/v[\d.]+/,'v'+v));
  document.title=document.title.replace(/v[\d.]+/,'v'+v);
  const app=document.querySelector('#projectDetails34 dd');if(app)app.textContent='NStudio v'+v+' · '+CREDIT; // Details panel, filled before this answer
  try{const seen=localStorage.getItem('nstudioSeenVersion');localStorage.setItem('nstudioSeenVersion',v);
   if(seen&&seen!==v&&info.notes)$('msg').textContent='Updated to NStudio v'+v+'. '+info.notes;}catch{}
 }).catch(()=>{});
 identity.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();identity.click()}});
 identity.insertAdjacentHTML('afterend','<button class="wide34" id="streamers34" title="Browse Kick and Twitch clips">'+svg(pages.streamers[1])+' Streamers</button>');
 $('streamers34').onclick=()=>{
  if(busy)return;
  const leaving=!$('streamers').hidden;
  if(!leaving&&previewClock()?.paused===false)stopEditorPlayback();
  tab(leaving?'frame':'streamers');
 };
 document.querySelector('.actions').insertAdjacentHTML('afterbegin','<button class="wide34" id="left34" title="Toggle media bin">'+svg('M2 4h20v16H2z M9 4v16')+'</button><button class="wide34" id="right34" title="Toggle inspector">'+svg('M2 4h20v16H2z M15 4v16')+'</button>');
 $('leftPanel').insertAdjacentHTML('beforeend','<div id="bin34"><div class="bar34"><b>Project media</b><button id="import34">＋ Import</button></div><input hidden type="file" id="files34" accept="audio/*,video/*,image/*" multiple><div id="assets34"></div><small>Click a file to add it. Shift-click for secondary video.</small></div>'); window.nstudioCreditStamp37?.();
 main.insertAdjacentHTML('beforeend','<div id="dock34"><button id="tools34">Properties</button><button id="layers34">Layers</button></div><aside id="inspector34" hidden></aside><i class="grip34" id="gripL"></i><i class="grip34" id="gripR"></i>');
 const persist=(key,v)=>{try{localStorage.setItem('desk34/'+key,v)}catch{}};
 for(const [side,id] of [['left','L'],['right','R']]){
  const grip=$('grip'+id),prop='--'+side+'34';
  const set=v=>main.style.setProperty(prop,clamp(v,innerWidth<1200?(side==='left'?300:250):(side==='left'?345:275),innerWidth*.365)+'px');
  function fit(){
   let saved;try{saved=Number(localStorage.getItem('desk34/'+id))}catch{}
   set(saved||innerWidth*(id==='L' ? .32 : .29));
  }
  fit();window.addEventListener('resize',fit);
  $(side+'34').onclick=()=>main.classList.toggle('fold'+id);
  grip.onpointerdown=e=>{grip.setPointerCapture(e.pointerId);grip.onpointermove=m=>set(id==='L'?m.clientX:innerWidth-m.clientX)};
  grip.onlostpointercapture=()=>{grip.onpointermove=null;persist(id,parseFloat(main.style.getPropertyValue(prop)))};
 }
 $('dock34').insertAdjacentHTML('afterbegin','<button id="detailsTab34">Details</button>');
 main.insertAdjacentHTML('beforeend','<aside id="projectDetails34"><dl></dl><button id="modify34">Modify</button></aside>');
 const details=$('projectDetails34');
 function refreshDetails(){
  const dims=exportDimensions();
  const values={'App':'NStudio v'+(window.NSTUDIO_VERSION||'1.0')+' · MADE BY n1r0ntv','Motto':'Made by a Clipper for a Clipper','Name':$('workspaceName').textContent,'Storage':'On this PC','Main video':media[0]?.file?.name||'None','Secondary':media[1]?.file?.name||'None','Aspect ratio':canvasRatio,'Resolution':dims.width+' × '+dims.height,'Frame rate':(+$('fps').value||sourceRate)+' fps','Duration':formatTime(previewDuration()),'Recovery':$('recoveryEnabled').checked?'On':'Off'};
  const list=details.querySelector('dl');list.replaceChildren();
  for(const [k,v] of Object.entries(values)){
   const a=document.createElement('dt'),b=document.createElement('dd');a.textContent=k;b.textContent=v;list.append(a,b);
  }
 }
 function showDetails(){
  switchDock(false);main.classList.add('detailsMode');
  $('detailsTab34').classList.add('active');$('tools34').classList.remove('active');refreshDetails();
 }
 $('detailsTab34').onclick=showDetails;$('modify34').onclick=()=>tab('frame');
 new MutationObserver(()=>{if(main.classList.contains('detailsMode'))refreshDetails()}).observe($('workspaceName'),{childList:true,subtree:true,characterData:true});
 const headerSlot=document.createComment('editor categories');$('topTabs').before(headerSlot);
 function layout(){
  const dock=desktop.matches&&!main.matches('.fullWidth,.publishingWorkspace,.foldL');
  if(dock&&$('topTabs').parentNode!==$('leftPanel'))$('leftPanel').prepend($('topTabs'));
  if(!dock&&$('topTabs').parentNode===$('leftPanel'))headerSlot.after($('topTabs'));
 }
 new MutationObserver(layout).observe(main,{attributes:true,attributeFilter:['class']});
 window.addEventListener('resize',layout);layout();
 const originalUpdate=updateTimeline;
 let previous=null;
 updateTimeline=()=>{
  originalUpdate();
  const empty=!media[0]&&!media[1];
  main.classList.toggle('empty34',empty);
  if(previous!==media[0]){
   previous=media[0];
   if(main.classList.contains('detailsMode'))switchDock(false);
  }
 };
 function switchDock(layers){
  main.classList.remove('detailsMode');$('detailsTab34').classList.remove('active');
  main.classList.remove('foldR');
  main.classList.toggle('layerMode',layers);
  $('inspector34').hidden=!layers;
  $('tools34').classList.toggle('active',!layers);
  $('layers34').classList.toggle('active',layers);
 }
 $('layers34').onclick=()=>switchDock(true);
 $('tools34').onclick=()=>switchDock(false);
 window.deskPage=id=>{
  switchDock(false);main.dataset.page=id;
  $('streamers34').setAttribute('aria-pressed',String(id==='streamers'));
  $('streamers34').title=id==='streamers'?'Return to editor':'Browse Kick and Twitch clips';
 };
 desktop.onchange=()=>switchDock(false);
 deskPage('frame');updateTimeline();if(desktop.matches&&!media[0])showDetails();
 const extra=[['Transitions','M2 5h20v14H2z M2 5l20 14M2 19L22 5'],['Captions',pages.words[1]],['Filters','M10 12a5 5 0 1 1 4 0M12 18a5 5 0 1 1-5-8M12 18a5 5 0 1 0 5-8'],['Adjustment','M3 6h6m4 0h8M3 12h11m4 0h3M3 18h3m4 0h11M9 4v4m6 2v4m-8 2v4']];
 for(const [name,path] of extra){
  const b=document.createElement('button');b.id='toptab_'+name.toLowerCase();b.className='topTab category34';b.innerHTML=svg(path)+name;b.onclick=()=>name==='Captions'?tab('words'):window.openLooks(name);$('toptab_ai').before(b);
 }
 $('toptab_text').before($('toptab_audio'));
 const icons={
  trimUndo:'M9 5L3 11l6 6M3 11h12a6 6 0 0 1 6 6v2',
  trimRedo:'M15 5l6 6-6 6m6-6H9a6 6 0 0 0-6 6v2',
  splitAt:'M12 2v20M9 6H3v12h6m6 0h6V6h-6',
  deleteSegment:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7',
  detachAudio:'M3 10h4l5-5v14l-5-5H3zM16 8l6 8m0-8-6 8',
  saveCover:'M3 6h5l2-3h4l2 3h5v14H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0'
 };
 for(const [id,path] of Object.entries(icons)){
  const b=$(id);b.classList.add('icon34');b.setAttribute('aria-label',b.textContent);
  b.style.setProperty('--icon34','url("data:image/svg+xml,'+encodeURIComponent(svg(path).replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" '))+'")');
 }

 const files=[];
 const binEmpty=document.createElement('button');
 binEmpty.id='emptyBin34';
 binEmpty.innerHTML=svg('M12 16V3m-5 5 5-5 5 5M3 14v6h18v-6')+'<strong>Import</strong><span>Drag and drop videos, photos and audio here</span>';
 binEmpty.onclick=()=>$('files34').click();
 $('assets34').before(binEmpty);
 $('import34').insertAdjacentHTML('beforebegin','<button id="clearBin34" title="Clear bin without changing the timeline" hidden>Clear bin</button>');
 $('clearBin34').onclick=()=>{
  for(const v of $('assets34').querySelectorAll('img,video'))URL.revokeObjectURL(v.src);
  $('assets34').replaceChildren();files.length=0;binEmpty.hidden=false;$('clearBin34').hidden=true;
 };
 const bin=$('bin34');
 function kindOf(file){
  const type=file.type.split('/')[0];
  if(['audio','video','image'].includes(type))return type;
  if(/\.(mp4|mov|webm|mkv|m4v)$/i.test(file.name))return 'video';
  if(/\.(mp3|wav|m4a|aac|flac|ogg|opus)$/i.test(file.name))return 'audio';
  return '';
 }
 async function place(file,second,track,at=previewPosition(),laneId){
  if(!file||busy||projectOperation)return;
  const kind=kindOf(file);
  const destination=second?'secondary':'main';
  if(track==='audio'&&kind!=='audio')return showStatus('Drop an audio file on Audio. Use Remove audio to detach sound from a video.');
  if(track==='captions'||track==='caption')return showStatus('Open Captions to edit subtitle tracks.');
  try{
   if(kind==='audio'){
    if(!validTrim())return showStatus('Add a main video before placing audio.');
    const time=clamp(at,0,Math.max(0,editedDuration()-.05));
    await addAudio(file,file.name,time,.8);
    composition.releaseOverlay();
    focusTimeline('audio',extraAudioTracks.length-1);
    showStatus('Audio added at '+time.toFixed(2)+' s.');
   }else if(!second&&kind==='image'&&media[0]){
    await composition.image(file,at,laneId);
   }else if(kind==='video'||kind==='image'){
    if(await dropTimelineFile(destination,file)){
     composition.releaseOverlay();
     selectLayer(second?1:0);
     draw();
    }
   }else showStatus('Choose a supported video, image or audio file.');
  }catch(e){showStatus(e.message)}
 }
 function collect(list){
  for(const f of list){
   if(!f||!kindOf(f)||files.includes(f))continue;
   files.push(f);binEmpty.hidden=true;$('clearBin34').hidden=false;
   const b=document.createElement('button'),label=document.createElement('span');
   label.textContent=f.name;b.title=f.name;
   if(kindOf(f)==='audio')b.innerHTML=svg(pages.mixer[1]);
   else{
    const v=document.createElement(f.type.startsWith('image')?'img':'video');
    v.src=URL.createObjectURL(f);v.muted=true;v.preload='metadata';v.draggable=false;
    b.append(v);
   }
   b.append(label);b.onclick=e=>place(f,e.shiftKey);b.draggable=true;
   b.ondragstart=e=>{
    dragging=f;
    e.dataTransfer.effectAllowed='copy';
    e.dataTransfer.setData('application/x-nstudio',f.name);
   };
   b.ondragend=()=>{dragging=null;clearHighlight()};
   $('assets34').append(b);
  }
 }
 $('import34').onclick=()=>$('files34').click();
 $('files34').onchange=e=>{collect(e.target.files);e.target.value=''};
 bin.ondragover=e=>{e.preventDefault();bin.classList.add('drag34')};
 bin.ondragleave=e=>{if(!bin.contains(e.relatedTarget))bin.classList.remove('drag34')};
 bin.ondrop=e=>{bin.classList.remove('drag34');e.preventDefault();e.stopPropagation();collect(e.dataTransfer.files)};
 let dragging=null,highlighted=null;
 function clearHighlight(){
  highlighted?.classList.remove('dropReady');
  highlighted=null;
 }
 // Derive the position from the real lane, including horizontal scroll and zoom.
 for(const ev of ['dragover','drop'])document.addEventListener(ev,e=>{
  const native=e.dataTransfer.types.includes('Files');
  if(!native&&!dragging)return;
  let row=e.target.closest('[data-track],#stage,.overlayRow');
  if(!row&&e.target.closest('#trackScroll34'))row=document.querySelector('[data-track="main"]');
  if(!row){clearHighlight();return}
  e.preventDefault();e.stopImmediatePropagation();
  if(busy||projectOperation){clearHighlight();return}
  const target=row.dataset.track;
  const lane=row.querySelector('.trackBody');
  const bounds=lane?.getBoundingClientRect();
  const at=bounds?.width?clamp((e.clientX-bounds.left)/bounds.width,0,1)*previewDuration():previewPosition();
  if(ev==='dragover'){
   if(row!==highlighted){clearHighlight();highlighted=row;row.classList.add('dropReady')}
   e.dataTransfer.dropEffect='copy';
   return;
  }
  clearHighlight();
  const incoming=native?Array.from(e.dataTransfer.files):[dragging];
  const file=incoming[0];
  dragging=null;
  if(!file)return;
  if(incoming.length>1){
   collect(incoming);
   showStatus('Files imported into Project media. Drag each one to a track.');
   return;
  }
  if(row.classList.contains('overlayRow')&&kindOf(file)!=='image'){
   showStatus('Drop a still image here, or use Main, Secondary or Audio.');
   return;
  }
  place(file,target==='secondary'||(!target&&e.shiftKey),target,at,row.dataset.kind==='Still'?row.dataset.lane:undefined);
 },true);
 document.addEventListener('dragleave',e=>{
  if(highlighted&&!highlighted.contains(e.relatedTarget))clearHighlight();
 });
 // Restore the placed media without changing the project storage schema.
 window.restoreDeskMedia=snap=>{
  $('clearBin34').click();
  collect([...(snap.files||[]),...(snap.timelineV2?.tracks||[]).map(a=>a.file),
    ...(snap.timelineV2?.layers34||[]).map(x=>x.file)]);
 };
 // Logo = home = the editor (preview + timeline). The old project-hub popup was
 // removed at the user's request; saved projects and "Recover last edit" remain
 // in Projects (header button / Media > Projects).
 $('home34').onclick=()=>{
  if(busy)return;
  if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});
  for(const d of document.querySelectorAll('dialog[open]'))d.close();
  tab('frame');
  if(!desktop.matches)$('mobileEditorBack')?.click();
 };
 $('quality').querySelector('h2').insertAdjacentHTML('afterend','<div class="row"><button id="short34">TikTok / Reels</button><button id="tube34">YouTube</button></div><button id="close34">Return to NStudio</button>');
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!busy&&desktop.matches&&main.dataset.page==='quality'&&!document.querySelector('dialog[open]'))tab('frame');
 });
 $('close34').onclick=()=>tab('frame');
 for(const [id,ratio,rate] of [['short34','9:16',12],['tube34','16:9',20]])$(id).onclick=()=>{
  bestRate=false;setCanvasRatio(ratio);$('res').value='1080';
  // As smooth as the clip itself, up to the 60 fps these sites take.
  const fps=sourceRate>55?60:sourceRate>45?50:30;$('fps').value=String(fps);$('rate').value=fps>30?Math.round(rate*1.5):rate;estimate();draw()
 };
})();
