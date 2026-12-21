/* v21: one responsive editing workspace, keeping all original controls and render state. */
(() => {
 const phone=matchMedia('(max-width:760px)'), main=document.querySelector('main'), article=main.querySelector('article'), tabs=$('tabs'), tools=$('tools');
 const button=(id,label,fn)=>{const b=document.createElement('button');b.type='button';b.id=id;b.textContent=label;b.addEventListener('click',fn);return b};
 const active=()=>tabs.querySelector('.active')?.id.slice(4)||'frame';
 const browse=new Set(['streamers','library','projects','published','bufferSettings','quality','publish','aiClips']);
 const dock=document.createElement('div');dock.id='phoneDock';tabs.before(dock);
 const picker=document.createElement('select');picker.id='phonePicker';picker.setAttribute('aria-label','All editing tools');picker.add(new Option('All tools',''));for(const [id,[name]] of Object.entries(pages))picker.add(new Option(name,id));
 const showEditor=()=>{main.classList.remove('toolsOpen','volumeOpen','fullToolPage');sync();article.scrollTop=0;};
 const openTools=()=>{main.classList.add('toolsOpen');main.classList.toggle('fullToolPage',browse.has(active())||active()==='publish');main.classList.remove('volumeOpen','timelineFocus');sync();};
 const panel=button('phonePanel','Tools',()=>main.classList.contains('toolsOpen')?showEditor():openTools());
 const tracks=button('phoneTracks','Timeline',()=>{const focus=!main.classList.contains('timelineFocus');showEditor();main.classList.toggle('timelineFocus',focus);sync();});
 const volume=button('phoneVolume','Volume',()=>{if(main.classList.contains('toolsOpen'))showEditor();main.classList.toggle('volumeOpen');sync();});
 picker.addEventListener('change',()=>{if(picker.value){tab(picker.value);openTools();}picker.value='';});
 dock.append(picker,tracks,volume,panel);
 const back=button('mobileEditorBack','‹ Back to editing',showEditor);tools.before(back);
 let current=active();
 function sync(){tracks.textContent=main.classList.contains('timelineFocus')?'Big preview':'Timeline';tracks.setAttribute('aria-pressed',String(main.classList.contains('timelineFocus')));const open=main.classList.contains('toolsOpen');panel.textContent=open?'Back to edit':'Tools';panel.setAttribute('aria-expanded',String(open));volume.setAttribute('aria-expanded',String(main.classList.contains('volumeOpen')));}
 // Tab events and programmatic navigation both retain the original handlers.
 const previousTab=tab;
 tab=function(id){previousTab(id);if(phone.matches){if(id!==current||browse.has(id)||id==='publish')openTools();}else sync();current=id;};
 tabs.addEventListener('click',e=>{if(!e.target.closest('button'))return;if(phone.matches)openTools();else sync();});
 $('publishBack')?.addEventListener('click',()=>{if(phone.matches)showEditor();});
 $('editSelected').addEventListener('click',()=>{if(phone.matches&&!$('editSelected').disabled)openTools();});
 $('previewRatio').addEventListener('click',()=>{if(phone.matches)openTools();});$('previewBlur').addEventListener('click',()=>{if(phone.matches)openTools();});
 $('mobileMode')?.addEventListener('click',()=>{if(phone.matches){main.classList.remove('timelineFocus');showEditor();}});
 phone.addEventListener('change',()=>{main.classList.remove('toolsOpen','volumeOpen','tracksOpen','timelineFocus','fullToolPage');sync();});
 // Visible viewport follows Safari's bars and keyboard, not pinch zoom of the editor.
 const view=window.visualViewport;
 function resize(){document.body.classList.toggle('keyboardOpen',phone.matches&&!!view&&innerHeight-view.height>110&&view.scale===1);if(phone.matches&&view&&Math.abs(view.scale-1)<.02)document.body.style.setProperty('--phone-height',Math.round(view.height)+'px');else document.body.style.removeProperty('--phone-height');}
 view?.addEventListener('resize',resize);window.addEventListener('resize',resize);resize();sync();
 const size=document.createElement('input');size.id='timelinePanelHeight';size.type='range';size.min='150';size.max='360';size.step='5';size.value='215';size.setAttribute('aria-label','Timeline panel height');size.title='Timeline panel height';const sizeLabel=document.createElement('label');sizeLabel.id='timelineHeightLabel';sizeLabel.append('Track area ',size);article.querySelector('.timelineHead').append(sizeLabel);size.addEventListener('input',()=>main.style.setProperty('--timeline-panel-height',size.value+'px'));
 // Timeline ruler uses the edited clock, and shares existing scrub hit testing.
 const grid=$('timelineTracks'), ruler=document.createElement('div');ruler.id='timelineRuler';ruler.setAttribute('aria-hidden','true');grid.prepend(ruler);
 let signature='';
 function rulerUpdate(){
  const d=previewDuration(),width=grid.querySelector('.trackBody')?.clientWidth||0;
  const target=d/Math.max(2,Math.floor(width/92));
  const step=[.02,.05,.1,.2,.25,.5,1,2,5,10,15,30,60,120,300,600].find(v=>v>=target)||Math.ceil(target);
  const key=d+'|'+step;
  if(signature===key)return;
  signature=key;
  const label=document.createElement('span'),line=document.createElement('div');
  label.className='rulerLabel';label.textContent='Time';line.className='rulerTicks';
  ruler.replaceChildren(label,line);
  for(let i=0;i<=Math.min(3000,Math.floor(d/step+1e-7));i++){
   const tick=document.createElement('span'),seconds=i*step;
   tick.style.left=(d?100*seconds/d:0)+'%';
   tick.textContent=Math.floor(seconds/60)+':'+(seconds%60).toFixed(step<1?2:0).padStart(step<1?5:2,'0');
   line.append(tick);
  }
 }
 const previousTimeline=updateTimeline;updateTimeline=function(){previousTimeline();rulerUpdate();};new ResizeObserver(rulerUpdate).observe(grid);rulerUpdate();
})();
