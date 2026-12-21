"use strict";
// v35 timeline additions: cursor-anchored zoom, fit, delete left/right of the
// playhead (CapCut Q/W) and a waveform on main clips that still carry audio.
// Everything goes through the existing cut history, so undo/redo and project
// save keep working unchanged. No project format changes.
(()=>{
 const svg=d=>'<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="'+d+'"/></svg>';
 const zoom=$('timelineZoom'),scroll=$('trackScroll34')||timeline.parentElement;
 const body=()=>timeline.querySelector('.trackBody');

 // ---------- Zoom ----------
 function zoomMax(){
  // Allow roughly 1.5 s across the visible lanes, between 10x and 100x.
  const d=previewDuration();
  return clamp(Math.ceil(d/1.5),10,100)||10;
 }
 function syncZoomRange(){
  const max=String(zoomMax());
  if(zoom.max!==max){zoom.max=max;if(+zoom.value>+max)setZoom(+max);}
  zoom.step=+max>20?'0.5':'0.25';
  zoomOut.disabled=+zoom.value<=1.0001;
  zoomIn.disabled=+zoom.value>=+zoom.max-1e-4;
  fit.disabled=+zoom.value<=1.0001&&!scroll.scrollLeft;
 }
 // Keep the timeline time under clientX at the same screen position.
 function setZoom(value,clientX){
  const b=body();
  value=clamp(value,1,+zoom.max||10);
  if(!b){zoom.value=value;timeline.style.width=100*value+'%';return;}
  const before=b.getBoundingClientRect();
  const x=clientX??clamp(playhead.getBoundingClientRect().left,before.left,before.right);
  const frac=before.width?(x-before.left)/before.width:0;
  zoom.value=value;
  timeline.style.width=100*value+'%';
  const after=b.getBoundingClientRect();
  scroll.scrollLeft+=after.left+frac*after.width-x;
  syncZoomRange();
 }
 scroll.addEventListener('wheel',e=>{
  // Ctrl/Cmd + wheel (and trackpad pinch, which reports ctrlKey) zooms like CapCut.
  if(!(e.ctrlKey||e.metaKey)||!e.deltaY)return;
  e.preventDefault();
  setZoom(+zoom.value*Math.exp(-clamp(e.deltaY,-120,120)*0.0045),e.clientX);
 },{passive:false});
 // The slider keeps its original handler; just keep the buttons in step.
 zoom.addEventListener('input',syncZoomRange);
 const mk=(id,title,path,fn)=>{
  const b=document.createElement('button');b.type='button';b.id=id;b.title=title;b.setAttribute('aria-label',title);
  b.className='icon34 zoomBtn35';b.textContent=title;
  b.style.setProperty('--icon34','url("data:image/svg+xml,'+encodeURIComponent(svg(path))+'")');
  b.onclick=fn;return b;
 };
 const zoomOut=mk('zoomOut35','Zoom out timeline (Ctrl+-)','M5 12h14',()=>setZoom(+zoom.value/1.5));
 const zoomIn=mk('zoomIn35','Zoom in timeline (Ctrl+=)','M12 5v14M5 12h14',()=>setZoom(+zoom.value*1.5));
 const fit=mk('zoomFit35','Fit whole edit in view (Ctrl+0)','M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',()=>{setZoom(1);scroll.scrollLeft=0;syncZoomRange();});
 const label=$('timelineZoomLabel');
 label.before(zoomOut);label.after(zoomIn,fit);

 // ---------- Delete left / right of the playhead ----------
 function trimAudioSide(side){
  const a=extraAudioTracks[selectedAudio];if(!a)return false;
  const len=audioLength(a),t=previewPosition()-a.at;
  // Playhead not over the selected audio clip: act on the video under it instead.
  if(t<=.05||t>=len-.05)return false;
  cutCommit();
  if(side==='left'){
   a.offset=a.loop?(a.offset+t)%a.duration:a.offset+t;
   a.at+=t;
   if(Number.isFinite(a.anchor))a.anchor=sourceAt(a.at);
   a.length=len-t;a.fadeIn=0;
  }else{a.length=t;a.fadeOut=0;}
  clearFinished();syncExtraAudio(true);draw();
  showStatus(side==='left'?'Removed audio before the playhead.':'Removed audio after the playhead.');
  return true;
 }
 function deleteSide(side){
  if(busy)return;
  if(selectedAudio>=0&&selectedPiece<0&&trimAudioSide(side))return;
  if(!media[0]||!validTrim())return showStatus('Add a main video first.');
  // Cut on a real source frame boundary so no partial frame is left behind.
  const rate=sourceRate>0?sourceRate:30;
  const t=Math.round(Math.round(media[0].currentTime*rate)/rate*1e6)/1e6;
  const p=sourceSegments().find(([a,b])=>t>a+.05&&t<b-.05);
  if(!p)return showStatus('Move the playhead inside a main clip.');
  const part=side==='left'?[p[0],t]:[t,p[1]];
  if(editedDuration()-(part[1]-part[0])<.1)return showStatus('Keep at least 0.1 seconds of video.');
  const editAt=editTime(p[0]);
  if(!media[0].paused)$('play').click();
  cutCommit();
  selectedAudio=-1;selectedSecondary=false;
  if(typeof splitSegmentEdit==='function')splitSegmentEdit(p,t);
  cutPoints.push(t);removedRanges.push(part);normalizeRemoved();
  if(typeof normalizeSegmentEdits==='function')normalizeSegmentEdits();
  // Leave the playhead on the clip that remains, like the reference workflow.
  const keep=side==='left'?[t,p[1]]:[p[0],t];
  selectedPiece=pieces().findIndex(x=>Math.abs(x[0]-keep[0])<1e-4&&Math.abs(x[1]-keep[1])<1e-4);
  changeCuts();
  // The playhead stays on the cut: start of what remains (left) or its end (right).
  $('seek').value=side==='left'?editAt:Math.min(editedDuration(),editAt+keep[1]-keep[0]);
  $('seek').oninput();
  showStatus(side==='left'?'Deleted the part before the playhead. Undo restores it.':'Deleted the part after the playhead. Undo restores it.');
 }
 const left=mk('deleteLeft35','Delete left of playhead (Q)','M4 4v16M8 12h12M8 12l4-4M8 12l4 4',()=>deleteSide('left'));
 const right=mk('deleteRight35','Delete right of playhead (W)','M20 4v16M16 12H4M16 12l-4-4M16 12l-4 4',()=>deleteSide('right'));
 left.classList.replace('zoomBtn35','side35');right.classList.replace('zoomBtn35','side35');
 $('splitAt').after(left,right);
 // Make the new actions rebindable like every other shortcut.
 for(const [id,name,key,target] of [['deleteLeft','Delete left of playhead','Q','deleteLeft35'],['deleteRight','Delete right of playhead','W','deleteRight35']]){
  if(shortcutDefinitions.some(x=>x[0]===id))continue;
  shortcutDefinitions.splice(shortcutDefinitions.findIndex(x=>x[0]==='deleteAlt')+1,0,[id,name,key,target]);
  shortcutDefaults[id]=key;
  let saved;try{saved=JSON.parse(localStorage.getItem(shortcutStoreKey)||'null')}catch{}
  const want=saved&&Object.hasOwn(saved,id)&&validShortcut(saved[id])?saved[id]:key;
  shortcutBindings[id]=want&&!Object.entries(shortcutBindings).some(([o,k])=>o!==id&&k===want)?want:null;
 }
 // Selection-preserving controls (outside-click deselect skips these).
 if(typeof selectionActions!=='undefined')for(const id of ['deleteLeft35','deleteRight35','zoomIn35','zoomOut35','zoomFit35'])selectionActions.add(id);
 renderShortcuts();

 document.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.altKey||busy)return;
  if(e.target?.isContentEditable||/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName||'')||document.querySelector('dialog[open]'))return;
  const k=e.key;
  if(k==='='||k==='+'){e.preventDefault();setZoom(+zoom.value*1.5);}
  else if(k==='-'||k==='_'){e.preventDefault();setZoom(+zoom.value/1.5);}
  else if(k==='0'&&!e.shiftKey){e.preventDefault();fit.click();}
 },true);

 // ---------- Main clip waveform ----------
 let source=null,peaks=null,rate=100,token=0,drawnKey='';
 async function analyse(m,id){
  let input;
  try{
   const M=await MB;input=await openInput(m.file);
   const track=await input.getPrimaryAudioTrack();
   if(!track||!await track.canDecode()||id!==token)return;
   const dur=Math.max(m.duration||0,await track.computeDuration());
   // Long files keep about 60k bins at most.
   rate=dur>600?Math.max(10,Math.floor(60000/dur)):100;
   const out=new Float32Array(Math.ceil(dur*rate)+1);
   for await(const {buffer,timestamp} of new M.AudioBufferSink(track).buffers()){
    if(id!==token)return;
    const sr=buffer.sampleRate,chs=Math.min(2,buffer.numberOfChannels);
    const data=[];for(let c=0;c<chs;c++)data.push(buffer.getChannelData(c));
    for(let i=0;i<buffer.length;i+=4){
     let v=0;for(const d of data){const x=Math.abs(d[i]);if(x>v)v=x;}
     const bin=Math.floor((timestamp+i/sr)*rate);
     if(bin>=0&&bin<out.length&&v>out[bin])out[bin]=v;
    }
   }
   if(id===token){peaks=out;drawnKey='';paint();}
  }catch(err){console.debug('Waveform unavailable',err?.message)}
  finally{input?.dispose()}
 }
 function spanKey(){
  const spans=pieces();
  return [...$('mainTrack').querySelectorAll('.segment')].map(b=>{
   const p=spans[+b.dataset.piece],s=p&&editForSpan(p);
   return b.dataset.piece+':'+b.clientWidth+':'+(s?.detached?'d':s?.mute?'m':'a')+':'+(p||[]).join(',');
  }).join('|')+'|'+(peaks?peaks.length:0);
 }
 function paint(){
  if(source!==media[0]){
   source=media[0];peaks=null;token++;drawnKey='';
   for(const c of $('mainTrack').querySelectorAll('canvas.wave35'))c.remove();
   if(source?.file&&source.duration)analyse(source,token);
   return;
  }
  if(!peaks)return;
  const key=spanKey();
  if(key===drawnKey&&$('mainTrack').querySelector('canvas.wave35'))return;
  drawnKey=key;
  const spans=pieces();
  for(const b of $('mainTrack').querySelectorAll('.segment')){
   b.querySelector('canvas.wave35')?.remove();
   const p=spans[+b.dataset.piece];if(!p)continue;
   const s=editForSpan(p);
   if(s?.detached)continue; // audio moved to its own track: nothing to show here
   const w=Math.max(1,Math.min(4096,Math.round(b.clientWidth*(devicePixelRatio||1)))),h=Math.round(14*(devicePixelRatio||1));
   const cv=document.createElement('canvas');cv.className='wave35'+(s?.mute?' muted35':'');cv.width=w;cv.height=h;
   const c=cv.getContext('2d');c.fillStyle=s?.mute?'#7d8c8a':'#bfffee';
   const len=p[1]-p[0];
   for(let x=0;x<w;x++){
    const a=Math.floor((p[0]+len*x/w)*rate),z=Math.max(a+1,Math.floor((p[0]+len*(x+1)/w)*rate));
    let v=0;for(let i=a;i<z&&i<peaks.length;i++)if(peaks[i]>v)v=peaks[i];
    const bar=Math.max(1,Math.round(Math.sqrt(v)*h));
    c.fillRect(x,h-bar,1,bar);
   }
   b.append(cv);
  }
 }
 let timer;const schedule=()=>{clearTimeout(timer);timer=setTimeout(paint,60)};
 new MutationObserver(schedule).observe($('mainTrack'),{childList:true});
 new ResizeObserver(schedule).observe($('mainTrack'));
 window.nstudioWaveformReady=()=>!!peaks;
 // Audio clip waveforms are sized to their width; rebuild them after zooming.
 let audioWidth=0,audioTimer;
 new ResizeObserver(()=>{
  const w=$('audioTrack').clientWidth;
  if(!extraAudioTracks.length||Math.abs(w-audioWidth)<2)return;
  audioWidth=w;clearTimeout(audioTimer);
  audioTimer=setTimeout(()=>{lastTrackKey='';updateTimeline();},120);
 }).observe($('audioTrack'));

 // ---------- Secondary (gameplay) filmstrip ----------
 // Frames follow the same loop mapping as playback: secondaryTime(edit time).
 let secSource=null,secFrames=null,secDur=0,secToken=0,secKey='';
 async function sampleSecondary(m,id){
  if(!m.play){ // still image
   const tile=document.createElement('canvas');tile.width=72;tile.height=40;
   const c=tile.getContext('2d'),w=m.naturalWidth||m.width,h=m.naturalHeight||m.height,s=Math.max(72/w,40/h);
   c.drawImage(m,(72-w*s)/2,(40-h*s)/2,w*s,h*s);secFrames=[tile];secDur=0;secKey='';paintSecondary();return;
  }
  let input;
  try{
   const M=await MB;input=await openInput(m.file);
   const track=await input.getPrimaryVideoTrack();
   if(!track||!await track.canDecode()||id!==secToken)return;
   const first=await track.getFirstTimestamp(),last=await track.computeDuration();
   const count=Math.min(24,Math.max(4,Math.ceil(m.duration*2)));
   const times=Array.from({length:count},(_,i)=>clamp(m.duration*(i+.5)/count,first,Math.max(first,last-.001)));
   const sink=new M.CanvasSink(track,{poolSize:1,width:72,height:40,fit:'cover'}),out=[];
   for await(const s of sink.canvasesAtTimestamps(times)){
    if(id!==secToken||!s)return;
    const tile=document.createElement('canvas');tile.width=72;tile.height=40;tile.getContext('2d').drawImage(s.canvas,0,0,72,40);out.push(tile);
   }
   if(id===secToken){secFrames=out;secDur=m.duration;secKey='';paintSecondary();}
  }catch(err){console.debug('Secondary thumbnails unavailable',err?.message)}
  finally{input?.dispose()}
 }
 function paintSecondary(){
  const el=$('bottomTrack'),m=media[1];
  if(m!==secSource){
   secSource=m;secFrames=null;secToken++;secKey='';
   el.style.removeProperty('--strip35');el.classList.remove('strip35');
   if(m&&(m.file||!m.play))sampleSecondary(m,secToken);
   return;
  }
  if(!secFrames||!el.classList.contains('hasMedia34'))return;
  const d=previewDuration(),off=Number($('offset').value)||0,count=Math.max(1,Math.min(96,Math.ceil(el.clientWidth/66)));
  const key=[count,d.toFixed(3),off,secFrames.length].join('|');
  if(key===secKey)return;secKey=key;
  const cv=document.createElement('canvas');cv.width=count*72;cv.height=40;const c=cv.getContext('2d');
  for(let i=0;i<count;i++){
   const t=secDur?secondaryTime(d*(i+.5)/count,secDur,off):0;
   const f=secFrames[clamp(Math.floor(secDur?t/secDur*secFrames.length:0),0,secFrames.length-1)];
   c.drawImage(f,i*72,0);
  }
  el.style.setProperty('--strip35','url('+cv.toDataURL('image/jpeg',.72)+')');
  el.classList.add('strip35');
 }
 new ResizeObserver(()=>{secKey='';paintSecondary();}).observe($('bottomTrack'));

 // ---------- Secondary split / hide (v35) ----------
 // The secondary is one looping source, so a cut does not create a new source:
 // Split marks a boundary on the Secondary row, and Delete / Q / W hide the
 // gameplay in that part (black in preview and export). Times are absolute
 // edited seconds, like composition layers. Saved as timelineV2.secondaryCuts35.
 let sec={points:[],hidden:[]},selSec=-1;
 const secEnd=()=>previewDuration();
 function mergeHidden(list){
  const out=[];
  for(const [a,b] of list.filter(([a,b])=>b-a>1e-4).sort((x,y)=>x[0]-y[0])){
   const l=out.at(-1);if(l&&a<=l[1]+1e-4)l[1]=Math.max(l[1],b);else out.push([a,b]);
  }
  return out;
 }
 function secPieces(){
  const d=secEnd(),pts=[0,...sec.points.filter(t=>t>1e-3&&t<d-1e-3).sort((a,b)=>a-b),d];
  const out=[];
  for(let i=0;i<pts.length-1;i++)if(pts[i+1]-pts[i]>1e-4){
   const p=[pts[i],pts[i+1]];
   p.hidden=sec.hidden.some(([a,b])=>p[0]>=a-1e-4&&p[1]<=b+1e-4);out.push(p);
  }
  return out;
 }
 const secCut=()=>sec.points.length>0||sec.hidden.length>0;
 function secHiddenAt(t){return sec.hidden.some(([a,b])=>t>=a&&t<b);}
 const nowEdit=()=>outputTime!=null||media[0]?currentEditTime():previewPosition();
 window.nstudioSecondaryHiddenAt=secHiddenAt;
 window.secondaryMutedByCut=()=>sec.hidden.length>0&&secHiddenAt(nowEdit());
 // Ranges stay on the output clock. A gap never restarts the gameplay loop.
 window.secondaryAudibleRanges=(duration,offset)=>{
  let start=Math.max(0,-offset);
  const ranges=[];
  for(const [a,b] of sec.hidden){
   if(a>=duration)break;
   if(a>start)ranges.push([start,a]);
   start=Math.max(start,b);
  }
  if(start<duration)ranges.push([start,duration]);
  return ranges;
 };
 // Paint: hidden parts of the secondary are filled black in preview and export.
 const basePicture=picture;
 picture=function(n,y,h,fx){
  if(n===1&&sec.hidden.length&&secHiddenAt(nowEdit())){
   ctx.save();ctx.fillStyle='#000';ctx.fillRect(0,y,W,h);ctx.restore();
   if(!renderedSources){boxes[1]=[0,0];footageGeometry[1]=null;}
   return;
  }
  return basePicture(n,y,h,fx);
 };
 // Undo/redo: attach the secondary state to every cut-history entry.
 const baseCommit=cutCommit;
 cutCommit=function(){baseCommit();const top=cutHistory.at(-1);if(top)top.sec35=structuredClone(sec);};
 const baseRestore=cutRestore;
 cutRestore=function(state){
  for(const stack of [cutRedo,cutHistory]){const top=stack.at(-1);if(top&&top!==state&&!('sec35' in top))top.sec35=structuredClone(sec);}
  if(state&&'sec35' in state)sec=structuredClone(state.sec35);
  selSec=-1;
  baseRestore(state);
 };
 // Project save/restore (older versions ignore the extra field).
 const baseSave=saveTimelineMedia,baseLoad=restoreTimelineMedia;
 saveTimelineMedia=()=>({...baseSave(),secondaryCuts35:secCut()?structuredClone(sec):undefined});
 restoreTimelineMedia=async v=>{
  await baseLoad(v);
  const s=v?.secondaryCuts35;
  sec=s&&Array.isArray(s.points)&&Array.isArray(s.hidden)?{points:s.points.filter(Number.isFinite),hidden:mergeHidden(s.hidden.filter(x=>Array.isArray(x)&&x.every(Number.isFinite)))}:{points:[],hidden:[]};
  selSec=-1;draw();
 };
 // A newly chosen secondary starts uncut (project restores keep theirs).
 const baseLoadMedia=load;
 load=async function(n,...rest){
  const r=await baseLoadMedia(n,...rest);
  if(n===1&&!projectOperation){sec={points:[],hidden:[]};selSec=-1;draw();}
  return r;
 };
 function secIndexAt(t){return secPieces().findIndex(p=>t>=p[0]&&t<p[1]);}
 function secSplit(){
  const t=Math.round(previewPosition()*1000)/1000,p=secPieces().find(p=>t>p[0]+.05&&t<p[1]-.05);
  if(!p)return showStatus('Move the playhead inside the gameplay clip.');
  cutCommit();sec.points.push(t);selSec=secIndexAt(t);
  clearFinished();draw();showStatus('Gameplay split. Select a part and press Delete to hide it.');
 }
 function secHide(range,msg){
  cutCommit();sec.hidden=mergeHidden([...sec.hidden,range]);
  for(const t of range)if(t>1e-3&&t<secEnd()-1e-3&&!sec.points.some(x=>Math.abs(x-t)<1e-4))sec.points.push(t);
  clearFinished();draw();showStatus(msg);
 }
 function secDeletePiece(){
  const p=secPieces()[selSec];if(!p)return false;
  if(p.hidden){ // pressing Delete on a hidden part shows it again
   cutCommit();sec.hidden=mergeHidden(sec.hidden.flatMap(([a,b])=>b<=p[0]+1e-4||a>=p[1]-1e-4?[[a,b]]:[[a,p[0]],[p[1],b]]));
   clearFinished();draw();showStatus('Gameplay shown again in this part.');return true;
  }
  secHide([p[0],p[1]],'Gameplay hidden in this part. Undo restores it.');return true;
 }
 function secSide(side){
  const t=previewPosition(),p=secPieces().find(p=>t>p[0]+.05&&t<p[1]-.05);
  if(!p){showStatus('Move the playhead inside the gameplay clip.');return;}
  secHide(side==='left'?[p[0],t]:[t,p[1]],side==='left'?'Gameplay hidden before the playhead.':'Gameplay hidden after the playhead.');
 }
 const secondaryActive=()=>selectedSecondary&&!!media[1]&&split&&!busy;
 const splitBase=$('splitAt').onclick;
 $('splitAt').onclick=e=>secondaryActive()?secSplit():splitBase?.(e);
 const delBase=$('deleteSegment').onclick;
 $('deleteSegment').onclick=e=>{if(secondaryActive()&&secCut()&&secDeletePiece())return;return delBase?.(e);};
 const sideBase=deleteSide;
 deleteSide=side=>secondaryActive()?secSide(side):sideBase(side);
 left.onclick=()=>deleteSide('left');right.onclick=()=>deleteSide('right');
 // Clicking the Secondary row picks the part under the pointer.
 function pickSec(x){
  const r=$('bottomTrack').getBoundingClientRect();
  selSec=r.width?secIndexAt(clamp((x-r.left)/r.width,0,.99999)*secEnd()):-1;
 }
 window.nstudioPickSecondary35=pickSec;
 $('bottomTrack').addEventListener('click',e=>{
  if(!media[1]||!split||busy)return;
  pickSec(e.clientX);draw();
 });
 function paintSecPieces(){
  const el=$('bottomTrack'),d=secEnd();
  let box=el.querySelector('.secParts35');
  if(!secCut()||!d||!el.classList.contains('hasMedia34')){box?.remove();return;}
  if(!box){box=document.createElement('span');box.className='secParts35';box.setAttribute('aria-hidden','true');el.append(box);}
  const parts=secPieces(),key=JSON.stringify([parts,parts.map(p=>p.hidden),selectedSecondary?selSec:-1,d]);
  if(box.dataset.key===key)return;box.dataset.key=key;box.replaceChildren();
  parts.forEach((p,i)=>{
   const s=document.createElement('i');
   s.className='secPart35'+(p.hidden?' hidden35':'')+(selectedSecondary&&i===selSec?' sel35':'');
   s.style.left=100*p[0]/d+'%';s.style.width=100*(p[1]-p[0])/d+'%';
   box.append(s);
  });
 }

 // ---------- Clip durations ----------
 const dur=s=>s<60?s.toFixed(s<10?1:0)+'s':Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
 function tag(b,v){
  let s=b.querySelector('.len35');
  if(!s){s=document.createElement('span');s.className='len35';s.setAttribute('aria-hidden','true');b.append(s);}
  if(s.textContent!==v)s.textContent=v;
  s.hidden=b.clientWidth<70;
 }
 function labelClips(){
  const spans=pieces(),d=previewDuration();
  for(const b of $('mainTrack').querySelectorAll('.segment')){
   const p=spans[+b.dataset.piece];tag(b,p?dur(p[1]-p[0]):'');
  }
  for(const b of $('audioTrack').querySelectorAll('.audioSegment')){
   const a=extraAudioTracks[+b.dataset.audio];tag(b,a?dur(audioLength(a,d)):'');
  }
 }

 // ---------- Right-click menu ----------
 const menu=document.createElement('div');menu.id='clipMenu35';menu.setAttribute('role','menu');menu.hidden=true;
 document.body.append(menu);
 const items={
  main:[['splitAt','Split','Ctrl+B'],['deleteLeft35','Delete left','Q'],['deleteRight35','Delete right','W'],['detachAudio','Remove audio','Ctrl+Shift+A'],['editSelected','Edit clip',''],['deleteSegment','Delete','Del']],
  audio:[['splitAt','Split','Ctrl+B'],['deleteLeft35','Delete left','Q'],['deleteRight35','Delete right','W'],['deleteSegment','Delete','Del']],
  secondary:[['splitAt','Split','Ctrl+B'],['deleteLeft35','Delete left','Q'],['deleteRight35','Delete right','W'],['deleteSegment','Delete part','Del'],['editSelected','Edit clip',''],['timelineRemove','Remove secondary','']],
 };
 function closeMenu(){if(!menu.hidden){menu.hidden=true;menu.replaceChildren();}}
 function openMenu(kind,x,y){
  menu.replaceChildren();
  for(const [id,name,key] of items[kind]){
   const target=$(id);if(!target)continue;
   const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');
   b.id='menu35_'+id;if(typeof selectionActions!=='undefined')selectionActions.add(b.id);
   b.innerHTML='<span></span><kbd></kbd>';b.firstChild.textContent=name;b.lastChild.textContent=shortcutBindings?.[{splitAt:'split',deleteLeft35:'deleteLeft',deleteRight35:'deleteRight',detachAudio:'detachAudio',deleteSegment:'delete'}[id]]||key;
   b.disabled=target.disabled;
   b.onclick=()=>{closeMenu();if(!target.disabled)target.click();};
   menu.append(b);
  }
  menu.hidden=false;
  const r=menu.getBoundingClientRect();
  menu.style.left=Math.min(x,innerWidth-r.width-6)+'px';
  menu.style.top=Math.min(y,innerHeight-r.height-6)+'px';
  menu.querySelector('button:not(:disabled)')?.focus();
 }
 $('timelineTracks').addEventListener('contextmenu',e=>{
  if(busy)return;
  const seg=e.target.closest('#mainTrack .segment'),au=e.target.closest('.audioSegment'),sec=e.target.closest('#bottomTrack.hasMedia34');
  if(!seg&&!au&&!sec)return;
  e.preventDefault();
  if(seg)focusTimeline('main',+seg.dataset.piece);
  else if(au)focusTimeline('audio',+au.dataset.audio);
  else{focusTimeline('secondary');window.nstudioPickSecondary35?.(e.clientX);}
  openMenu(seg?'main':au?'audio':'secondary',e.clientX,e.clientY);
 });
 document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))closeMenu();},true);
 document.addEventListener('keydown',e=>{if(!menu.hidden&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();closeMenu();}},true);
 addEventListener('blur',closeMenu);addEventListener('resize',closeMenu);
 scroll.addEventListener('scroll',closeMenu);

 const base=updateTimeline;
 updateTimeline=function(){
  base();
  labelClips();
  paintSecondary();
  if(!media[1]&&secCut()&&!projectOperation){sec={points:[],hidden:[]};selSec=-1;}
  paintSecPieces();
  const has=!!media[0]&&validTrim()&&!busy;
  left.disabled=right.disabled=busy||!(has||selectedAudio>=0||secondaryActive());
  if(secondaryActive())$('splitAt').disabled=false;
  syncZoomRange();
  schedule();
 };
 updateTimeline();
})();
