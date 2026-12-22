"use strict";
// Independent graphic and adjustment clips use the edited clock, in seconds.
(()=>{
 const inspector=$('inspector34'),grid=$('timelineTracks');
 let clips=[],selected=null,snap=true,lastDuration=-1;
 const images=new Map(),active=()=>clips.find(x=>x.id===selected);
 const effects=['Warm film','Cool daylight','Monochrome','High contrast','Soft focus','Flash','Fade in','Fade out','White fade','Zoom in','Slide in'];
 const animations=['Still','Fade','Rise','Pop','Typewriter','Slide'];
 const options=list=>list.map(v=>'<option>'+v+'</option>').join('');
 inspector.innerHTML='<b>Graphic layers</b><div class="row"><button id="title34">＋ Text</button><button id="still34">＋ Image</button><input type="file" accept="image/*" hidden id="image34"></div>'+
 '<label>Filter, effect or transition<select id="effect34">'+options(effects)+'</select></label><button id="apply34">＋ Add at playhead</button>'+
 '<label><input type="checkbox" id="snap34" checked>Snap to clips and playhead</label><small>Drag a layer to move it. Drag either edge to trim.</small><div id="details34" hidden>'+
 '<hr><div class="bar34"><b id="name34"></b><button id="visibility34"></button></div>'+
 '<label>Start · seconds<input id="at34" type="number" min="0" step=".01"></label><label>Duration · seconds<input id="length34" type="number" min=".04" step=".01"></label>'+
 '<label>Intensity / opacity<input id="alpha34" type="range" min="0" max="100"></label>'+
 '<div id="graphic34"><div id="type34"><label>Text<textarea id="text34" rows="2"></textarea></label><label>Fill<input id="color34" type="color"></label></div>'+
 '<label>Animation<select id="anim34">'+options(animations)+'</select></label><label>Size<input type="range" min="2" max="100" id="size34"></label><label>Horizontal<input type="range" min="0" max="100" id="x34"></label><label>Vertical<input type="range" min="0" max="100" id="y34"></label></div>'+
 '<div class="row"><button id="copy34">Duplicate</button><button id="remove34">Delete layer</button></div></div>';
 function selectOverlay(id){
  clearSelection(false);
  selected=id;
  $('deleteSegment').disabled=false;
  $('previewDelete').disabled=false;
 }
 function releaseOverlay(){
  if(!selected)return;
  selected=null;clearSelection(false);syncPanel();
  grid.querySelectorAll('.selected34').forEach(b=>b.classList.remove('selected34'));
  draw();
 }
 document.addEventListener('pointerdown',e=>{
  if(selected&&e.target.closest('#cv,.segment,.audioSegment,.captionSegment,#bottomTrack,#layerPicker,#topTabs,#tabs,#tools34,#detailsTab34'))releaseOverlay();
 },true);
 for(const id of ['deleteSegment','previewDelete']){
  const old=$(id).onclick;
  $(id).onclick=e=>{
   if(!busy&&active())$('remove34').click();
   else old?.call($(id),e);
  };
 }
 const fields=['at','length','alpha','text','color','anim','size','x','y'];
 const label=x=>x.kind==='Text'?x.text.slice(0,32)||'Text':x.file?.name||x.kind;
 const laneType=x=>x.kind==='Image'?'Still':x.kind==='Text'?'Text':'FX';
 const overlaps=(a,b)=>a.at<b.at+b.length-.00001&&b.at<a.at+a.length-.00001;
 function reveal(x){
  if(!x||!media[0])return;
  stopEditorPlayback();
  seek(x.at+Math.min(.25,x.length/2));
 }
 function syncPanel(){
  const x=active();$('details34').hidden=!x;if(!x)return;
  $('name34').textContent=x.kind;$('visibility34').textContent=x.hide?'Show':'Hide';
  $('graphic34').hidden=!['Text','Image'].includes(x.kind);
  $('type34').hidden=x.kind!=='Text';
  $('anim34').lastElementChild.disabled=x.kind==='Image';
  for(const k of fields)$(k+'34').value=['at','length'].includes(k)?+x[k].toFixed(3):x[k];
 }
 function position(b,x,d){
  b.style.left=100*x.at/d+'%';b.style.width=100*x.length/d+'%';
  b.style.opacity=x.hide ? .48 : 1;b.textContent=label(x);
 }
 function rows(){
  grid.querySelectorAll('.overlayRow').forEach(r=>r.remove());
  const d=lastDuration=previewDuration();if(!d)return;
  const lanes=[];
  for(const x of clips){
   const type=laneType(x);
   const available=lanes.filter(l=>l.type===type&&!l.items.some(c=>overlaps(c,x)));
   let lane=available.find(l=>l.id===x.lane);
   if(!lane&&!x.lane)lane=available[0];
   if(!lane){
    const id=x.lane&&!lanes.some(l=>l.id===x.lane)?x.lane:x.id;
    lane={type,id,items:[]};lanes.push(lane);
   }
   x.lane=lane.id;lane.items.push(x);
  }
  const counts={};
  for(const lane of lanes){
   const row=document.createElement('div');row.className='track overlayRow';
   row.dataset.lane=lane.id;row.dataset.kind=lane.type;
   row.innerHTML='<span></span><div class="trackBody"></div>';
   counts[lane.type]=(counts[lane.type]||0)+1;
   row.firstChild.textContent=lane.type+' '+counts[lane.type];
   row.onpointerdown=e=>{
    e.stopPropagation();
    if(e.button===0&&!busy&&e.target===row.lastChild){
     const r=e.target.getBoundingClientRect();seek((e.clientX-r.left)*d/r.width);
    }
   };
   grid.append(row);
   for(const x of lane.items){
   const b=document.createElement('button');b.dataset.layer=x.id;row.lastChild.append(b);
   b.classList.toggle('selected34',selected===x.id);b.title=label(x);
   position(b,x,d);
   const select=()=>{
    selectOverlay(x.id);grid.querySelectorAll('.selected34').forEach(el=>el.classList.remove('selected34'));
    b.classList.add('selected34');$('layers34').click();syncPanel();
   };
   b.onpointerdown=e=>{
    e.stopPropagation();if(busy||e.button!==0)return;
    select();b.setPointerCapture(e.pointerId);
    const rect=b.getBoundingClientRect(),origin=e.clientX,unit=d/b.parentNode.clientWidth;
    const left=x.at,right=x.at+x.length,edge=Math.min(9,rect.width/4);
    const action=origin-rect.left<edge?'left':rect.right-origin<edge?'right':'move';
    const points=[0,d,previewPosition(),...clips.filter(c=>c!==x).flatMap(c=>[c.at,c.at+c.length])];
    let t=0;for(const [a,z] of sourceSegments()){t+=z-a;points.push(t)}
    const align=v=>{
     if(!snap||e.altKey)return v;
     const nearest=points.reduce((n,p)=>Math.abs(v-p)<Math.abs(v-n)?p:n);
     return Math.abs(nearest-v)<=8*unit?nearest:v;
    };
    let moved=false,destination=row;
    b.onpointermove=m=>{
     if(!moved){if(Math.hypot(m.clientX-origin,m.clientY-e.clientY)<3)return;cutCommit();moved=true}
     const delta=(m.clientX-origin)*unit;
     if(action==='left'){x.at=clamp(align(left+delta),0,right-.04);x.length=right-x.at}
     else if(action==='right')x.length=clamp(align(right+delta)-left,.04,d-left);
     else {
      const a=align(left+delta),z=align(right+delta);
      x.at=clamp(a===left+delta?z-x.length:a,0,Math.max(0,d-x.length));
     }
     if(action==='move'){
      destination.classList.remove('dropReady');
      const under=document.elementFromPoint(m.clientX,m.clientY)?.closest('.overlayRow');
      destination=under?.dataset.kind===lane.type?under:row;
      destination.classList.add('dropReady');
     }
     position(b,x,d);syncPanel();clearFinished();draw();
    };
    b.onlostpointercapture=()=>{
     b.onpointermove=null;destination.classList.remove('dropReady');
     if(!moved)return;
     const target=destination.dataset.lane;
     if(clips.some(c=>c!==x&&c.lane===target&&overlaps(c,x))){
      x.at=left;x.length=right-left;
      showStatus('Clips overlap. Drop in an empty part of the row.');
     }else x.lane=target;
     rows();syncPanel();reveal(x);
    };
   };
   b.onclick=e=>{e.stopPropagation();select();reveal(x)};
   }
  }
 }
 function changed(){clearFinished();syncPanel();rows();draw()}
 function add(kind,extra={}){
  const d=previewDuration();
  if(!media[0]||d<.04)return showStatus('Import a main video first.');
  const at=clamp(extra.at??previewPosition(),0,d-.04);
  cutCommit();selectOverlay(crypto.randomUUID());
  const x={kind,length:Math.min(/fade|flash|slide in|zoom in/i.test(kind) ? .6 : 3,d-at),alpha:100,x:50,y:50,size:kind==='Image'?40:8,text:'Your title',color:'#ffffff',anim:'Still',...extra,at,id:selected};
  clips.push(x);$('layers34').click();changed();
  grid.querySelector('.selected34')?.scrollIntoView({block:'nearest'});
 }
 $('title34').onclick=()=>add('Text');
 $('apply34').onclick=()=>add($('effect34').value);
 $('still34').onclick=()=>$('image34').click();
 async function image(file,at=previewPosition(),lane){
  if(!media[0])return showStatus('Import a main video first.');
  const original=media[0],bitmap=images.get(file)||await createImageBitmap(file);
  if(media[0]!==original||busy){if(!images.has(file))bitmap.close();return}
  images.set(file,bitmap);add('Image',{file,at,lane});reveal(active());
 }
 $('image34').onchange=async e=>{try{await image(e.target.files[0])}catch{showStatus('Unable to read image.')}e.target.value=''};
 $('snap34').onchange=e=>snap=e.target.checked;
 $('visibility34').onclick=()=>{cutCommit();active().hide=!active().hide;changed()};
 $('remove34').onclick=()=>{cutCommit();clips=clips.filter(x=>x.id!==selected);selected=null;clearSelection(false);changed()};
 $('copy34').onclick=()=>{const x=active();add(x.kind,{...x,at:Math.max(0,Math.min(x.at+x.length,previewDuration()-x.length))})};
 for(const k of fields){
  const el=$(k+'34');let editing=false;
  el.oninput=()=>{
   const x=active(),d=previewDuration();if(!x||el.value===''&&el.type==='number')return;
   if(!editing){cutCommit();editing=true}
   x[k]=['text','anim','color'].includes(k)?el.value:+el.value;
   x.at=clamp(x.at,0,Math.max(0,d-.04));x.length=clamp(x.length,.04,d-x.at);
   clearFinished();rows();draw();
  };
  el.onchange=el.onblur=()=>{editing=false;syncPanel()};
 }
 function seek(t){if(!previewClock()||busy)return;$('seek').value=clamp(t,0,previewDuration());$('seek').oninput()}
 const actions=document.querySelector('.timelineActions');
 for(const [n,title] of [[-1,'Previous frame'],[1,'Next frame']]){
  const b=document.createElement('button');b.title=title;b.className='step34';b.textContent=n<0?'−1f':'+1f';
  b.onclick=()=>stepTimelineFrame(n);
  $('splitAt').before(b);
 }
 const open=document.createElement('button');open.textContent='＋ Layer';open.className='wide34';open.onclick=()=>$('layers34').click();actions.insertBefore(open,$('shortcuts'));
 function paint(c){
  if(!clips.length)return;
  const t=currentEditTime();
  for(const x of clips){
   if(x.hide||t<x.at||t>=x.at+x.length)continue;
   const age=t-x.at,p=age/x.length,k=Math.min(1,age/Math.min(.42,x.length*.5)),ease=1-(1-k)**3;
   c.save();
   try{
    c.globalAlpha=x.alpha/100;
    if(x.kind==='Text'||x.kind==='Image'){
     if(x.anim==='Fade')c.globalAlpha*=Math.min(k,(x.length-age)/Math.min(.42,x.length*.5));
     if(x.anim==='Rise'||x.anim==='Slide')c.globalAlpha*=ease;
     c.translate(W*x.x/100-(x.anim==='Slide'?W*.22*(1-ease):0),H*x.y/100+(x.anim==='Rise'?H*.12*(1-ease):0));
     if(x.anim==='Pop'){const z=.35+.65*ease+.14*Math.sin(Math.PI*k);c.scale(z,z)}
     const size=W*x.size/100;
     if(x.file){const img=images.get(x.file);if(img){const h=size*img.height/img.width;c.drawImage(img,-size/2,-h/2,size,h)}}
     else{
      c.font='800 '+size+'px "Segoe UI",sans-serif';c.textAlign='center';c.textBaseline='middle';
      c.fillStyle=x.color;c.shadowColor='#000b';c.shadowBlur=8;c.shadowOffsetY=3;
      const chars=Array.from(x.text),lines=(x.anim==='Typewriter'?chars.slice(0,Math.ceil(chars.length*k)).join(''):x.text).split('\n');
      lines.forEach((line,i)=>c.fillText(line,0,(i-(lines.length-1)/2)*size*1.13,W*.95));
     }
    }else if(/fade|flash/i.test(x.kind)){
     c.fillStyle=/White|Flash/.test(x.kind)?'#fff':'#000';
     c.globalAlpha*=x.kind==='Fade out'?p:x.kind==='Flash'?Math.sin(p*Math.PI):1-p;
     c.fillRect(0,0,W,H);
    }else{
     const filters={'Warm film':'sepia(.38) contrast(1.09) saturate(1.24)','Cool daylight':'hue-rotate(17deg) saturate(.85) brightness(1.1)','Soft focus':'blur('+6*c.canvas.width/W+'px)','Monochrome':'grayscale(1)','High contrast':'contrast(1.45) saturate(1.2)'};
     if(filters[x.kind])c.filter=filters[x.kind];
     const scale=x.kind==='Zoom in'?1+.45*(1-p)**2:1;
     if(x.kind==='Slide in'){
      const offset=W*(1-p)**3;
      c.drawImage(c.canvas,offset,0,W,H);c.fillStyle='#000';c.fillRect(0,0,offset,H);
     }else c.drawImage(c.canvas,W*(1-scale)/2,H*(1-scale)/2,W*scale,H*scale);
    }
   }finally{c.restore()}
  }
 }
 const save=()=>clips.map(c=>({...c}));
 function restore(data){
  clips=(data||[]).map(c=>({...c}));
  if(selected)$('selectionName').textContent='No selection';
  selected=null;
  if(!data)for(const [file,img] of images){img.close();images.delete(file)}
  syncPanel();rows();
 }
 const saveBase=saveTimelineMedia,loadBase=restoreTimelineMedia;
 saveTimelineMedia=()=>({...saveBase(),layers34:save()});
 restoreTimelineMedia=async v=>{
  await loadBase(v);restore(v?.layers34);
  for(const x of clips)if(x.file&&!images.has(x.file))images.set(x.file,await createImageBitmap(x.file));
  draw();
 };
 const update=updateTimeline;
 updateTimeline=()=>{
  update();
  if(selected&&active()){
   $('deleteSegment').disabled=$('previewDelete').disabled=busy;
   $('selectionName').textContent=active().kind;
  }
  if(lastDuration!==previewDuration())rows();
 };
 // Group edits from the box selection. The caller owns the undo step.
 function removeMany(ids){clips=clips.filter(x=>!ids.has(x.id));if(ids.has(selected))selected=null;changed();}
 function moveMany(ids,delta){
  const d=previewDuration();
  for(const x of clips)if(ids.has(x.id))x.at=clamp(x.at+delta,0,Math.max(0,d-x.length));
  changed();
 }
 window.composition={save,restore,paint,image,releaseOverlay,removeMany,moveMany,selectedId:()=>selected};
})();
