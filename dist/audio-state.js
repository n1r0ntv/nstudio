"use strict";
// Track presence is independent of monitor gain. Never mutate saved volume settings.
(()=>{
 const known=new WeakMap();
 function hasTrack(file){
  if(!file)return false;
  if(!known.has(file)){
   known.set(file,null);
   (async()=>{
    let input;
    try{
     input=await openInput(file);
     known.set(file,!!await input.getPrimaryAudioTrack());
    }catch{
     // Unknown format: leave controls available rather than reporting false silence.
     known.set(file,true);
    }finally{
     input?.dispose();
     if(media.some(m=>m?.file===file)||file===finishedFile)refresh();
    }
   })();
  }
  return known.get(file)!==false;
 }
 const monitor=$('monitorMute').parentElement;
 const notice=document.createElement('span');
 notice.id='noAudio34';notice.textContent='No audio';notice.hidden=true;
 monitor.append(notice);
 const summary=document.createElement('small');
 summary.id='audioSummary34';
 $('quality').insertBefore(summary,$('save'));
 const mixer=document.createElement('small');
 mixer.id='mixerSummary34';$('audioImport').closest('label').before(mixer);
 const timelineLabel=$('audioTrack').parentElement.querySelector('span');
 const write=(el,value)=>{if(el&&el.textContent!==value)el.textContent=value};
 function disable(ids,value){
  for(const id of ids){
   const el=$(id);if(el.disabled!==value)el.disabled=value;
   const num=el.nextElementSibling;
   if(num?.classList.contains('exactValue')&&num.disabled!==value)num.disabled=value;
  }
 }
 function audioState(){
  const spans=sourceSegments(),d=editedDuration();
  const original=!!media[0]?.play&&hasTrack(media[0].file);
  const main=original&&spans.some(p=>!editForSpan(p)?.detached);
  const secondary=!!(split&&media[1]?.play&&!secondarySilent&&hasTrack(media[1].file)&&
    window.secondaryAudibleRanges?.(previewDuration(),Number($('offset').value)||0)?.length!==0);
  const extra=extraAudioTracks.filter(a=>audioLength(a,d)>0);
  const gains=levels();
  const audible=(main&&spans.some(([a,b])=>segmentGain((a+b)/2,gains[0])>0))||
    (secondary&&gains[1]>0)||extra.some(a=>a.volume>0);
  return {main,secondary,original,extra,audible,any:main||secondary||extra.length>0};
 }
 function refresh(){
  const {main,secondary,original,extra,audible,any}=audioState();
  const loaded=!!(media[0]||media[1]);
  const none=loaded&&!any;
  const text=none?'No audio':!audible?'Audio muted':'Audio enabled';
  const icon=$('monitorMute');
  const silent=none||monitorMuted||!+$('monitorVolume').value||(loaded&&!audible);
  write(icon,silent?'🔇':'🔊');icon.classList.toggle('off37',!!silent);
  const title=none?'No audio':monitorMuted?'Unmute preview':'Mute preview';
  if(icon.title!==title){icon.title=title;icon.setAttribute('aria-label',title)}
  if(notice.hidden!==!none)notice.hidden=!none;
  monitor.classList.toggle('noAudio34',none);
  disable(['monitorMute','monitorVolume'],none);
  disable(['vol0','mute0','only0'],!main);
  disable(['vol1','mute1','only1'],!secondary);
  disable(['both','align'],!main||!secondary);
  const gains=levels();
  for(const [n,available] of [main,secondary].entries()){
   write($('l'+n),!available?'No audio':gains[n]?Math.round(gains[n]*100)+'%':'Muted');
  }
  disable(['extraVolume','audioAt','audioRemove','audioLoop'],!extraAudioTracks[selectedAudio]);
  if(none)write($('audioSelected'),'No audio');
  if(timelineLabel)write(timelineLabel,none?'No audio':'Audio');
  write(summary,loaded?(audible?'Audio · AAC stereo':none?'No audio · video only':'Audio muted · video only'):'');
  write(mixer,loaded?text+(extra.length?' · '+extra.length+' timeline audio clip'+(extra.length===1?'':'s'):''):'');
  if(!original)$('detachAudio').disabled=true;
  const p=selectedSpan();
  const absent=clipTrack===1?!secondary:!main||!!editForSpan(p)?.detached;
  if(!$('clipEdit').hidden&&!absent&&$('clipVolumeLabel').textContent==='No audio')baseInspector();
  if(!$('clipEdit').hidden&&absent){
   write($('clipVolumeLabel'),'No audio');
   disable(['clipMute','clipVolume','clipResetAudio'],true);
  }
  const segments=pieces();
  for(const b of $('mainTrack').querySelectorAll('.segment')){
   const noSound=!original||!!editForSpan(segments[+b.dataset.piece])?.detached;
   b.classList.toggle('silentSource34',noSound);
   if(noSound&&!b.title.endsWith(' · No audio'))b.title+=' · No audio';
   if(!noSound&&b.title.endsWith(' · No audio'))b.title=b.title.slice(0,-11);
  }
 }
 window.nstudioHasAudio=hasTrack;
 window.nstudioRefreshAudio=refresh;
 const baseDraw=draw,baseMix=mix,baseInspector=syncClipInspector;
 draw=function(){baseDraw();refresh()};
 mix=function(){baseMix();refresh()};
 syncClipInspector=function(){baseInspector();refresh()};
 for(const id of ['monitorVolume','extraVolume'])$(id).addEventListener('input',refresh);
 $('monitorMute').addEventListener('click',refresh);
 refresh();
})();
