// Offline regression: node tests/kick-feed.cjs. No requests to Kick or posting.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=name=>fs.readFileSync(require('node:path').join(__dirname,'../dist/',name),'utf8');
const script=source('integrations.js'),web=script.includes('webKick.feed');
const inputs=new Map();
function element(){return {value:'',children:[],dataset:{},setAttribute(){},append(...a){this.children.push(...a)},replaceChildren(...a){this.children=a},get childElementCount(){return this.children.length}}}
function $(name){if(!inputs.has(name))inputs.set(name,element());return inputs.get(name)}
let calls=[],mode='modern',fresh=0,slug='test';
const row=(n)=>({id:'clip_'+n,title:'Clip '+n,channel:{slug:'test'},privacy:'public',views_count:n,created_at:new Date(1700000000000+n*1000).toISOString(),playback_url:'https://clips.kick.com/test/'+n+'/playlist.m3u8'});
const fetch=async url=>{
 const u=new URL(url),q=u.searchParams,s=q.get('sort'),t=q.get('time'),cursor=q.get('cursor'),modern=u.hostname==='web.kick.com';
 calls.push({modern,s,t,cursor,path:u.pathname,host:u.hostname});
 if(mode==='offline')throw Error('offline');
 if(!u.pathname.endsWith('/clips'))return Response.json({id:123});
 if(modern){
  assert.equal(u.pathname,'/api/v1/channels/123/clips');
  if(mode==='legacy')return new Response('unavailable',{status:403});
  assert.ok(['date','views'].includes(s));
 }else{
  assert.equal(u.pathname,'/api/v2/channels/test/clips');
  assert.ok(['date','view'].includes(s));
 }
 const response=(clips,next)=>Response.json(modern?{data:{clips,cursor:next}}:{clips,nextCursor:next});
 if(mode==='empty')return response([],null);
 if(!cursor)return response([],'empty-page');
 if(cursor==='empty-page')return response([], 'first');
 const start=(cursor==='first'?100:80)+fresh;
 const entries=[...Array.from({length:20},(_,i)=>row(start+i)),row(start),{...row(300),privacy:'private'},{...row(301),channel:{slug:'other'}}];
 return response(entries,cursor==='first'?'second':null);
};
const ctx=vm.createContext({$,document:{createElement:element},buildKickBrowserCard:clip=>({dataset:{clipUrl:clip.url}}),URL,URLSearchParams,AbortController,setTimeout,clearTimeout,fetch,extPost:async()=>{throw Error('offline')},kickName:()=>slug,kickValid:()=>true,kickList:[],kickFeedBusy:false,kickRenderedKey:'',kickForceQueued:false,pcKickMedia:new Map(),pcKickAlternates:new Map()});
const run=code=>vm.runInContext(code,ctx);
run(source('kick-feed.js')+'\n'+(web?source('kick-web.js'):'')+'\n'+script.slice(script.indexOf('const kickFeatured'),script.indexOf('const kickSearchInput'))+script.slice(script.indexOf('function kickUrl('),script.indexOf('let kickChoice ='))+script.slice(script.indexOf('function kickThumb('),script.indexOf('$("kickSort").onchange')));
(async()=>{
 $('kickPeriod').value='all';$('kickSort').value='date';
 const refresh=()=>run('refreshKick(true,true)');
 await refresh();const cards=$('kickCards');
 assert.equal(cards.childElementCount,30,$('kickStatus').textContent);
 assert.match(cards.children[0].dataset.clipUrl,/clip_119$/);
 assert.match($('kickStatus').textContent,/Newest first/);
 assert.ok(calls.filter(c=>c.s).every(c=>c.modern&&c.s==='date'));
 assert.ok(calls.some(c=>c.cursor==='empty-page'));
 await run('kickLimit=60;refreshKick()');
 assert.equal(cards.childElementCount,40);
 assert.equal(new Set(cards.children.map(c=>c.dataset.clipUrl)).size,40);
 fresh=50;calls=[];await run('kickLimit=30;refreshKick(true,true)');
 assert.match(cards.children[0].dataset.clipUrl,/clip_169$/);
 assert.ok(calls.some(c=>c.cursor===null&&c.s==='date'),'refresh starts at first page');
 mode='offline';await refresh();assert.equal(cards.childElementCount,30);assert.match($('kickStatus').textContent,/not refreshed/);
 mode='legacy';calls=[];await refresh();assert.equal(cards.childElementCount,30);
 assert.ok(calls.some(c=>!c.modern&&c.s==='date'));
 assert.ok(calls.filter(c=>c.s).every(c=>c.s==='date'),'newest never requests views');
 assert.match($('kickStatus').textContent,/Newest first/);
 mode='modern';calls=[];$('kickPeriod').value='day';await refresh();assert.equal(cards.childElementCount,30);
 assert.ok(calls.filter(c=>c.s).every(c=>c.t==='day'));
 $('kickSort').value='view';await refresh();assert.match($('kickStatus').textContent,/Most viewed/);assert.ok(calls.some(c=>c.s==='views'));
 mode='empty';await refresh();assert.equal(cards.childElementCount,0);assert.match($('kickStatus').textContent,/no public clips/);
 const media=[];const direct=run('makeKickFeed')(async(path,version)=>path.endsWith('/clips?sort=date&time=all')?{data:{clips:[row(1)],cursor:null}}:{id:123},(...args)=>media.push(args));
 const r=await direct.feed({slug:'test',sort:'date',period:'all'});assert.equal(r.fallback,false);assert.equal((await r.json()).length,1);assert.equal(media[0][1],row(1).playback_url);
 const repeated=run('makeKickFeed')(async(path)=>path.includes('/clips?')?{data:{clips:[],cursor:'repeat'}}:{id:123});
 await assert.rejects(repeated.feed({slug:'test',sort:'date',period:'all'}),/complete clip feed/);
 console.log(web?'Web':'PC','PASS modern channel-ID chronological feed, fresh refresh, empty-page pagination, legacy chronological fallback, distinct view sort, media URL, filters, deduplication, stale failure, verified empty, repeated cursor');
})().catch(e=>{console.error(e);process.exitCode=1});
