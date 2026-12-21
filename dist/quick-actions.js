"use strict";
// Shared v17 editor operations. Never modify Buffer credentials or delete remote posts on Reset.
(() => {
 const set=(id,v)=>{const e=$(id);if(e)e[e.type==='checkbox'?'checked':'value']=v;};
 const click=id=>$(id)?.click();
 function clearCaptions(){selectedCaption=null;captionTrackKey='';$('cues').value='';captionEngine.restore([]);$('cues').dispatchEvent(new Event('input',{bubbles:true}));}
 function removeMain(){
  if(!media[0])return;
  ++loadSerial[0];++loadSerial[1];stopEditorPlayback();releaseMedia(media[0]);media[0]=null;
  if(media[1]?.play)media[1].loop=false;
  // Keep independent overlays, secondary footage and manually imported audio. Source-bound cuts/captions cannot survive removal.
  timelineMain=null;cutPoints=[];removedRanges=[];clipOrder=[];playingPiece=null;cutHistory=[];cutRedo=[];restoreSegmentEdits([]);autoZooms=[];window.autoAccents=[];
  for(const a of extraAudioTracks)a.anchor=null;
  for(const a of extraAudioTracks)a.player?.pause?.();clearCaptions();
  set('f0','');set('begin',0);set('end','');set('seek',0);$('file0').textContent='+ Choose main video';$('sourceInfo').textContent='No main video';$('play').textContent='Play';sourceRate=30;
  clearSelection(false);clearFinished();if(media[1]&&!split)mode(true);mix();updatePost();draw();
  showStatus(media[1]?'Main video removed. Secondary clip kept; preview it or add a new main video.':'Main video removed. Choose a new main video to continue.');
 }
 function deleteSelection(){
  if(busy)return;
  const kind=selectedLayer;
  if(selectedCaption){if(!busy)removeCaption();if(!selectedCaption)clearSelection();return;}
  if(selectedAudio>=0){click('audioRemove');clearSelection();return;}
  if(kind===1||selectedSecondary){click('remove');clearSelection();return;}
  if(kind===0||selectedPiece>=0){
   const p=selectedSpan()||spanAtTime(media[0]?.currentTime||0);if(!p)return;
   if(editedDuration()-(p[1]-p[0])<.1){removeMain();return;}
   selectedPiece=pieces().findIndex(q=>q[0]===p[0]&&q[1]===p[1]);originalDelete();clearSelection();return;
  }
  if(!['cap','bar','cue','line'].includes(kind))return;
  if(kind==='cue'){cutCommit();clearCaptions();}
  else if(kind==='cap'){set('text','');cap=null;}
  else if(kind==='bar'){++stamp;logo=null;customLogo=null;bar=null;set('mark',false);set('creator','');set('bannerPreset','');const f=$('brand').querySelector('input[type=file]');if(f)f.value='';}
  else if(kind==='line'){set('neon',false);manualY=null;manualX=W/2;pinned=false;$('neon').onchange?.();}
  clearSelection(false);clearFinished();draw();showStatus((layerNames[kind]||'Item')+' removed.');
 }
 const originalDelete=$('deleteSegment').onclick;
 $('deleteSegment').onclick=deleteSelection;
 const previewDelete=document.createElement('button');previewDelete.type='button';previewDelete.id='previewDelete';previewDelete.textContent='Delete';previewDelete.title='Delete selected item (Delete)';previewDelete.onclick=deleteSelection;$('resetLayer').after(previewDelete);
 const beforeTimeline=updateTimeline;
 updateTimeline=function(){beforeTimeline();$('deleteSegment').disabled=busy||!(selectedCaption||selectedAudio>=0||selectedPiece>=0||selectedSecondary||(['bar','cap','cue','line'].includes(selectedLayer)&&selectionRect())||typeof selectedLayer==='number'&&media[selectedLayer]);previewDelete.disabled=$('deleteSegment').disabled;};
 // Wheel uses actual foreground under cursor; apply same segment geometry as inspector and renderer.
 function zoomVideo(n,delta,reset=false){
  if(busy||!media[n]||n&&!split)return false;
  if(n&&$('fit').checked)set('fit',false);
  const p=n?null:(selectedSpan()||spanAtTime(media[0]?.currentTime||0));
  if(p){focusTimeline('main',pieces().findIndex(q=>q[0]===p[0]&&q[1]===p[1]));const s=ensureSegment(p);s.view[2]=reset?1:clamp(s.view[2]+delta,.1,4);}
  else{selectLayer(n);views[n][2]=reset?1:clamp(views[n][2]+delta,.1,4);}
  focusLayer(n);clearFinished();draw();return true;
 }
 cv.onwheel=e=>{if(busy||$('stage').classList.contains('previewFull')||!e.deltaY)return;const [x,y]=point(e),n=+(split&&y>topH());if(!media[n])return;e.preventDefault();
  // A wheel over main footage should zoom the span currently visible, not a previously selected off-screen span.
  if(n===0){const p=spanAtTime(media[0].currentTime);if(p)selectedPiece=pieces().findIndex(q=>q[0]===p[0]&&q[1]===p[1]);}
  zoomVideo(n,-Math.sign(e.deltaY)*.05);
 };
 // The existing +/- buttons share the same independent segment state.
 for(const [id,delta] of [['less',-.1],['more',.1]])$(id).onclick=()=>zoomVideo($('target').selectedIndex,delta);
 const priorReset=resetSection;
 resetSection=function(id,quiet=false){
  if(busy||id==='publish'&&bufferBusy||id==='published'&&bufferListBusy)return;
  if(id==='publish'){
   // Forget the post attachment and all composer settings, never the current edit or saved credentials.
   ++deliveryRun;clearFinished();resetVideoPublish();window.nstudioResetPublishSource?.();set('socialSafe',false);$('socialSafe').dispatchEvent(new Event('change'));set('socialPreviewAccount','');$('finished').textContent='Choose a file or use the current edited video.';
   if(!quiet)showStatus('Post reset. Your edited timeline and connected accounts are unchanged.');return;
  }
  if(id==='published'){set('bufferFilter','sent');clearBufferPosts();if(!quiet)showStatus('Published filters reset. No posts deleted.');return;}
  if(id==='frame'){
   // Layout reset must not change overlay position, trim, captions or media.
   const m=$('mute0').checked;mode(true);set('mute0',m);setCanvasRatio('9:16');const overlayBar=bar;setBlur(true);bar=overlayBar;mix();set('ratio',Math.round(H/4)*2);set('sharp',52);set('bandY',48);set('fit',false);set('showSplitRatio',false);$('percent').textContent='52%';
   views.forEach((_,i)=>views[i]=[.5,.5,1]);for(const s of segmentEdits)s.view=[.5,.5,1];focusLayer(0);
  }else if(id==='clipEdit'){
   click('clipResetTransform');click('clipResetAudio');const f=editableFx(clipTrack);f.clipBlur=0;if(f.effect==='blur')f.effect='none';if(clipTrack)set('offset',0);mix();sync();
  }else if(id==='visualEffects'){
   cutCommit();const defaults=defaultFx();for(const k of Object.keys(defaults))if(!(k in geometry))setLookValue(k,defaults[k]);syncFxUI();
  }else if(id==='headline'){
   priorReset(id,true);set('text','');cap=null;$('headlineSuggestions').hidden=true;$('headlineSuggestions').replaceChildren();
  }else if(id==='brand'){
   priorReset(id,true);++stamp;logo=null;customLogo=null;bar=null;set('creator','');set('mark',false);set('bannerSearch','');set('bannerPreset','');const f=$('brand').querySelector('input[type=file]');if(f)f.value='';
  }else if(id==='words'){
   if($('cues').value)cutCommit();priorReset(id,true);clearCaptions();
   set('accuracy','tiny');set('captionSource','mix');set('captionBackend','local');$('captionStatus36').textContent='';
   // Custom censorship dictionary is a user preference: its separate Restore defaults remains available.
  }else if(id==='trim'){
   // Restore cuts and then the original source trim, retaining source-relative caption timing.
   if(validTrim()){click('trimReset');click('trimReset');}
  }else if(id==='mixer'){
   priorReset(id,true);for(const a of extraAudioTracks){a.volume=.65;a.fadeIn=0;a.fadeOut=0;}for(const s of segmentEdits){s.volume=100;s.mute=!!s.detached;}mix();syncExtraAudio(true);set('musicSearch','');$('musicSearch')?.oninput?.();set('sfxSearch','');$('sfxSearch')?.oninput?.();set('tiktokAudioLink','');
   if(selectedAudio>=0)set('extraVolume',65);
  }else if(id==='safeZones'){
   priorReset(id,true);setSafeGuide(false);draw();return;
  }else if(id==='library'){
   gameTargetTouched=false;syncGameplayDestination();priorReset(id,quiet);return;
  }else if(id==='streamers'||id==='projects'){
   priorReset(id,quiet);return;
  }else {priorReset(id,quiet);return;}
  clearSelection(false);clearFinished();draw();if(!quiet)showStatus(pages[id][0]+' reset.');
 };
 // Existing reset buttons call the shared reset function, including effects' override.
 for(const id of Object.keys(pages))if($('reset_'+id))$('reset_'+id).onclick=()=>resetSection(id);
 // The global reset keeps text/media as promised; explicit section reset may clear that section's content.
 const resetAll=$('resetAll').onclick;
 $('resetAll').onclick=()=>{const current=resetSection;resetSection=priorReset;try{resetAll();}finally{resetSection=current;}};
 // Preserve selection for wheel/zoom/delete controls despite global outside-click deselection.
 for(const id of ['less','more','centre','reset_clipEdit','reset_visualEffects','deleteSegment','previewDelete'])selectionActions.add(id);
 window.nstudioQuickAction=id=>{  if(id==='delete'||id==='deleteAlt'){click('deleteSegment');return true;}
  if(id==='deselect'){window.composition?.releaseOverlay();clearSelection();return true;}
  if(['zoomIn','zoomOut','zoomReset'].includes(id)){const n=typeof selectedLayer==='number'?selectedLayer:0;zoomVideo(n,id==='zoomIn'?.1:-.1,id==='zoomReset');return true;}
  if(id==='selectMain'){const p=spanAtTime(media[0]?.currentTime||0);if(p)focusTimeline('main',pieces().findIndex(q=>q[0]===p[0]&&q[1]===p[1]));return true;}
  if(id==='selectSecondary'){if(media[1]&&split)focusTimeline('secondary');return true;}
  if(id==='resetSection'){const section=Object.keys(pages).find(k=>!$(k).hidden);if(section)resetSection(section);return true;}
  if(id==='splitLayout'){mode(!split);clearFinished();draw();return true;}
  const target={openPublish:'publish',openCaptions:'words',openAudio:'mixer',openText:'headline',exportPanel:'quality'}[id];if(target){tab(target);return true;}
  return false;
 };
 // The contextual Clip inspector follows the selection: once nothing is selected,
 // return to the Media tab so the preview gets the space back.
 const priorClear=clearSelection;
 clearSelection=function(redraw=true){priorClear(redraw);const m=document.querySelector('main');if(m&&m.classList.contains('contextInspector')&&!hasEditorSelection())openTopTab('media');};
 draw();
})();
