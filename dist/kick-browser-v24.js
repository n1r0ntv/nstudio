/* Kick-style browsing, using NStudio's existing chronological feed and importer. */
function kickElement(tag, cls, text) {
 const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;
}
function kickAge(timestamp, now=Date.now()) {
 if(!Number.isFinite(timestamp)||timestamp<=0||timestamp>=8.64e12)return 'Date unavailable';
 const seconds=Math.max(0,Math.floor((now-timestamp*1000)/1000));
 if(seconds<60)return 'Just now';
 const units=[[86400,'day'],[3600,'hour'],[60,'minute']];
 for(const [size,label] of units){if(seconds>=size){const n=Math.floor(seconds/size);return n+' '+label+(n===1?'':'s')+' ago';}}
}
function kickLinkElement(url,text){const a=kickElement('a','',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;}
function kickAction(text,fn,cls=''){const b=kickElement('button',cls,text);b.type='button';b.onclick=fn;return b;}
async function kickCopyLink(url){
 try{await navigator.clipboard.writeText(url);$('kickImportStatus').textContent='Clip link copied.';}
 catch{const field=$('kickLink');field.value=url;field.focus();field.select();$('kickImportStatus').textContent='Link selected. Copy it using your device.';}
}
function buildKickBrowserCard(clip){
 const url=kickUrl(clip.url);if(!url)return null;
 const slug=new URL(url).pathname.split('/')[1],title=String(clip.title||'Untitled clip'),name=String(clip.channel_name||slug);
 const card=kickElement('div','streamClip');card.dataset.clipUrl=url;card.dataset.search=title+' '+name+' '+(clip.category||'');
 const thumb=kickAction('',()=>watchKickInStudio(url,title),'streamThumb');thumb.setAttribute('aria-label','Play '+title);
 const fallback=kickElement('span','streamThumbFallback','Preview unavailable · Play clip');thumb.append(fallback);
 const src=kickThumb(clip.thumbnail);if(src){const img=kickElement('img');img.alt='';img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';img.onload=()=>fallback.hidden=true;img.onerror=()=>{img.remove();fallback.hidden=false;};img.src=src;thumb.append(img);}
 if(Number.isFinite(clip.view_count)&&clip.view_count>=0){const views=kickElement('span','streamViews','◉ '+Math.floor(clip.view_count).toLocaleString());views.setAttribute('aria-label',Math.floor(clip.view_count)+' views');thumb.append(views);}
 const duration=kickDuration(clip.duration);if(duration)thumb.append(kickElement('span','streamDuration',duration));
 const play=kickElement('span','streamPlay','▶');play.setAttribute('aria-hidden','true');thumb.append(play);
 const body=kickElement('div','streamCardBody');const avatar=kickElement('span','streamAvatar',name.slice(0,1).toUpperCase());const picture=kickThumb(clip.avatar);if(picture){const i=kickElement('img');i.alt='';i.loading='lazy';i.referrerPolicy='no-referrer';i.onerror=()=>i.remove();i.src=picture;avatar.append(i);}
 const details=kickElement('div','streamCardText');const channel=kickLinkElement(siteOf(url).home+slug,name);channel.className='streamChannel';const heading=kickElement('b','streamTitle',title);heading.title=title;const meta=kickElement('div','streamMeta');if(clip.category)meta.append(kickElement('span','streamCategory',String(clip.category)));const age=kickElement('time','streamAge',kickAge(clip.timestamp));if(Number.isFinite(clip.timestamp)&&clip.timestamp>0&&clip.timestamp<8.64e12){age.dateTime=new Date(clip.timestamp*1000).toISOString();age.title=new Date(clip.timestamp*1000).toLocaleString();age.dataset.timestamp=String(clip.timestamp);}meta.append(age);details.append(channel,heading,meta);
 const menu=kickElement('details','streamMenu');const trigger=kickElement('summary','','⋮');trigger.setAttribute('aria-label','Clip actions');const actions=kickElement('div','streamMenuActions');actions.append(kickAction('Copy clip link',()=>{menu.open=false;kickCopyLink(url);}),kickLinkElement(url,'Open on '+siteOf(url).name));if(navigator.share)actions.append(kickAction('Share clip',async()=>{menu.open=false;try{await navigator.share({title,url});}catch(e){if(e.name!=='AbortError')kickCopyLink(url);}}));menu.append(trigger,actions);body.append(avatar,details,menu);
 const row=kickElement('div','row streamActions');row.append(kickAction('Edit',()=>chooseKick(url,title),'primary'),kickAction('Download',()=>importKick(url,true,0,title)),kickAction('Watch',()=>watchKickInStudio(url,title)));card.append(thumb,body,row);return card;
}
async function watchKickInStudio(url,title){
 if(kickBusy||busy||document.querySelector('dialog[open]'))return showStatus('Finish the current task first.');
 if(media[0]&&!media[0].paused)await $('play').onclick();
 if(kickBusy||busy)return showStatus("Finish the current task first.");
 kickBusy=true;let task,transfer,file,controller;const status=$('kickImportStatus');status.textContent='Preparing clip preview…';
 try{
  if(typeof webEdition!=='undefined'&&webEdition){transfer=clipTransfer(title);file=await recentKickFile(url);transfer.end();transfer=null;}
  else{controller=new AbortController();task=taskProgress.begin(title,'Preparing clip preview…',{cancel:()=>controller.abort(),cancelLabel:'Cancel preview'});file=await recentKickFile(url,task,controller.signal);controller.signal.throwIfAborted();task.end();task=null;}
  status.textContent='Clip preview ready.';
  const dlg=kickElement('dialog','kickWatchDialog');const header=kickElement('div','kickWatchHeader');header.append(kickElement('b','',title),kickAction('Close',()=>dlg.close()));const v=kickElement('video');v.controls=true;v.playsInline=true;v.preload='metadata';const src=URL.createObjectURL(file);v.src=src;const note=kickElement('small','','Tap play to watch. Your current edit is unchanged.');v.onerror=()=>note.textContent='Cannot play this clip here. Open it on its site or download the file.';
  const row=kickElement('div','row');row.append(kickAction('Edit clip',()=>{dlg.close();chooseKick(url,title,file);},'primary'),kickAction('Download',()=>{dlg.close();importKick(url,true,0,title,file);}),kickLinkElement(url,'Open on '+siteOf(url).name));
  dlg.append(header,v,note,row);dlg.addEventListener('close',()=>{v.pause();v.removeAttribute('src');v.load();URL.revokeObjectURL(src);dlg.remove();},{once:true});document.body.append(dlg);dlg.showModal();
 }catch(e){const msg=controller?.signal.aborted?'Preview cancelled.':e.message;status.textContent=msg;transfer?.end();showStatus(msg);}
 finally{task?.end();kickBusy=false;}
}
(() => {
 const main=document.querySelector('main'),section=$('streamers'),cards=$('kickCards'),search=$('kickClipSearch');let wide=true;
 const header=kickElement('div','kickBrowserHeader');header.append(kickElement('strong','','Clips'),kickAction('Back to editor',()=>tab('frame')));const toggle=kickAction('Compact view',()=>{wide=!wide;sync();});toggle.id='kickBrowserToggle';header.append(toggle);section.prepend(header);
 function sync(){const active=!section.hidden;main.classList.toggle('kickBrowsing',active&&wide);toggle.textContent=wide?'Compact view':'Expand clips';toggle.setAttribute('aria-pressed',String(wide));if(active&&wide)main.classList.remove('inspectorClosed');}
 new MutationObserver(sync).observe(section,{attributes:true,attributeFilter:['hidden']});sync();
 const filter=()=>{const query=search.value.trim().toLowerCase();let count=0;for(const c of cards.children){const visible=!query||c.dataset.search?.toLowerCase().includes(query);c.hidden=!visible;if(visible)count++;}$('kickSearchCount').textContent=query?`${count} of ${cards.children.length} loaded clips · load more to search further`:'';};
 search.addEventListener('input',filter);$('kickSlug').addEventListener('input',()=>{search.value='';filter();});new MutationObserver(filter).observe(cards,{childList:true});filter();
 setInterval(()=>{if(section.hidden)return;for(const t of cards.querySelectorAll('time[data-timestamp]'))t.textContent=kickAge(Number(t.dataset.timestamp));},30000);
 document.addEventListener('click',e=>{for(const m of cards.querySelectorAll('.streamMenu[open]'))if(!m.contains(e.target))m.open=false;});
})();
