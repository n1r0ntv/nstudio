"use strict";
// Sample a bounded set of frames once per source, without seeking the player.
(()=>{
 let source,frames=[],token=0;
 const main=$('mainTrack');
 function decorate(){
  if(!frames.length||!media[0])return;
  const spans=pieces();
  for(const b of main.querySelectorAll('.segment')){
   const p=spans[+b.dataset.piece];if(!p)continue;
   const count=Math.max(1,Math.min(96,Math.ceil(b.clientWidth/66)));
   const canvas=document.createElement('canvas');canvas.width=count*72;canvas.height=40;
   const c=canvas.getContext('2d');
   for(let i=0;i<count;i++){
    const t=p[0]+(p[1]-p[0])*(i+.5)/count;
    const index=clamp(Math.floor(t/source.duration*frames.length),0,frames.length-1);
    c.drawImage(frames[index],i*72,0);
   }
   b.style.setProperty('--strip34','url('+canvas.toDataURL('image/jpeg',.72)+')');
  }
 }
 async function sample(m,id){
  let input;
  try{
   const M=await MB;input=await openInput(m.file);
   const track=await input.getPrimaryVideoTrack();
   if(!track||!await track.canDecode()||id!==token)return;
   const first=await track.getFirstTimestamp(),last=await track.computeDuration();
   const count=Math.min(48,Math.max(4,Math.ceil(m.duration*3)));
   const times=Array.from({length:count},(_,i)=>clamp(m.duration*(i+.5)/count,first,Math.max(first,last-.001)));
   const sink=new M.CanvasSink(track,{poolSize:1,width:72,height:40,fit:'cover'});
   const result=[];
   for await(const sample of sink.canvasesAtTimestamps(times)){
    if(id!==token||!sample)return;
    const tile=document.createElement('canvas');tile.width=72;tile.height=40;
    tile.getContext('2d').drawImage(sample.canvas,0,0,72,40);result.push(tile);
   }
   if(token===id){frames=result;decorate()}
  }catch(err){console.debug('Thumbnail decoding unavailable',err.message)}
  finally{input?.dispose()}
 }
 let timer;
 function schedule(){
  clearTimeout(timer);
  timer=setTimeout(()=>{
   if(source!==media[0]){
    source=media[0];frames=[];token++;
    if(source?.file&&source.duration)sample(source,token);
   }else decorate();
  },80);
 }
 new MutationObserver(schedule).observe(main,{childList:true});
 new ResizeObserver(schedule).observe(main);
 schedule();
 // This is the only scrolling surface for tracks. Keep the ruler aligned with the lanes.
 const scroll=$('timelineTracks').parentElement;
 // Capture drag-to-seek from the ruler, leaving the sticky track names alone.
 $('timelineTracks').addEventListener('pointerdown',e=>{
  if(e.target.closest('.track > span,.rulerLabel'))e.stopPropagation();
 },true);
 $('timelineTracks').addEventListener('pointermove',e=>{
  if(e.buttons)return;
  const clip=e.target.closest('.segment,.audioSegment');
  if(clip)clip.style.cursor=edgeOf(clip,e)==='move'?'grab':'ew-resize';
 });
 scroll.id='trackScroll34';
 const grip=document.createElement('div');grip.id='heightGrip34';grip.title='Drag to resize timeline';
 document.querySelector('.timeline').prepend(grip);
 grip.onpointerdown=e=>{
  const y=e.clientY,h=grip.parentElement.clientHeight;
  grip.setPointerCapture(e.pointerId);
  grip.onpointermove=m=>{
   const slider=$('timelinePanelHeight');
   slider.value=clamp(h+y-m.clientY,170,Math.min(500,innerHeight-340));
   slider.dispatchEvent(new Event('input'));
  };
 };
 grip.onlostpointercapture=()=>grip.onpointermove=null;
 const slider=$('timelinePanelHeight');
 const desktop=matchMedia('(min-width:981px)');
 function size(){
  const d=desktop.matches;
  slider.max=d?Math.min(500,Math.max(220,innerHeight-340)):360;
  if(d&&!slider.dataset.custom)slider.value=innerHeight<760?clamp(innerHeight*.34,190,255):clamp(innerHeight*.415,255,510); // short windows keep more room for the preview
  if(d)document.querySelector('main').style.setProperty('--timeline-panel-height',slider.value+'px');
  else if(!slider.dataset.custom)document.querySelector('main').style.removeProperty('--timeline-panel-height');
 }
 slider.addEventListener('input',()=>slider.dataset.custom='true');
 window.addEventListener('resize',size);size();
 const base=updateTimeline;
 updateTimeline=()=>{
  base();
  const secondary=$('bottomTrack'),available=!!media[1]&&split;
  const name=available?$('file1').textContent:'';
  if(secondary.textContent!==name)secondary.textContent=name;
  secondary.classList.toggle('hasMedia34',available);
  if(!desktop.matches)return;
  const t=previewPosition(),fps=+$('fps').value||sourceRate||30;
  const ms=Math.round(t*1000);
  const clock=formatTime(Math.floor(ms/1000))+'.'+String(ms%1000).padStart(3,'0');
  $('timelineDuration').textContent=clock+' / '+formatTime(previewDuration());
  $('timelineDuration').title='Frame '+Math.round(t*fps)+' at '+fps+' fps';
  if(previewClock()?.paused===false&&scroll.scrollWidth>scroll.clientWidth){
   const x=$('timelinePlayhead').offsetLeft-scroll.scrollLeft;
   if(x>scroll.clientWidth-8||x<86)scroll.scrollLeft=$('timelinePlayhead').offsetLeft-145;
  }
 };
 updateTimeline();
})();
