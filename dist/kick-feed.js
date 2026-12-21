"use strict";
// Public clip metadata can contain several playback alternatives; do not confuse thumbnails with media.
function kickPlaybackSources(clip){
 const result=[];
 for(let value of [clip?.playback_url,clip?.clip_url,clip?.video_url,clip?.playbackUrl,clip?.videoUrl,clip?.media_url]){
  if(value&&typeof value==='object')value=value.url||value.hls||value.mp4;
  try{const u=new URL(value);if(u.protocol==='https:'&&u.hostname==='clips.kick.com'&&!u.username&&!u.password&&!u.port&&!u.hash&&!result.includes(u.href))result.push(u.href)}catch{}
 }
 return result;
}
function kickDetail(body,id,slug){
 const clip=body?.clip??body?.data?.clip??body?.data??body;
 if(!clip||typeof clip!=='object'||clip.id&&clip.id!==id||clip.channel?.slug&&String(clip.channel.slug).toLowerCase()!==slug||clip.privacy&&clip.privacy!=='public')throw Error('Kick did not return this public clip.');
 return kickPlaybackSources(clip);
}
// Modern channel-ID feed first; old slug endpoint only as a compatibility fallback.
// Newest mode never substitutes a popularity-ranked sample for a chronological feed.
function makeKickFeed(get,onMedia=()=>{}){
 const cache=new Map(),windows=['day','week','month','all'];
 function stamp(value){
  if(value==null||value==='')return NaN;
  if(typeof value==='number'||/^\d+(?:\.\d+)?$/.test(String(value))){const n=Number(value);return n>1e12?n/1000:n;}
  return Date.parse(String(value).replace(/(\.\d{3})\d+(?=Z|[+-])/,'$1'))/1000;
 }
 function makeRow(c,slug,channel={}){
  if(!/^clip_[\w-]{1,95}$/.test(c?.id)||c.privacy&&c.privacy!=='public'||c.channel?.slug&&String(c.channel.slug).toLowerCase()!==slug)return null;
  const url='https://kick.com/'+slug+'/clips/'+c.id;
  const sources=kickPlaybackSources(c);
  if(sources.length)onMedia(url,sources[0],sources);
  const category=c.category?.name??c.category?.title??(typeof c.category==='string'?c.category:undefined)??c.categories?.[0]?.name;
  const name=c.channel?.user?.username??c.channel?.username??channel?.user?.username??channel?.username;
  const avatar=c.channel?.user?.profile_pic??c.channel?.profile_picture??channel?.user?.profile_pic??channel?.profile_picture;
  return {url,title:c.title||'Kick clip',duration:(c.duration??c.duration_seconds)==null?NaN:Number(c.duration??c.duration_seconds),thumbnail:c.thumbnail_url,
   view_count:(c.views_count??c.view_count??c.views)==null?NaN:Number(c.views_count??c.view_count??c.views),timestamp:stamp(c.created_at),
   category:typeof category==='string'?category:'',channel_name:typeof name==='string'?name:slug,avatar:typeof avatar==='string'?avatar:''};
 }
 function stream(version,channel,order,time){return {version,channel,order,time,cursor:null,seen:new Set(),done:false};}
 async function feed({slug,sort,period,limit=30,force=false,onFallback}){
  if(!/^[a-z0-9_-]{1,60}$/.test(slug)||!windows.includes(period)||!['date','view'].includes(sort))throw Error('Invalid Kick filter.');
  const key=[slug,sort,period].join('/');
  let state=cache.get(key);
  if(!state||force||Date.now()-state.created>150000){
   state={created:Date.now(),rows:new Map(),stream:null,legacy:false,partial:false,primaryUnavailable:false};
   try{
    const info=await get('channels/'+slug,'v2');
    const id=String(info?.id??info?.data?.id??'');
    if(!/^\d{1,20}$/.test(id))throw Error('Missing Kick channel ID.');
    state.channel=info?.data??info;
    state.stream=stream('v1',id,sort==='view'?'views':'date',period);
   }catch(e){state.primaryUnavailable=true;state.legacy=true;state.stream=stream('v2',slug,sort,period);onFallback?.();}
  }
  async function read(s){
   const q=new URLSearchParams({sort:s.order,time:s.time});
   if(s.cursor)q.set('cursor',s.cursor);
   const page=await get('channels/'+s.channel+'/clips?'+q,s.version);
   const body=Array.isArray(page?.data?.clips)?page.data:page;
   if(!Array.isArray(body?.clips))throw Error('Kick did not return a clip list.');
   for(const c of body.clips){const row=makeRow(c,slug,state.channel);if(row)state.rows.set(row.url,row);}
   const cursor=body.cursor??body.nextCursor??body.next_cursor??page.nextCursor;
   const next=typeof cursor==='string'?cursor:cursor&&JSON.stringify(cursor);
   if(!next)s.done=true;
   else if(s.seen.has(next)){s.done=true;state.partial=true;}
   else{s.seen.add(next);s.cursor=next;}
  }
  let budget=9,attemptedLegacy=state.legacy, error=null;
  while(budget>0&&state.rows.size<limit&&!state.stream.done){
   budget--;
   try{await read(state.stream)}catch(e){
    error=e;
    if(!attemptedLegacy&&!state.rows.size){
     state.primaryUnavailable=true;attemptedLegacy=state.legacy=true;state.stream=stream('v2',slug,sort,period);onFallback?.();continue;
    }
    state.partial=true;break;
   }
   // Empty pages may carry a cursor. Follow it before treating the feed as empty.
   // If the modern endpoint really exhausted an empty feed, check the old endpoint too.
   if(state.stream.done&&!state.rows.size&&!attemptedLegacy){
    attemptedLegacy=state.legacy=true;state.stream=stream('v2',slug,sort,period);onFallback?.();
   }
  }
  if(!state.rows.size){
   cache.delete(key);
   if(error&&state.partial)throw error;
   if(!state.stream.done||state.partial||state.primaryUnavailable)throw Error('Kick has not returned a complete clip feed yet. Refresh to retry.');
  }else{
   if(cache.size>=12&&!cache.has(key))cache.delete(cache.keys().next().value);
   cache.set(key,state);
  }
  const rows=[...state.rows.values()], metric=sort==='view'?'view_count':'timestamp';
  const value=r=>Number.isFinite(r[metric])?r[metric]:-1;
  rows.sort((a,b)=>value(b)-value(a)||a.url.localeCompare(b.url));
  return {json:async()=>rows,more:rows.length>limit||!state.stream.done,partial:state.partial||(!state.stream.done&&rows.length<limit),legacy:state.legacy,fallback:false};
 }
 return {feed,remember:makeRow};
}
