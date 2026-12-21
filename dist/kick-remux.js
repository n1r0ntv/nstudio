// Remux only public Kick media. Remote playlist text is never passed to FFmpeg.
import createCore from "./ffmpeg-core.mjs";
const limit=256*1024*1024;
function mediaURL(path,base){
 const u=new URL(path,base);
 if(u.protocol!=="https:"||u.username||u.password||u.port||!/^([a-z0-9-]+\.)*kick\.com$/i.test(u.hostname))throw Error("Unsupported Kick media source.");
 return u.href;
}
async function request(url,range,cap=limit){
 const r=await fetch(mediaURL(url),{credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",headers:range?{Range:"bytes="+range.start+"-"+range.end}:{}});
 if(!r.ok)throw Error("Kick media unavailable ("+r.status+"). Try another clip.");
 if(Number(r.headers.get("content-length"))>cap)throw Error("Clip too large. Use the Windows version.");
 let b;
 if(r.body?.getReader){
  const reader=r.body.getReader(),chunks=[];let total=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>cap)throw Error("Choose a shorter clip.");chunks.push(value);}}
  catch(e){await reader.cancel().catch(()=>{});throw e;}
  finally{reader.releaseLock();}
  b=new Uint8Array(total);let pos=0;for(const chunk of chunks){b.set(chunk,pos);pos+=chunk.length;}
 }else b=new Uint8Array(await r.arrayBuffer());
 const declared=Number(r.headers.get("content-length"));
 if(declared>0&&(!r.headers.get("content-encoding")||r.headers.get("content-encoding")==="identity")&&b.length!==declared)throw Error("Kick returned an incomplete media response.");
 if(b.length>cap)throw Error("Choose a shorter clip.");
 if(range){
  if(r.status===206&&r.headers.get("content-range")&&!String(r.headers.get("content-range")).startsWith(`bytes ${range.start}-${range.end}/`))throw Error("Incorrect Kick segment range.");
  if(r.status===200)b=b.subarray(range.start,range.end+1);
  if(b.length!==range.end-range.start+1)throw Error("Kick returned an incomplete segment.");
 }
 return b;
}
async function read(...args){
 try{return await request(...args)}catch(e){
  if(!(e instanceof TypeError)&&!/(incomplete|50[0234]|408)/.test(e.message))throw e;
  await new Promise(r=>setTimeout(r,500));
  return request(...args);
 }
}
// Keep large media outside the WASM heap. MP4 muxers seek back to update headers.
function paged(ff,name){
 const size=1024*1024,pages=[];
 const stream=ff.FS.open(name,'w+'),node=stream.node;
 const ops={...node.stream_ops};
 for(const writing of [true,false]){
  ops[writing?'write':'read']=(s,b,o,n,pos)=>{
   if(!writing)n=Math.max(0,Math.min(n,node.usedBytes-pos));
   if(pos+n>limit+8388608)throw Error('Clip exceeds browser memory limit.');
   let moved=0;
   while(moved<n){
    const i=Math.floor(pos/size),offset=pos%size,len=Math.min(n-moved,size-offset);
    const page=pages[i]??=new Uint8Array(size);
    if(writing)page.set(b.subarray(o,o+len),offset);
    else b.set(page.subarray(offset,offset+len),o);
    moved+=len;pos+=len;o+=len;
   }
   if(writing)node.usedBytes=Math.max(node.usedBytes,pos);
   return moved;
  };
 }
 node.stream_ops=stream.stream_ops=ops;
 return {stream,pages,blob(){
  if(!node.usedBytes)throw Error("Empty MP4.");
  return new Blob(pages.map((page,i)=>page.subarray(0,Math.min(size,node.usedBytes-i*size))),{type:"video/mp4"});
 }};
}
function attributes(line){
 const result={};for(const m of line.matchAll(/(?:^|[:,])([A-Z0-9-]+)=("[^"\r\n]*"|[^,\r\n]+)/g))result[m[1]]=m[2].replace(/^"|"$/g,'');return result;
}
function byteRange(spec,src,previous){
 const m=/^(\d+)(?:@(\d+))?$/.exec(spec),n=Number(m?.[1]),start=m?.[2]!==undefined?Number(m[2]):previous?.src===src?previous.end+1:-1;
 if(!m||!Number.isSafeInteger(n)||n<1||n>limit||!Number.isSafeInteger(start)||start<0||!Number.isSafeInteger(start+n))throw Error('Invalid Kick media range.');
 return {start,end:start+n-1};
}
async function playlist(url,depth=0,initial=null){
 if(depth>3)throw Error("Too many nested playlists.");
 const text=new TextDecoder().decode(initial||await read(url,null,1024*1024));
 if(!text.trimStart().startsWith('#EXTM3U'))throw Error('Invalid Kick playlist.');
 const variants=[],parts=[],audio=[];let pending=null,rangeSpec=null,previous=null,lastMap='';
 for(const raw of text.split(/\r?\n/)){
  const line=raw.trim();
  if(line.startsWith('#EXT-X-KEY:')&&attributes(line).METHOD!=='NONE')throw Error('Encrypted media is not supported.');
  if(line.startsWith('#EXT-X-MAP:')){
   const a=attributes(line);if(!a.URI)throw Error('Missing initialization segment.');
   const src=mediaURL(a.URI,url),range=a.BYTERANGE?byteRange(a.BYTERANGE,src,null):null,key=JSON.stringify([src,range]);
   if(key!==lastMap){parts.push({src,range});lastMap=key;}continue;
  }
  if(line.startsWith('#EXT-X-STREAM-INF:')){pending=attributes(line);continue;}
  if(line.startsWith('#EXT-X-MEDIA:')){const a=attributes(line);if(a.TYPE==='AUDIO'&&a.URI)audio.push(a);continue;}
  if(line.startsWith('#EXT-X-BYTERANGE:')){rangeSpec=line.split(':')[1];continue;}
  if(!line||line.startsWith('#'))continue;
  const src=mediaURL(line,url);
  if(pending){variants.push({rate:Number(pending.BANDWIDTH)||0,src,group:pending.AUDIO});pending=null;continue;}
  const range=rangeSpec?byteRange(rangeSpec,src,previous):null;previous=range?{src,end:range.end}:null;rangeSpec=null;parts.push({src,range});
 }
 if(variants.length){
  const choice=variants.sort((a,b)=>b.rate-a.rate)[0],video=await playlist(choice.src,depth+1);
  const options=audio.filter(a=>a['GROUP-ID']===choice.group),selected=options.find(a=>a.DEFAULT==='YES')||options[0];
  if(selected){const track=await playlist(mediaURL(selected.URI,url),depth+1);if(track.audio)throw Error('Unsupported nested audio rendition.');video.audio=track;}
  return video;
 }
 if(!parts.length||parts.length>600||!text.includes('#EXT-X-ENDLIST'))throw Error('Incomplete or unsupported Kick playlist.');
 return parts;
}
async function convert(src){
 src=mediaURL(src);
 const path=new URL(src).pathname.toLowerCase();let initial=null;
 if(!path.endsWith('.m3u8')){
  const bytes=await read(src);
  if(bytes.length>=12&&String.fromCharCode(...bytes.subarray(4,8))==='ftyp')return bytes;
  if(!new TextDecoder().decode(bytes.subarray(0,32)).trimStart().startsWith('#EXTM3U'))throw Error('Kick did not return a playable MP4 or playlist.');
  initial=bytes;
 }
 const parts=await playlist(src,0,initial),audio=parts.audio;
 if([...parts,...(audio||[])].reduce((n,p)=>n+(p.range?p.range.end-p.range.start+1:0),0)>limit)throw Error('Over 256 MiB. Open this clip in NStudio on Windows.');
 postMessage({status:'Loading FFmpeg for this device…'});
 const response=await fetch('./ffmpeg-core.bin');
 if(!response.ok)throw Error('FFmpeg could not load.');
 let wasmBinary=await response.arrayBuffer();
 if(new Uint8Array(wasmBinary)[0]===31)wasmBinary=await new Response(new Blob([wasmBinary]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 if(new Uint8Array(wasmBinary)[0]!==0)throw Error('FFmpeg unavailable. Reload the site and retry.');
 const ff=await createCore({wasmBinary});
 const input=paged(ff,'clip.ts'),output=paged(ff,'clip.mp4'),sound=audio?paged(ff,'audio.ts'):null;
 let total=0,done=0;const count=parts.length+(audio?.length||0);
 async function load(track,target){
  try{
   for(let i=0;i<track.length;i+=3){
    const group=await Promise.all(track.slice(i,i+3).map(p=>read(p.src,p.range)));
    for(const chunk of group){total+=chunk.length;if(total>limit)throw Error('Over 256 MiB. Use NStudio on Windows.');ff.FS.write(target.stream,chunk,0,chunk.length);done++;}
    postMessage({status:'Loading clip · '+done+' / '+count});
   }
  }finally{ff.FS.close(target.stream);}
 }
 await load(parts,input);if(sound)await load(audio,sound);
 postMessage({status:'Preparing MP4 with FFmpeg…'});
 const args=['-loglevel','error','-i','clip.ts'];if(sound)args.push('-i','audio.ts');
 args.push('-map','0:v:0','-map',sound?'1:a:0':'0:a:0?','-c','copy','-avoid_negative_ts','make_zero','-movflags','+faststart','clip.mp4');ff.exec(...args);
 if(ff.ret!==0)throw Error('Could not remux this clip. Use a compatible MP4.');
 input.pages.length=0;if(sound)sound.pages.length=0;return output.blob();
}

self.onmessage=async({data})=>{
 try{const bytes=await convert(data.src);postMessage({bytes},bytes.buffer?[bytes.buffer]:[]);}
 catch(e){postMessage({error:e instanceof TypeError?"This browser cannot read the clip. Try a local MP4 or the PC importer.":e.message})}
};
