"use strict";
(()=>{
 const panel=$('visualEffects'), left=$('leftPanel'), shelf=document.createElement('section');
 shelf.id='lookBrowser';
 shelf.innerHTML='<div class="lookBar"><strong></strong><button id="clearLook">Reset</button></div><div id="lookGroups"></div><div id="lookGrid"></div>';
 left.append(shelf);
 const groups={
  Filters:{All:[],Film:['cinema','noir','retro','sepia','faded','chrome'],Color:['warm','cool','amber','glacier','mint','blush','sunset','dusk'],Portrait:['soft','blush','warm','silver'],Gaming:['4k','punchy','vivid','chrome']},
  Effects:{All:[],Motion:['pulse','punch','shake','drift','pull','sway'],Light:['vignette','flicker','bloom','blur']},
  Transitions:{All:[],Light:['dip','flash','smooth','fade'],Motion:['zoom','focus','wipe','iris']},
  Adjustment:{All:[]}
 };
 const field={Filters:'fxPreset',Effects:'fxEffect',Transitions:'fxTransition'};
 const adjustments=['fxBrightness','fxContrast','fxSaturation','rangeexposure','rangetemperature','rangehue','rangesharpen'];
 const page=panel.querySelector('.panelIntro');
 const bar=shelf.querySelector('strong'), grid=$('lookGrid'), chips=$('lookGroups');
 const originalDesk=window.deskPage;
 let section='Filters',group='All';
 const tabs=Object.keys(groups).map(k=>$('toptab_'+k.toLowerCase()));
 const title={mono:'B&W','4k':'Crisp',punch:'Punch in',pulse:'Zoom pulse',blur:'Backdrop',flash:'White flash'};
 function mark(){
  const active=!panel.hidden;
  const captions=!$('words').hidden;
  $('toptab_captions').classList.toggle('active',captions);
  if(captions&&$('topTabs').parentElement===left)$('toptab_text').classList.remove('active');
  left.classList.toggle('looksOpen',active);
  for(const b of tabs){
   const on=active?b.id==='toptab_'+section.toLowerCase():currentTopTab==='effects'&&b.id==='toptab_effects';
   b.classList.toggle('active',on);
   b.setAttribute('aria-selected',String(on));
  }
 }
 window.deskPage=id=>{
  originalDesk(id);mark();
  if(id==='visualEffects')render();
 };
 window.openLooks=name=>{
  if(busy)return;
  section=name;group='All';
  document.querySelector('main').classList.remove('foldL');
  if(selectedSecondary)$('fxTarget').value='1';
  else if(selectedSpan())$('fxTarget').value='0';
  tab('visualEffects');
 };
 $('toptab_effects').onclick=()=>openLooks('Effects');
 // Keep the existing panel usable when the desktop shelf is collapsed.
 function select(id,value){
  const control=$(id);
  if(busy||value===control.value&&!window.boxSelect37?.mixed(controlsFx[id]))return;
  control.value=value;
  control.dispatchEvent(new Event('input',{bubbles:true}));
  control.dispatchEvent(new Event('change',{bubbles:true}));
 }
 function render(){
  mark();
  bar.textContent=section;
  chips.replaceChildren();grid.replaceChildren();
  const id=field[section];
  for(const name of Object.keys(groups[section])){
   if(section==='Adjustment')break;
   const chip=document.createElement('button');chip.textContent=name;
   chip.classList.toggle('chosen',group===name);
   chip.onclick=()=>{group=name;render()};
   chips.append(chip);
  }
  const order={Filters:['fxPreset','rangeintensity'],Effects:['fxEffect','rangestrength'],Transitions:['fxTransition','fxTransitionTime','rangestrength'],Adjustment:adjustments}[section];
  for(const control of [...order].reverse())page.after($(control).closest('label'));
  page.after($('fxTarget').closest('label'));
  const choices=id?[...$(id).options]:[];
  for(const {value,text} of choices){
   if(group!=='All'&&value!=='none'&&!groups[section][group].includes(value))continue;
   const b=document.createElement('button');
   b.className='lookTile';b.dataset.look=value;b.title=text;
   const canvas=document.createElement('canvas');canvas.width=180;canvas.height=112;
   b.append(canvas,document.createTextNode(title[value]||text));
   b.onclick=()=>select(id,value);
   grid.append(b);
  }
  if(!id){
   for(const name of adjustments){
    const c=$(name),b=document.createElement('button');
    b.className='adjustRow';b.dataset.slider=name;
    b.textContent=c.closest('label').firstChild.textContent.trim();
    b.append(document.createElement('output'));
    b.onclick=()=>{c.scrollIntoView({block:'center'});c.focus()};
    grid.append(b);
   }
  }
  grid.scrollTop=0;
  syncFxUI();
  paint();
 }
 function paint(){
  const m=media[fxIndex()],w=m?.videoWidth||m?.naturalWidth,h=m?.videoHeight||m?.naturalHeight;
  for(const b of grid.querySelectorAll('.lookTile')){
   const c=b.firstChild.getContext('2d'),v=b.dataset.look;
   c.save();
   if(section==='Filters')c.filter=filterFor(0,{...defaultFx(),preset:v});
   if(w&&h){
    const s=Math.max(180/w,112/h);
    c.drawImage(m,(180-w*s)/2,(112-h*s)/2,w*s,h*s);
   }else{
    const g=c.createLinearGradient(0,0,80,112);
    g.addColorStop(0,'#405c8d');g.addColorStop(.6,'#efa98a');g.addColorStop(1,'#eec78a');
    c.fillStyle=g;c.fillRect(0,0,180,112);c.fillStyle='#ffeab2';c.beginPath();c.arc(119,46,19,0,7);c.fill();
    for(const [color,y,x] of [['#885461',50,40],['#32425b',63,135],['#1e283b',82,50]]){
     c.fillStyle=color;c.beginPath();c.moveTo(0,100);c.lineTo(x,y);c.lineTo(180,92);c.lineTo(180,112);c.lineTo(0,112);c.fill();
    }
   }
   c.restore();
   if(section!=='Filters'&&v!=='none'){
    c.fillStyle='#1013189e';c.fillRect(0,0,180,112);
    c.fillStyle='white';c.font='40px Segoe UI Symbol';c.textAlign='center';
    c.fillText(({zoom:'↗',focus:'◎',wipe:'⇥',iris:'◉',dip:'◐',flash:'✦',smooth:'∿',fade:'◒',punch:'⇱',drift:'↗',pull:'↙',shake:'↯',sway:'∿',bloom:'☼',flicker:'✧',vignette:'◯',blur:'◌',pulse:'◎'})[v]||'◇',90,70);
   }
  }
 }
 window.syncLookBrowser=()=>{
  if(panel.hidden)return;
  const n=fxIndex(),scope=n?'Gameplay':selectedSpan()?'Main clip '+clipNumber(selectedPiece):'All main clips';
  page.textContent=scope+'  ·  '+(section==='Transitions'?'Transitions play at main cuts. Split with Ctrl+B to create a cut.':section);
  for(const b of grid.querySelectorAll('.lookTile'))b.setAttribute('aria-pressed',String(b.dataset.look===$(field[section]).value));
  for(const b of grid.querySelectorAll('.adjustRow'))b.lastChild.value=$(b.dataset.slider).value;
 };
 $('clearLook').onclick=()=>{
  if(busy)return;
  if(field[section])return select(field[section],'none');
  cutCommit();
  for(const key of ['brightness','contrast','saturation','exposure','hue','temperature','sharpen'])setLookValue(key,defaultFx()[key]);
  syncFxUI();clearFinished();draw();
 };
 $('fxTarget').addEventListener('change',paint);
 let gesture=null;
 panel.addEventListener('input',e=>{
  const c=e.target;
  if(busy||c.id==='fxTarget'||(!controlsFx[c.id]&&!c.id.startsWith('range')))return;
  if(gesture!==c)cutCommit();
  gesture=c;
 },true);
 for(const ev of ['change','focusout','pointerup'])panel.addEventListener(ev,()=>{gesture=null});
 panel.addEventListener('input',()=>window.syncLookBrowser());
 // Refresh thumbnails after a seek, without drawing the shelf on every video frame.
 document.addEventListener('seeked',e=>{if(!panel.hidden&&e.target===media[fxIndex()]&&e.target.paused)paint()},true);
})();
