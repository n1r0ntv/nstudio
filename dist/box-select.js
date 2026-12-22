"use strict";
// Select several timeline clips at once, like CapCut: hold the left button on an empty part
// and drag a box, Ctrl/Shift+click to add or remove one, Ctrl+A for everything.
// Delete, drag and looks then work on the whole selection inside one undo step.
(()=>{
 const grid=$('timelineTracks'),scroller=$('trackScroll34')||grid.parentElement;
 const CLIPS='#mainTrack .segment,.audioSegment,.captionSegment,.overlayRow button,.fxClip37,.cut37';
 let chosen=new Set(),box=null,drag=null,swallow=false,inside=false;
 const ids=new WeakMap();let nextId=1;
 const idOf=a=>{if(!ids.has(a))ids.set(a,nextId++);return ids.get(a);};
 const spanKey=p=>'m'+p[0].toFixed(6)+','+p[1].toFixed(6);
 function keyOf(el){
  if(el.matches('.segment')){const p=pieces()[+el.dataset.piece];return p?spanKey(p):null;}
  if(el.matches('.audioSegment')){const a=extraAudioTracks[+el.dataset.audio];return a?'a'+idOf(a):null;}
  if(el.matches('.captionSegment'))return 'c'+el.dataset.caption;
  if(el.dataset.layer)return 'o'+el.dataset.layer;
  return el.dataset.fx37?'f'+el.dataset.fx37:null;
 }
 const elements=()=>[...grid.querySelectorAll(CLIPS)].filter(el=>!el.hidden&&el.offsetParent);
 const mains=()=>sourceSegments().filter(p=>chosen.has(spanKey(p)));
 const audios=()=>extraAudioTracks.filter(a=>chosen.has('a'+idOf(a)));
 const captions=()=>timelineCaptionRows().filter(r=>chosen.has('c'+r.row));
 const part=letter=>new Set([...chosen].filter(k=>k[0]===letter).map(k=>k.slice(1)));
 const plural=n=>n+(n===1?' item':' items')+' selected';

 function show(){for(const el of grid.querySelectorAll(CLIPS))el.classList.toggle('multi37',chosen.size>0&&chosen.has(keyOf(el)));}
 function clear(){if(!chosen.size)return;chosen=new Set();show();window.syncLookBrowser?.();}
 // The normal single selection becomes part of the group when the first extra clip is added.
 function seed(){
  const out=new Set(),p=selectedSpan();
  if(p)out.add(spanKey(p));
  if(extraAudioTracks[selectedAudio])out.add('a'+idOf(extraAudioTracks[selectedAudio]));
  if(selectedCaption)out.add('c'+selectedCaption);
  const layer=window.composition.selectedId(),look=window.lookTrack37.picked();
  if(layer)out.add('o'+layer);if(look)out.add('f'+look);
  return out;
 }
 function dropSingle(){
  inside=true;
  try{window.composition.releaseOverlay();window.lookTrack37.forget();clearSelection(false);}finally{inside=false;}
 }
 function settle(){
  // One clip is a normal selection, so its own settings open as usual.
  if(chosen.size===1){
   const p=mains()[0],a=audios()[0];
   if(p||a){chosen=new Set();inside=true;try{p?focusTimeline('main',pieces().findIndex(q=>spanKey(q)===spanKey(p))):focusTimeline('audio',extraAudioTracks.indexOf(a));}finally{inside=false;}show();return;}
  }
  if(mains().length)$('fxTarget').value='0';
  if(chosen.size)showStatus(plural(chosen.size)+'. Drag to move them, press Delete to remove them.');
  syncFxUI();draw();
 }
 function all(){
  if(busy||!media[0])return;
  dropSingle();chosen=new Set(elements().map(keyOf).filter(Boolean));settle();
 }

 // ---------- Box ----------
 const view=()=>scroller.getBoundingClientRect();
 function paintBox(){
  const v=view(),x0=box.x-scroller.scrollLeft+v.left,y0=box.y-scroller.scrollTop+v.top;
  const r={left:Math.min(x0,box.cx),right:Math.max(x0,box.cx),top:Math.min(y0,box.cy),bottom:Math.max(y0,box.cy)};
  const s=box.el.style,l=Math.max(r.left,v.left),t=Math.max(r.top,v.top);
  s.left=l+'px';s.top=t+'px';s.width=Math.max(0,Math.min(r.right,v.right)-l)+'px';s.height=Math.max(0,Math.min(r.bottom,v.bottom)-t)+'px';
  const next=new Set(box.keep);
  for(const el of elements()){
   const c=el.getBoundingClientRect();
   if(c.left<r.right&&c.right>r.left&&c.top<r.bottom&&c.bottom>r.top){const k=keyOf(el);if(k)next.add(k);}
  }
  chosen=next;show();
 }
 function autoScroll(){
  if(!box?.el)return;
  const v=view(),near=(p,a,b)=>p<a+24?-1:p>b-24?1:0;
  const dx=near(box.cx,v.left+90,v.right)*12,dy=near(box.cy,v.top+20,v.bottom)*8;
  if(dx||dy){const before=[scroller.scrollLeft,scroller.scrollTop];scroller.scrollBy(dx,dy);if(before[0]!==scroller.scrollLeft||before[1]!==scroller.scrollTop)paintBox();}
  box.raf=requestAnimationFrame(autoScroll);
 }
 function endBox(cancel){
  const b=box;box=null;if(!b)return;
  cancelAnimationFrame(b.raf);b.el?.remove();document.body.classList.remove('boxing37');
  if(!b.el){if(!cancel)scrub(b.event);return;}
  if(cancel){chosen=new Set();show();return;}
  settle();
 }

 // ---------- Drag a group ----------
 function startDrag(e){
  const layers=part('o'),d=previewDuration(),items=[];
  for(const a of audios())items.push([a.at,a.at+audioLength(a,d)]);
  for(const c of window.composition.save())if(layers.has(c.id))items.push([c.at,c.at+c.length]);
  for(const el of grid.querySelectorAll('.captionSegment.multi37'))items.push([+el.dataset.projectStart,+el.dataset.projectEnd]);
  const chosenAudio=new Set(audios()),targets=[0,d,previewPosition()];
  let t=0;for(const [a,b] of sourceSegments())targets.push(t+=b-a);
  for(const a of extraAudioTracks)if(!chosenAudio.has(a))targets.push(a.at,a.at+audioLength(a,d));
  drag={x:e.clientX,d,items,targets,px:grid.querySelector('.trackBody').getBoundingClientRect().width,delta:0,moved:false,
   low:-Math.min(...items.map(i=>i[0])),high:d-Math.max(...items.map(i=>i[1])),
   els:[...grid.querySelectorAll('.multi37')].filter(el=>!el.matches('.segment,.fxClip37,.cut37'))};
 }
 function moveDrag(e){
  const g=drag;
  if(!g.moved){if(Math.abs(e.clientX-g.x)<4)return;g.moved=true;stopEditorPlayback();document.body.classList.add('trackDragging');}
  let delta=(e.clientX-g.x)*g.d/g.px,best=null;
  snapLine.hidden=true;
  if(!e.altKey)for(const target of g.targets)for(const item of g.items)for(const edge of item){
   const shift=target-(edge+delta);
   if(Math.abs(shift)<=8*g.d/g.px&&(!best||Math.abs(shift)<Math.abs(best.shift)))best={shift,target};
  }
  if(best){delta+=best.shift;}
  g.delta=clamp(delta,Math.min(0,g.low),Math.max(0,g.high));
  if(best&&g.delta===delta){snapLine.hidden=false;snapLine.style.left='calc(var(--track-label) + (100% - var(--track-label)) * '+best.target/g.d+')';}
  for(const el of g.els)el.style.transform='translateX('+g.delta*g.px/g.d+'px)';
 }
 function endDrag(cancel){
  const g=drag;drag=null;if(!g)return;
  snapLine.hidden=true;document.body.classList.remove('trackDragging');
  for(const el of g.els)el.style.transform='';
  if(cancel||!g.moved||Math.abs(g.delta)<1e-4)return;
  const moving=captions();
  if(moving.length){
   // Captions keep source times, so each start is mapped back through the cuts.
   const length=end()-start(),renamed=new Map(),old=new Set(moving);
   for(const r of moving){
    const el=[...grid.querySelectorAll('.captionSegment')].find(b=>b.dataset.caption===r.row);if(!el)continue;
    const len=r.b-r.a,target=sourceAt(clamp(+el.dataset.projectStart+g.delta,0,Math.max(0,g.d-.001)))-start();
    const a=clamp(target-(+el.dataset.sourceStart-start()-r.a),0,Math.max(0,length-len));
    renamed.set(r.row,{from:r,to:makeCaption(a,a+len,r.text)});
   }
   const rows=timelineCaptionRows().map(r=>renamed.get(r.row)?.to||r);
   const stamps=entries=>entries.map(([key,words])=>{
    const m=renamed.get(key);if(!m)return [key,words];
    const by=m.to.a-m.from.a;return [m.to.row,words.map(w=>({...w,a:w.a+by,b:w.b+by}))];
   });
   if(!writeCaptionRows(rows,null,null,stamps))return;
   for(const [key,m] of renamed){chosen.delete('c'+key);chosen.add('c'+m.to.row);}
  }else cutCommit();
  for(const a of audios()){a.at=Math.max(0,a.at+g.delta);a.anchor=null;}
  const layers=part('o');if(layers.size)window.composition.moveMany(layers,g.delta);
  clearFinished();syncExtraAudio(true);draw();
  showStatus(plural(chosen.size).replace('selected','moved')+'. Ctrl+Z undoes it.');
 }

 // ---------- Delete ----------
 async function remove(){
  if(busy)return;
  const gone=mains(),left=editedDuration()-gone.reduce((s,[a,b])=>s+b-a,0),everything=gone.length>0&&left<.1;
  if(everything&&!await nConfirm('This takes out the whole main video, and its cuts cannot be brought back with undo. Remove it?',{ok:'Remove main video',cancel:'Keep it'}))return;
  const count=chosen.size,lines=captions(),sounds=new Set(audios()),looks=part('f'),layers=part('o');
  if(lines.length){
   const old=new Set(lines.map(r=>r.row));
   if(!writeCaptionRows(timelineCaptionRows().filter(r=>!old.has(r.row)),null,null,entries=>entries.filter(([key])=>!old.has(key))))return;
  }else cutCommit();
  chosen=new Set();inside=true;
  try{
   if(looks.size)window.lookTrack37.clearMany(looks);
   if(layers.size)window.composition.removeMany(layers);
   if(sounds.size){for(const a of sounds)releaseExtra(a);extraAudioTracks=extraAudioTracks.filter(a=>!sounds.has(a));}
   selectedAudio=selectedPiece=-1;
   // The last clip goes through the normal "remove main video" path.
   for(const p of everything?gone.slice(0,-1):gone)removedRanges.push(p);
   normalizeRemoved();clearSelection(false);
   if(gone.length)changeCuts();
   if(everything){focusTimeline('main',pieces().findIndex(q=>spanKey(q)===spanKey(gone.at(-1))));$('deleteSegment').click();}
  }finally{inside=false;}
  clearFinished();syncExtraAudio(true);draw();
  if(!everything)showStatus(plural(count).replace('selected','removed')+'. Ctrl+Z brings back clips, sounds, captions and effects.');
 }

 // ---------- Pointer ----------
 const KEEP='#lookBrowser,#visualEffects,#topTabs,#tabs,#dock34,.timelineHead,.timelineActions,.player,#heightGrip34,#previewDelete,#deleteSegment,#clipMenu35,dialog';
 window.addEventListener('pointerdown',e=>{
  swallow=false;
  if(!chosen.size||!(e.target instanceof Element))return;
  if(e.target.closest(KEEP))return;
  const clip=e.target.closest(CLIPS);
  if(e.button===0&&clip&&(e.ctrlKey||e.metaKey||e.shiftKey||chosen.has(keyOf(clip))))return;
  if(e.button===0&&!clip&&scroller.contains(e.target)&&(e.shiftKey||e.ctrlKey||e.metaKey))return;
  clear();
 },true);
 // Runs before the older handlers on the tracks.
 window.addEventListener('pointerdown',e=>{
  if(e.button!==0||busy||!media[0]||!validTrim()||!(e.target instanceof Element)||!scroller.contains(e.target))return;
  if(e.target.closest('#timelineRuler,.track > span,.rulerLabel'))return;
  const clip=e.target.closest(CLIPS);
  if(clip){
   const key=keyOf(clip);if(!key)return;
   if(e.ctrlKey||e.metaKey||e.shiftKey){
    e.preventDefault();e.stopImmediatePropagation();swallow=true;
    if(!chosen.size)chosen=seed();
    dropSingle();
    if(chosen.has(key))chosen.delete(key);else chosen.add(key);
    show();settle();return;
   }
   if(chosen.size>1&&chosen.has(key)&&!clip.matches('.segment,.fxClip37,.cut37')&&edgeOf(clip,e)==='move'){
    e.preventDefault();e.stopImmediatePropagation();startDrag(e);
   }
   return;
  }
  // A finger still scrubs and scrolls; the box is for a mouse or pen.
  if(e.pointerType==='touch'||e.target.closest('#bottomTrack.hasMedia34'))return;
  // The scrollbars belong to the scroll area itself.
  const v=view();if(e.clientX>v.left+scroller.clientWidth||e.clientY>v.top+scroller.clientHeight)return;
  e.preventDefault();e.stopImmediatePropagation();
  document.activeElement?.blur?.();
  $('clipMenu35').hidden=true;
  const keep=e.shiftKey||e.ctrlKey||e.metaKey?(chosen.size?new Set(chosen):seed()):new Set();
  dropSingle();draw();
  box={x:e.clientX-v.left+scroller.scrollLeft,y:e.clientY-v.top+scroller.scrollTop,sx:e.clientX,sy:e.clientY,cx:e.clientX,cy:e.clientY,keep,event:e};
 },true);
 window.addEventListener('pointermove',e=>{
  if(drag)return moveDrag(e);
  if(!box)return;
  if(e.buttons===0)return endBox(true);
  box.cx=e.clientX;box.cy=e.clientY;
  if(!box.el){
   if(Math.hypot(e.clientX-box.sx,e.clientY-box.sy)<4)return;
   box.el=document.createElement('div');box.el.id='boxSelect37';document.body.append(box.el);document.body.classList.add('boxing37');
   box.raf=requestAnimationFrame(autoScroll);
  }
  paintBox();
 },true);
 window.addEventListener('pointerup',()=>{
  if(box?.el||drag?.moved)swallow=true;
  if(drag)endDrag(false);if(box)endBox(false);
  if(swallow)setTimeout(()=>{swallow=false;},0);
 },true);
 for(const ev of ['pointercancel','blur'])window.addEventListener(ev,()=>{endDrag(true);endBox(true);});
 window.addEventListener('click',e=>{if(swallow){swallow=false;e.preventDefault();e.stopImmediatePropagation();}},true);
 window.addEventListener('keydown',e=>{
  if(e.key!=='Escape')return;
  if(box||drag){e.preventDefault();e.stopImmediatePropagation();endDrag(true);endBox(true);}
  else if(chosen.size&&!document.querySelector('dialog[open]')){clear();draw();}
 },true);

 // ---------- Work on the whole selection ----------
 const focusBase=focusTimeline;
 focusTimeline=function(kind,index){if(!inside)clear();return focusBase(kind,index);};
 // Dragging one of several chosen main clips moves all of them as a block.
 const moveBase=moveMainPiece;
 moveMainPiece=function(from,to){
  const spans=pieces(),group=spans.filter(p=>!removed(p)&&chosen.has(spanKey(p)));
  if(group.length<2||!spans[from]||!spans[to]||!group.includes(spans[from]))return moveBase(from,to);
  if(from===to)return;
  const rest=spans.filter(p=>!group.includes(p));
  let at=rest.indexOf(spans[to]);
  if(at<0)at=spans.slice(0,to+(to>from?1:0)).filter(p=>!group.includes(p)).length;else if(to>from)at++;
  cutCommit();rest.splice(at,0,...group);clipOrder=rest.map(p=>p[0]);
  selectedPiece=selectedAudio=-1;selectedSecondary=false;
  for(const k of [...chosen])if(k[0]==='f')chosen.delete(k);
  changeCuts();showStatus(plural(group.length).replace('items','clips').replace('selected','moved')+'. Ctrl+Z undoes it.');
 };
 // Filters, effects, transitions, adjustments, volume and framing go to every chosen main clip.
 const several=()=>{const m=mains();return m.length>1||m.length&&chosen.size>1?m:null;};
 const fxBase=segmentFx;segmentFx=function(n){const m=!n&&several();return m?ensureSegment(m[0]).fx:fxBase(n);};
 const lookBase=setLookValue;
 setLookValue=function(key,value){
  const m=!fxIndex()&&several();if(!m)return lookBase(key,value);
  for(const p of m)ensureSegment(p).fx[key]=value;
 };
 const segmentBase=changeSelectedSegment;
 changeSelectedSegment=function(fn,fallback){
  const m=clipTrack===0&&!busy&&several();if(!m)return segmentBase(fn,fallback);
  for(const p of m)fn(ensureSegment(p));clearFinished();draw();
 };
 const blurBase=setSelectedClipBlur;
 setSelectedClipBlur=function(value,everyClip=false){
  const m=clipTrack===0&&!busy&&!everyClip&&several();if(!m)return blurBase(value,everyClip);
  cutCommit();value=clamp(Math.round(Number(value)||0),0,100);
  for(const p of m){const fx=ensureSegment(p).fx;fx.clipBlur=value;if(fx.effect==='blur')fx.effect='none';}
  clearFinished();draw();
 };
 const scopeBase=window.syncLookBrowser;
 window.syncLookBrowser=()=>{
  scopeBase();const m=!fxIndex()&&several();if(!m)return;
  const intro=$('visualEffects').querySelector('.panelIntro');
  intro.textContent=m.length+' selected main clip'+(m.length>1?'s':'')+intro.textContent.slice(intro.textContent.indexOf('  ·'));
 };
 const base=updateTimeline;
 updateTimeline=function(){
  base();
  if(!chosen.size)return;
  const live=new Set(elements().map(keyOf));
  // Undo, trims and opened projects can remove a chosen clip.
  if(!box&&!drag)for(const k of [...chosen])if(!live.has(k))chosen.delete(k);
  show();
  if(chosen.size)$('deleteSegment').disabled=$('previewDelete').disabled=!!busy;
 };
 for(const id of ['deleteSegment','previewDelete']){
  const prior=$(id).onclick;$(id).onclick=function(e){if(chosen.size&&!busy){remove();return;}return prior?.call(this,e);};
 }
 const quick=window.nstudioQuickAction;
 window.nstudioQuickAction=function(id){
  if(id==='selectAll'){all();return true;}
  if((id==='delete'||id==='deleteAlt')&&chosen.size){if(!busy)remove();return true;}
  if(id==='deselect')clear();
  return quick.call(this,id);
 };
 if(!shortcutDefinitions.some(x=>x[0]==='selectAll')){
  const id='selectAll',key='Ctrl+A';
  shortcutDefinitions.splice(shortcutDefinitions.findIndex(x=>x[0]==='deselect'),0,[id,'Select everything on the timeline',key]);
  shortcutDefaults[id]=key;
  let saved;try{saved=JSON.parse(localStorage.getItem(shortcutStoreKey)||'null')}catch{}
  const want=saved&&Object.hasOwn(saved,id)&&(saved[id]===null||validShortcut(saved[id]))?saved[id]:key;
  shortcutBindings[id]=want&&!Object.entries(shortcutBindings).some(([o,k])=>o!==id&&k===want)?want:null;
  renderShortcuts();
 }
 window.boxSelect37={clear,all,size:()=>chosen.size,
  mixed:key=>{const m=!fxIndex()&&several();return !!m&&new Set(m.map(p=>({...defaultFx(),...(editForSpan(p)?.fx||videoFx[0])})[key])).size>1;}};
})();
