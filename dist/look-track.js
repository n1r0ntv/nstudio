"use strict";
// Shows filters, effects, adjustments, framing, transitions and on-screen layers on the timeline.
// Everything here is read from the live edit (videoFx, segmentEdits and the layer controls),
// so undo, splits, resets and opened projects need no extra saved state.
(()=>{
 const grid=$('timelineTracks'),scroller=$('trackScroll34')||grid.parentElement;
 const lane=name=>grid.querySelector('.track[data-track="'+name+'"]');
 const nameOf=(id,v)=>[...$(id).options].find(o=>o.value===v)?.text||v;
 const icon={filter:'M10 12a5 5 0 1 1 4 0M12 18a5 5 0 1 1-5-8M12 18a5 5 0 1 0 5-8',effect:'M12 3l2.6 6.4L21 12l-6.4 2.6L12 21l-2.6-6.4L3 12l6.4-2.6z',adjust:'M3 6h6m4 0h8M3 12h11m4 0h3M3 18h3m4 0h11M9 4v4m6 2v4m-8 2v4',frame:'M6 2v16h16M2 6h16v16',transition:'M3 5v14l8-7zM21 5v14l-8-7z',
  cap:'M4 8V4H20V8M12 4V20M8 20H16',bar:'M3 8h18v8H3z',line:'M3 12h18',wm:'M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z'};
 const svg=k=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icon[k]+'"/></svg>';
 const signed=v=>(v>0?'+':'')+v;
 const kinds={
  filter:{title:'Filter',tab:'Filters',keys:['preset'],text:v=>v.preset!=='none'&&nameOf('fxPreset',v.preset)},
  effect:{title:'Effect',tab:'Effects',keys:['effect'],text:v=>!['none','blur'].includes(v.effect)&&nameOf('fxEffect',v.effect)},
  adjust:{title:'Adjust',tab:'Adjustment',keys:['brightness','contrast','saturation','exposure','temperature','hue','sharpen'],text:v=>[
   ...[['brightness','Brightness'],['contrast','Contrast'],['saturation','Saturation']].map(([k,n])=>+v[k]!==100&&n+' '+signed(v[k]-100)),
   ...[['exposure','Exposure'],['temperature','Temperature'],['hue','Hue'],['sharpen','Sharpen']].map(([k,n])=>+v[k]&&n+' '+signed(+v[k]))].filter(Boolean).join(', ')},
  frame:{title:'Framing',keys:['rotation','left','right','top','bottom','clipBlur'],text:v=>[
   (v.clipBlur||v.effect==='blur')&&'Background blur '+(v.clipBlur||v.strength)+'%',
   (v.left||v.right||v.top||v.bottom)&&'Crop',v.rotation&&'Rotate '+v.rotation+'°'].filter(Boolean).join(', ')},
 };
 const layers={
  cap:{title:'Headline',tab:'headline',text:()=>$('text').value.trim().replace(/\s+/g,' '),length:d=>Math.min(d,+$('intro').value||d)},
  bar:{title:'Banner',tab:'brand',text:()=>logo&&$('mark').checked&&($('creator').value.trim()||'Banner')},
  line:{title:'Neon line',tab:'glow',text:()=>$('neon').checked&&'Neon line'},
  wm:{title:'Watermark',tab:'watermark',text:()=>watermark.state.enabled&&'Watermark'},
 };
 let lastKey='',lastMedia=null,shown={rows:[],cuts:[]},known=new Set(),picked=null,checked=0;
 const fxAt=(n,p)=>({...defaultFx(),...((n?null:editForSpan(p)?.fx)||videoFx[n])});

 function model(){
  const d=previewDuration(),out={d,rows:[],cuts:[]};
  if(!media[0]||!validTrim()||!(d>0))return out;
  const spans=sourceSegments();let t=0;
  const clips=spans.map(p=>{const c={p,at:t,length:p[1]-p[0],fx:fxAt(0,p)};t+=c.length;return c;});
  for(const n of media[1]&&split?[0,1]:[0]){
   const items=n?[{at:0,length:d,fx:fxAt(1)}]:clips;
   for(const kind in kinds){
    const chips=items.map((c,i)=>({i,at:c.at,length:c.length,text:kinds[kind].text(c.fx)})).filter(c=>c.text);
    if(chips.length)out.rows.push({id:n+kind,n,kind,chips});
   }
   // Same rules as the renderer: every transition enters a clip after a cut; dips also close the clip before it.
   const looks=clips.map(c=>n?items[0].fx:c.fx),before=out.cuts.length;
   for(let i=1;i<clips.length;i++){
    const enters=looks[i].transition!=='none',leaves=['dip','smooth'].includes(looks[i-1].transition);
    if(!enters&&!leaves)continue;
    out.cuts.push({n,i:enters?i:i-1,at:clips[i].at,text:nameOf('fxTransition',looks[enters?i:i-1].transition),
     left:leaves?Math.min(+looks[i-1].duration,clips[i-1].length/2):0,right:enters?Math.min(+looks[i].duration,clips[i].length/2):0});
   }
   const idle=looks.findIndex(v=>v.transition!=='none');
   if(idle>=0&&out.cuts.length===before){
    const c=n?items[0]:clips[idle];
    out.rows.push({id:n+'transition',n,kind:'transition',chips:[{i:idle,at:c.at,length:c.length,waiting:true,
     text:nameOf('fxTransition',looks[idle].transition)+' · '+(clips.length<2?'split the clip (Ctrl+B) to play it':'needs a cut before this clip')}]});
   }
  }
  for(const k in layers){
   const text=layers[k].text();
   if(text)out.rows.push({id:k,kind:k,layer:true,chips:[{i:0,at:0,length:layers[k].length?.(d)??d,text}]});
  }
  return out;
 }

 function select(n,i){
  if(n)return focusTimeline('secondary');
  const p=sourceSegments()[i];
  focusTimeline('main',pieces().findIndex(q=>q[0]===p[0]&&q[1]===p[1]));
 }
 function open(row,chip){
  if(busy)return;
  if(row.layer){clearSelection(false);selectLayer(row.kind);tab(layers[row.kind].tab);draw();}
  else{
   select(row.n,chip.i);
   if(row.kind==='frame'){openClipInspector(row.n);if(!row.n)select(0,chip.i);}
   else openLooks(kinds[row.kind]?.tab||'Transitions');
  }
  picked={row,chip};mark();
 }
 function remove(row,chip){
  if(busy)return;
  picked=null;
  if(row.layer){clearSelection(false);selectLayer(row.kind);draw();window.nstudioQuickAction('delete');return;}
  cutCommit();strip(row,chip);
  syncFxUI();clearFinished();draw();
  showStatus((kinds[row.kind]?.title||'Transition')+' removed. Ctrl+Z brings it back.');
 }
 function strip(row,chip){
  const keys=kinds[row.kind]?.keys||['transition'],base=defaultFx();
  const clear=fx=>{for(const k of keys)fx[k]=base[k];if(row.kind==='frame'&&fx.effect==='blur')fx.effect='none';};
  if(row.n)clear(videoFx[1]);
  else{
   const spans=sourceSegments();
   // A dip closes the clip before the cut too, so removing the cut marker clears both sides.
   for(const i of chip.also==null?[chip.i]:[chip.i,chip.also])clear(ensureSegment(spans[i]).fx);
   if(spans.length===1)clear(videoFx[0]);
  }
 }
 // Used by the box selection: clears several looks inside one undo step.
 function clearMany(ids){
  const wanted=[];
  for(const row of shown.rows)for(const chip of row.chips)if(ids.has(idOf(row,chip)))wanted.push([row,chip]);
  for(const c of shown.cuts)if(ids.has(c.n+'cut|'+c.i))wanted.push([{n:c.n,kind:'transition'},{i:c.i,also:c.left&&c.right?c.i-1:null}]);
  const layerRows=wanted.filter(([row])=>row.layer);
  for(const [row,chip] of wanted)if(!row.layer)strip(row,chip);
  for(const [row] of layerRows){clearSelection(false);selectLayer(row.kind);draw();quick('delete');}
  syncFxUI();
 }
 window.lookTrack37={clearMany,forget:()=>{picked=null;mark();},picked:()=>picked&&idOf(picked.row,picked.chip)};
 const idOf=(row,chip)=>row.id+'|'+chip.i;
 function mark(){
  const id=picked&&idOf(picked.row,picked.chip);
  for(const b of grid.querySelectorAll('[data-fx37]'))b.classList.toggle('picked37',b.dataset.fx37===id);
 }
 function wire(b,row,chip,seekTo){
  b.dataset.fx37=idOf(row,chip);b.tabIndex=0;b.setAttribute('role','button');
  b.onpointerdown=e=>e.stopPropagation();
  b.ondblclick=e=>e.stopPropagation();
  b.onclick=e=>{
   e.stopPropagation();if(busy)return;
   if(e.target.closest('.fxOff37'))return remove(row,chip);
   if(seekTo!=null){$('seek').value=seekTo;$('seek').oninput();}else seekTimelineClick(e);
   open(row,chip);
  };
  b.onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&e.target===b){e.preventDefault();e.stopPropagation();open(row,chip);}};
 }
 function build(m){
  grid.querySelectorAll('.lookRow37,.cuts37').forEach(x=>x.remove());
  const pct=v=>100*v/m.d+'%',anchor=[lane('main'),lane('secondary').nextSibling],end=grid.querySelector('.overlayRow');
  for(const row of m.rows){
   const el=document.createElement('div'),title=layers[row.kind]?.title||kinds[row.kind]?.title||'Transition';
   el.className='track lookRow37';el.dataset.kind=row.kind;
   el.innerHTML='<span></span><div class="trackBody"></div>';
   el.firstChild.textContent=title;
   if(row.n){el.classList.add('second37');el.firstChild.title=title+' on the secondary video';}
   for(const chip of row.chips){
    const b=document.createElement('div');b.className='fxClip37'+(chip.waiting?' waiting37':'');
    b.style.left=pct(chip.at);b.style.width=pct(chip.length);
    b.innerHTML=svg(row.kind)+'<b></b><button type="button" class="fxOff37" tabindex="-1">×</button>';
    b.children[1].textContent=chip.text;
    b.title=title+': '+chip.text+' • Click to edit, press Delete to remove';
    b.setAttribute('aria-label',title+': '+chip.text);
    b.lastChild.title='Remove '+title.toLowerCase();b.lastChild.setAttribute('aria-label',b.lastChild.title);
    wire(b,row,chip);el.lastChild.append(b);
   }
   if(row.layer)grid.insertBefore(el,end);else grid.insertBefore(el,anchor[row.n]);
  }
  for(const n of [0,1]){
   const cuts=m.cuts.filter(c=>c.n===n);if(!cuts.length)continue;
   const box=document.createElement('div');box.className='cuts37';
   for(const c of cuts){
    const row={id:n+'cut',n,kind:'transition'},chip={i:c.i,also:c.left&&c.right?c.i-1:null};
    const span=document.createElement('i');span.style.left=pct(c.at-c.left);span.style.width=pct(c.left+c.right);
    const b=document.createElement('div');b.className='cut37';b.style.left=pct(c.at);b.innerHTML=svg('transition');
    b.title='Transition: '+c.text+' • Click to edit, press Delete to remove';b.setAttribute('aria-label','Transition: '+c.text);
    wire(b,row,chip,c.at);box.append(span,b);
   }
   lane(n?'secondary':'main').lastElementChild.append(box);
  }
  // A look the user just added must be visible even when the timeline is scrolled.
  const ids=new Set(m.rows.map(r=>r.id)),fresh=m.rows.find(r=>!known.has(r.id));
  if(fresh&&lastMedia===media[0]&&known.ready){
   const el=grid.querySelector('[data-fx37^="'+fresh.id+'|"]').closest('.track');
   const r=el.getBoundingClientRect(),s=scroller.getBoundingClientRect();
   if(r.bottom>s.bottom)scroller.scrollTop+=r.bottom-s.bottom+4;
   else if(r.top<s.top+24)scroller.scrollTop-=s.top+24-r.top;
  }
  known=ids;known.ready=!!media[0];lastMedia=media[0];
  if(picked&&!grid.querySelector('[data-fx37="'+idOf(picked.row,picked.chip)+'"]'))picked=null;
  mark();
 }
 const base=updateTimeline;
 updateTimeline=function(){
  base();
  // While playing nothing here moves, so four checks a second are plenty.
  const now=performance.now();
  if(media[0]?.paused===false&&now-checked<250)return;
  checked=now;
  const m=model(),key=JSON.stringify(m);
  if(key!==lastKey||lastMedia!==media[0]){lastKey=key;shown=m;build(m);}
  if(picked)$('deleteSegment').disabled=$('previewDelete').disabled=!!busy;
 };
 // Delete removes the chosen look, never the clip underneath it.
 document.addEventListener('pointerdown',e=>{
  if(picked&&!e.target.closest?.('[data-fx37],#deleteSegment,#previewDelete')){picked=null;mark();}
 },true);
 const take=()=>{if(!picked)return false;const {row,chip}=picked;remove(row,chip);return true;};
 for(const id of ['deleteSegment','previewDelete']){
  const prior=$(id).onclick;$(id).onclick=function(e){if(!busy&&take())return;return prior?.call(this,e);};
 }
 const quick=window.nstudioQuickAction;
 window.nstudioQuickAction=function(id){
  if((id==='delete'||id==='deleteAlt')&&!busy&&take())return true;
  return quick.call(this,id);
 };
 draw();
})();
