"use strict";
// Main and Gameplay share the same PC chooser and keep their existing libraries.
(()=>{
 const chooser=$('sourcePicker'),duration=$('stillPicker');
 let slot=0;
 function open(n){
  if(busy||projectOperation||chooser.open||duration.open)return;
  if(previewClock()?.paused===false)stopEditorPlayback();
  slot=n;
  $('sourceTitle').textContent=n?'Gameplay':'Main video';
  $('sourceLibraryName').textContent=n?'Gameplay library':'Streamers';
  $('sourceLibraryHelp').textContent=n?'Browse included loops and online footage':'Find a Kick or Twitch clip to edit';
  $('sourceReplacement').hidden=!media[n];
  $('sourceReplacement').textContent=n?'Adding media replaces the current secondary clip.':'Replacing Main resets its cuts, audio layers and captions.';
  chooser.showModal();
 }
 $('sourceClose').onclick=()=>chooser.close();
 $('sourcePC').onclick=()=>{
  chooser.close();
  $('f'+slot).click();
 };
 $('sourceLibrary').onclick=()=>{
  chooser.close();
  if(slot){
   const target=$('gameTarget');
   target.value='1';
   target.dispatchEvent(new Event('change',{bubbles:true}));
   tab('library');
  }else tab('streamers');
 };
 $('quickMain').onclick=()=>open(0);
 $('quickGameplay').onclick=()=>open(1);
 for(const n of [0,1]){
  const label=$('file'+n).closest('label');
  label.tabIndex=0;label.setAttribute('role','button');
  label.setAttribute('aria-label',n?'Choose gameplay source':'Choose main source');
  label.addEventListener('click',e=>{
   if(e.target===$('f'+n))return;
   e.preventDefault();open(n);
  });
  label.onkeydown=e=>{
   if(e.key==='Enter'||e.key===' '){e.preventDefault();open(n)}
  };
 }
 function askSeconds(file){
  $('stillName').textContent=file.name||'Still image';
  $('stillSeconds').value='5';
  return new Promise(resolve=>{
   duration.returnValue='';
   duration.onclose=()=>{
    duration.onclose=null;
    resolve(duration.returnValue==='use'?+$('stillSeconds').value:0);
   };
   duration.showModal();$('stillSeconds').select();
  });
 }
 // A sparse silent MP4 uses the existing video clock, trim, split, save and export code.
 // Repeated stills need only one sample per second, plus the final fractional second.
 async function makeClip(file,seconds){
  const M=await MB;
  const bitmap=await createImageBitmap(file);
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,3840/Math.max(bitmap.width,bitmap.height),2160/Math.min(bitmap.width,bitmap.height));
  const even=x=>Math.max(2,Math.round(x*scale/2)*2);
  const width=canvas.width=even(bitmap.width),height=canvas.height=even(bitmap.height);
  try{
   const ctx=canvas.getContext('2d',{alpha:false});
   ctx.imageSmoothingQuality='high';
   ctx.drawImage(bitmap,0,0,width,height);
  }finally{bitmap.close()}
  const bitrate=8000000;
  if(!await M.canEncodeVideo('avc',{width,height,bitrate,frameRate:1}))throw Error('Cannot encode this image size. Try a smaller PNG or JPEG.');
  const out=new M.Output({format:new M.Mp4OutputFormat({fastStart:'in-memory'}),target:new M.BufferTarget()});
  const video=new M.CanvasSource(canvas,{codec:'avc',bitrate,keyFrameInterval:2});
  out.addVideoTrack(video);
  let completed=false;
  try{
   await out.start();
   for(let t=0;t<seconds;t++)await video.add(t,Math.min(1,seconds-t));
   await out.finalize();completed=true;
   return new File([out.target.buffer],(file.name||'Still').replace(/\.[^.]+$/,'')+'-still.mp4',{type:'video/mp4'});
  }finally{
   if(!completed)try{await out.cancel()}catch{}
   canvas.width=canvas.height=1;
  }
 }
 window.nstudioMainStill=async(file,label,options)=>{
  if(duration.open||busy||projectOperation)return false;
  const before=loadSerial[0];
  const seconds=await askSeconds(file);
  if(!(seconds>=.1&&seconds<=300))return false;
  const task=taskProgress.begin(file.name||'Image','Preparing still image…');
  try{
   const clip=await makeClip(file,seconds);
   if(busy||before!==loadSerial[0]||projectOperation)return false;
   const ok=await load(0,clip,label||file.name,options);
   if(ok&&!media[1]&&split)mode(false);
   if(ok)showStatus('Still image added · '+seconds+' s');
   return ok;
  }catch(err){showStatus('Cannot add image. '+err.message);return false}
  finally{task.end()}
 };
})();
