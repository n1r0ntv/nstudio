/* NStudio publishing workspace. The social UI is a local simulation, never a live post. */
(() => {
  const by=id=>document.getElementById(id), section=by('publish'), main=document.querySelector('main');
  const hosted=typeof webEdition!=='undefined'&&webEdition;
  const make=(tag,id,cls,text)=>{const e=document.createElement(tag);if(id)e.id=id;if(cls)e.className=cls;if(text)e.textContent=text;return e};
  const button=(id,text,fn)=>{const b=make('button',id,'',text);b.type='button';b.addEventListener('click',fn);return b};
  // Retain the existing form elements and IDs: all provider handlers, emoji and
  // hashtag completion, validation, credential storage and file URLs stay shared.
  const heading=section.querySelector('.panelHeading')||section.querySelector('h2');
  const content=make('div','publishWorkspace','publishWorkspace'), form=make('div','publishComposer','publishComposer'), preview=make('div','socialPreview','socialPreview');
  const header=make('div','publishWorkspaceHeader','publishWorkspaceHeader');
  header.append(make('div','','publishHeading','Create post'),button('publishBack','Back to editor',()=>tab('frame')));
  if(heading){heading.hidden=true;const reset=heading.querySelector('button');if(reset){reset.textContent='Reset post';header.append(reset);}}
  const existing=[...section.children].filter(e=>e!==heading);
  const final=by('finalVideo');
  for(const e of existing)if(e!==final)form.append(e);
  section.append(header,content);content.append(form,preview);
  const sourceButtons=make('div','','publishSourceButtons');
  const exportCurrent=button('publishUseCurrent','Use current edited video',async()=>{
    if(busy||bufferBusy||!media[0])return;
    if(!media[0].paused)await by('play').onclick();
    const old=finishedFile, previous={};
    savePlatform();const saved=structuredClone(drafts),savedPlatform=platform.value,savedShared=shared.checked,savedDescription=sharedDescription;
    for(const id of ['desc','bufferMode','bufferDate','bufferTitle','bufferKids','bufferFeed','bufferFirstComment','bufferCover','title','site','tagPlatform']){const el=by(id);previous[id]=el.type==='checkbox'?el.checked:el.value;}
    const ids=new Set([...document.querySelectorAll('.bufferChannel:checked')].map(x=>x.value));
    await by('save').onclick();
    if(finishedFile&&finishedFile!==old){
      for(const [id,value] of Object.entries(previous)){const el=by(id);el[el.type==='checkbox'?'checked':'value']=value;}
      drafts=saved;shared.checked=savedShared;sharedDescription=savedDescription;activePlatform=savedPlatform;platform.value=savedPlatform;loadPlatform(savedPlatform);syncPlatform();
      for(const el of document.querySelectorAll('.bufferChannel'))el.checked=ids.has(el.value);
      by('bufferMode').onchange();updatePost();setSource('finished');
    }
    sync();
  });
  sourceButtons.append(exportCurrent);by('ready').parentElement.after(sourceButtons);
  const editNote=make('small','publishEditNote','','Preview the current edit without exporting. Render the MP4 before sharing or posting.');sourceButtons.after(editNote);
  // Static edition uses manual posting; never expose a key or pretend a preview is connected.
  if(hosted){const n=make('small','publishHostedNote','publishNotice','Private Web edition · preview, export and manual sharing are available. Automatic publishing needs a secure server connection.');form.prepend(n);}
  const top=make('div','','socialPreviewTop');
  const title=make('h3','socialPreviewTitle','','TikTok preview');
  const platform=make('select','socialPreviewPlatform');platform.setAttribute('aria-label','Preview platform');
  for(const [id,name] of [['tiktok','TikTok'],['instagram','Instagram Reels'],['youtube','YouTube Shorts'],['twitter','X']])platform.append(new Option(name,id));
  const platformBar=make('div','publishPlatformTabs','publishPlatformTabs');
  platformBar.setAttribute('role','group');platformBar.setAttribute('aria-label','Edit platform post');
  const platformButtons={};
  for(const [key,name] of [['tiktok','TikTok'],['instagram','Instagram'],['youtube','YouTube'],['twitter','X']]){
    const b=button('publishTab'+name,name,()=>{platform.value=key;syncPlatform();});platformButtons[key]=b;platformBar.append(b);
  }
  form.prepend(platformBar);
  const destinationTools=make('div','publishDestinationTools','publishDestinationTools');
  const only=button('publishOnlyPlatform','Post to this platform only',()=>selectDestinations(false));
  const all=button('publishAllPlatforms',hosted?'Use one description for all previews':'Post to all connected',()=>selectDestinations(true));
  const destinationNote=make('small','publishDestinationNote','','Choose who receives the post below. Use the platform tabs above to edit and preview.');
  const sharedLabel=make('label','publishSharedLabel','publishSharedLabel');
  const shared=make('input','publishSharedDescription');shared.type='checkbox';sharedLabel.append(shared,document.createTextNode('Use the same description for all platforms'));
  destinationTools.append(only,all,sharedLabel,destinationNote);by('bufferChannels').after(destinationTools);const explain=make('small','','','1. Choose a platform tab to edit and preview. 2. Select posting accounts below.');platformBar.before(explain);
  if(hosted){only.hidden=true;destinationNote.textContent='Preview every platform with the same description. Automatic posting requires a secure publishing backend.';}
  shared.addEventListener('change',()=>{if(shared.checked){const item=getDraft(activePlatform);item.desc=by('desc').value;sharedDescription=item.desc;}else{getDraft(activePlatform).desc=by('desc').value;}loadPlatform(activePlatform);syncPlatform();});
  const defaults=()=>({desc:'',bufferTitle:'',title:'',bufferCover:'',bufferFirstComment:'',bufferFeed:true,bufferKids:false});
  const fields=Object.keys(defaults());let drafts={},activePlatform='tiktok',sharedDescription='';
  const getDraft=key=>drafts[key]||(drafts[key]=defaults());
  function savePlatform(){const item=getDraft(activePlatform);for(const id of fields){const e=by(id);if(id==='desc'&&shared.checked){sharedDescription=e.value;continue;}item[id]=e.type==='checkbox'?e.checked:e.value;}return item;}
  function loadPlatform(key){const item=getDraft(key);for(const id of fields){const e=by(id);e[e.type==='checkbox'?'checked':'value']=id==='desc'&&shared.checked?sharedDescription:item[id];}by('tagSuggestions').hidden=true;by('desc').setAttribute('aria-expanded','false');by('tagStatus').textContent='';}
  window.nstudioPublishDrafts={get(key){savePlatform();return {...getDraft(key),desc:shared.checked?sharedDescription:getDraft(key).desc};},active:()=>activePlatform,reset(){drafts={};sharedDescription='';shared.checked=false;loadPlatform(activePlatform);syncPlatform();}};
  const PLATFORMS=['tiktok','instagram','youtube','twitter'];
  function selectDestinations(allThree){
    if(hosted){if(allThree&&!shared.checked){shared.checked=true;shared.dispatchEvent(new Event('change'));}return;}
    const choices=bufferChannels.filter(c=>PLATFORMS.includes(String(c.service).toLowerCase()));
    const groups=[...new Set(choices.map(c=>c.org))];
    // Every platform connected in one Buffer organization (the free plan covers three channels, so not all four are required).
    const selected=groups.map(org=>(allThree?PLATFORMS:[activePlatform]).map(key=>choices.find(c=>c.org===org&&String(c.service).toLowerCase()===key)).filter(Boolean)).sort((a,b)=>b.length-a.length)[0];
    if(!selected?.length){destinationNote.textContent=allThree?'Connect your TikTok, Instagram, YouTube or X in Buffer first.':'Connect '+configs[activePlatform].title+' in Buffer first.';return;}
    const ids=new Set(selected.map(c=>c.id));for(const e of document.querySelectorAll('.bufferChannel'))e.checked=ids.has(e.value);
    if(allThree&&!shared.checked){shared.checked=true;shared.dispatchEvent(new Event('change'));}
    destinationNote.textContent=allThree?selected.map(c=>configs[String(c.service).toLowerCase()].title).join(', ')+' selected. One description; platform-specific options stay separate.':configs[activePlatform].title+' selected.';refreshPublishUI();
  }
  const account=make('select','socialPreviewAccount');account.setAttribute('aria-label','Preview account');
  platform.hidden=true;top.append(title,platform,account);preview.append(top);
  const src=make('div','','socialSourceSwitch');
  const currentBtn=button('socialCurrent','Current edit',()=>setSource('current'));
  const finishedBtn=button('socialFinished','Finished MP4',()=>setSource('finished'));
  src.append(currentBtn,finishedBtn);preview.append(src);
  const device=make('div','socialDevice','socialDevice');device.dataset.previewPlatform='tiktok';
  const canvas=make('canvas','socialCanvas','socialMedia');canvas.setAttribute('aria-label','Current edited video preview');
  final.classList.add('socialMedia');final.controls=false;final.playsInline=true;
  const placeholder=make('div','socialEmpty','socialEmpty','Add a video to see your post preview.');
  const chrome=make('div','socialChrome','socialChrome');chrome.setAttribute('aria-hidden','true');
  const chromeTop=make('div','socialChromeTop','socialChromeTop');
  const rail=make('div','socialRail','socialRail');
  const bottom=make('div','','socialBottom');
  const username=make('b','socialUsername','','@youraccount');
  const text=make('div','socialDescription','socialDescription');
  const shortTitle=make('b','socialShortTitle','socialShortTitle');
  const sound=make('div','socialSound','socialSound','♫  Original audio');
  bottom.append(username,shortTitle,text,sound);
  const nav=make('div','socialNav','socialNav');
  const bounds=make('div','socialSafeBounds','socialSafeBounds');bounds.hidden=true;
  chrome.append(chromeTop,rail,bottom,nav,bounds);device.append(canvas,final,placeholder,chrome);preview.append(device);
  const transport=make('div','','socialTransport');
  const play=button('socialPlay','Play',async()=>{
    if(busy||source==='none')return;
    if(source==='finished'&&finishedFile){if(final.paused){if(final.ended)final.currentTime=0;try{await final.play()}catch{notice.textContent='Playback unavailable. Try a supported MP4.'}}else final.pause();}
    else if(media[0])await by('play').onclick();sync();
  });
  const seek=make('input','socialSeek');seek.type='range';seek.min=0;seek.max=1;seek.step=.01;seek.value=0;seek.setAttribute('aria-label','Preview playhead');
  seek.addEventListener('input',()=>{if(source==='none')return;if(source==='finished'&&finishedFile&&Number.isFinite(final.duration))final.currentTime=+seek.value;else if(media[0]){by('seek').value=+seek.value;by('seek').oninput();}syncTransport();});
  const time=make('output','socialTime','','0:00 / 0:00');
  const mute=button('socialMute','Mute',()=>{if(source==='none')return;if(source==='finished')final.muted=!final.muted;else by('monitorMute').click();syncTransport();});
  transport.append(play,seek,time,mute);preview.append(transport);
  const full=button('socialFullscreen','⛶ Full screen',()=>setFull(!preview.classList.contains('socialFull')));full.setAttribute('aria-label','Toggle full-screen social preview');top.append(full);
  let fullAnchor=null;
  function setFull(on){if(on){if(fullAnchor)return;fullAnchor=document.createComment('social preview position');preview.before(fullAnchor);document.body.append(preview);preview.classList.add('socialFull');full.textContent='✕ Exit full screen';full.focus();}else if(fullAnchor){fullAnchor.replaceWith(preview);fullAnchor=null;preview.classList.remove('socialFull');full.textContent='⛶ Full screen';full.focus();}}
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&fullAnchor){e.preventDefault();setFull(false);}});
  const safeLabel=make('label','','socialSafeLabel');const safe=make('input','socialSafe');safe.type='checkbox';safeLabel.append(safe,document.createTextNode('Show safe zones'));preview.append(safeLabel);
  const notice=make('small','socialPreviewNotice','','Simulated platform layout. Actual apps may display overlays differently.');preview.append(notice);
  const status=make('small','publishWorkspaceStatus','publishWorkspaceStatus');status.setAttribute('role','status');form.append(status);
  const guard=make('small','publishReviewNotice','publishNotice');sourceButtons.after(guard);const send=by('bufferSend').onclick,share=by('share').onclick;by('bufferSend').onclick=function(e){if(source!=='finished'){status.textContent='Review the finished MP4 or render the current edit before publishing.';return;}return send.call(this,e);};by('share').onclick=function(e){if(source!=='finished'){status.textContent='Review the finished MP4 or render the current edit before sharing.';return;}return share.call(this,e);};const count=make('small','socialDescriptionCount');by('desc').parentElement.after(count);
  const configs={tiktok:{title:'TikTok',site:'TikTok',top:'Following     For You',nav:'Home      Friends      +      Inbox      Profile',icons:['user','heart','reply','save','share'],bounds:[120,240,300,660]},instagram:{title:'Instagram Reels',site:'Instagram',top:'Reels     Friends',nav:'Home       Search       +       Reels       Profile',icons:['heart','reply','repost','send','more'],bounds:[65,269,227,672]},youtube:{title:'YouTube Shorts',site:'YouTube',top:'Shorts',nav:'Home      Shorts      +      Subscriptions      You',icons:['up','down','reply','share','remix'],bounds:[48,288,192,672]},twitter:{title:'X',site:'X',top:'For you     Following',nav:'Home      Search      Notifications      Messages',icons:['reply','repost','heart','save','share'],bounds:[60,160,180,480]}};
  let source='current',active=false,timer=0,lastFile=null,lastPaint=0;
  window.nstudioResetPublishSource=()=>{final.pause();stopCurrent();source='none';lastFile=finishedFile;sync();};
  function stopCurrent(){if(previewClock()?.paused===false||by('play').textContent==='Pause')stopEditorPlayback();}
  function setSource(value){if(value==='finished'&&!finishedFile)return;if(value==='current'&&!media[0]&&finishedFile)return;if(value!==source){final.pause();stopCurrent();}source=value;sync();}
  function glyph(name){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 32 32');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','2.4');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',name==='down'?guideGlyphs.up:guideGlyphs[name]||guideGlyphs.more);if(name==='down')p.setAttribute('transform','rotate(180 16 16)');svg.append(p);return svg;}
  function selectedAccounts(){return typeof bufferChannels==='undefined'?[]:bufferChannels.filter(c=>String(c.service).toLowerCase()===platform.value)}
  function syncAccount(){const list=selectedAccounts(),key=JSON.stringify(list.map(c=>[c.id,c.displayName,c.name]));if(account.dataset.key!==key){const prior=account.value;account.replaceChildren(new Option('Preview account',''),...list.map(c=>new Option(c.displayName||c.name||c.id,c.id)));account.dataset.key=key;account.value=list.some(c=>c.id===prior)?prior:(list.find(c=>[...document.querySelectorAll('.bufferChannel:checked')].some(x=>x.value===c.id))||list[0])?.id||'';}account.hidden=!list.length;const c=list.find(x=>x.id===account.value);username.textContent=c?'@'+String(c.name||c.displayName||'youraccount').replace(/^@/,''):'@youraccount';}
  function syncPlatform(){const cfg=configs[platform.value];if(activePlatform!==platform.value){savePlatform();activePlatform=platform.value;loadPlatform(activePlatform);}for(const [key,b] of Object.entries(platformButtons))b.setAttribute('aria-pressed',String(key===activePlatform));only.textContent='Post to '+cfg.title+' only';by('publishPlatformHeading').textContent=shared.checked?'Shared description · all platforms':cfg.title+' description';by('trendLink').hidden=activePlatform!=='tiktok';device.dataset.previewPlatform=platform.value;title.textContent=cfg.title+' preview';chromeTop.textContent=cfg.top;nav.textContent=cfg.nav;rail.replaceChildren(...cfg.icons.map(glyph));by('tagPlatform').value=cfg.site;by('site').value=cfg.site;updatePost();syncAccount();syncText();syncSafe();}
  function syncText(){text.textContent=by('desc').value||'Your description and hashtags';shortTitle.hidden=platform.value!=='youtube';shortTitle.textContent=platform.value==='youtube'?(by('bufferTitle').value.trim()||autoShortTitle()):'';const xLen=platform.value==='twitter'?xPostLength(by('desc').value):0;count.textContent=platform.value==='twitter'?xLen+' / '+X_FREE_LIMIT+' characters'+(xLen>X_FREE_LIMIT?' · too long unless you have X Premium':' · hashtags included'):Array.from(by('desc').value).length+' characters · hashtags included';}
  function syncSafe(){const [l,t,r,b]=configs[platform.value].bounds;bounds.hidden=!safe.checked;Object.assign(bounds.style,{left:l/1080*100+'%',right:r/1080*100+'%',top:t/1920*100+'%',bottom:b/1920*100+'%'});}
  function fmt(v){v=Number.isFinite(v)?Math.max(0,v):0;return Math.floor(v/60)+':'+String(Math.floor(v%60)).padStart(2,'0');}
  function syncTransport(){const use=source==='finished'&&finishedFile,m=source==='none'?null:use?final:media[0];const min=0,max=source==='none'?0:use?final.duration:(typeof editedDuration==='function'?editedDuration():end()-start()),t=source==='none'?0:use?(m?.currentTime||0):typeof editTime==='function'?editTime(m?.currentTime||start()):Math.max(0,(m?.currentTime||0)-start());seek.disabled=!m||!Number.isFinite(max)||max<=min;seek.min=Number.isFinite(min)?min:0;seek.max=Number.isFinite(max)&&max>min?max:min+1;if(!seek.matches(':active'))seek.value=t;time.textContent=fmt(t-min)+' / '+fmt(max-min);play.disabled=!m||busy;play.textContent=m&&!m.paused?'Pause':'Play';const silent=!!m&&(use?window.nstudioHasAudio?.(finishedFile)===false:by('monitorMute').disabled);mute.disabled=!m||silent;mute.textContent=silent?'No audio':(use?final.muted:monitorMuted)?'Unmute':'Mute';}
  function sync(){if(finishedFile!==lastFile){if(finishedFile){source='finished';stopCurrent();}else{source='current';final.pause();}lastFile=finishedFile;}if(source==='finished'&&!finishedFile)source='current';const live=source==='current'&&!!media[0],file=source==='finished'&&!!finishedFile;placeholder.textContent=source==='none'?'Choose a file or use the current edited video.':'Add a video to see your post preview.';canvas.hidden=!live;final.hidden=!file;placeholder.hidden=live||file;currentBtn.disabled=!media[0];finishedBtn.disabled=!finishedFile;for(const [b,on] of [[currentBtn,source==='current'],[finishedBtn,source==='finished']])b.setAttribute('aria-pressed',String(on));exportCurrent.disabled=busy||bufferBusy||!media[0];guard.hidden=!finishedFile||source==='finished';guard.textContent='The preview is showing your current edit. Select Finished MP4 to review the file before publishing, or render the current edit.';syncTransport();syncAccount();syncText();}
  function frame(now){if(!active)return;if(now-lastPaint>=65){lastPaint=now;sync();if(source==='current'&&media[0]&&!busy){if(canvas.width!==cv.width||canvas.height!==cv.height){canvas.width=cv.width;canvas.height=cv.height;}canvas.getContext('2d').drawImage(cv,0,0);}}timer=requestAnimationFrame(frame);}
  // Keep the original editor painter, but exclude handles/guides while the publishing workspace is visible.
  function activate(on){if(active===on)return;active=on;main.classList.toggle('publishingWorkspace',on);if(on){by('tools').scrollTop=0;sync();draw();timer=requestAnimationFrame(frame);}else{setFull(false);cancelAnimationFrame(timer);final.pause();stopCurrent();draw();}}
  platform.addEventListener('change',syncPlatform);by('site').addEventListener('change',()=>{platform.value=by('site').value==='X'?'twitter':by('site').value.toLowerCase();syncPlatform();});account.addEventListener('change',syncAccount);safe.addEventListener('change',syncSafe);by('desc').addEventListener('input',syncText);by('bufferTitle').addEventListener('input',syncText);
  const state=new MutationObserver(()=>activate(!section.hidden));state.observe(section,{attributes:true,attributeFilter:['hidden']});
  new MutationObserver(()=>{status.textContent=by('msg').textContent}).observe(by('msg'),{childList:true,characterData:true,subtree:true});
  syncPlatform();sync();activate(!section.hidden);
})();
