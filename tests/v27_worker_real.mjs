import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const root=process.argv[2],fixture=process.argv[3],out=process.argv[4];
globalThis.self={location:{href:pathToFileURL(path.join(root,'kick-remux.js')).href}};
globalThis.fetch=async(url,opts={})=>{
 if(url==='./ffmpeg-core.bin')return new Response(await fs.readFile(path.join(root,'ffmpeg-core.bin')));
 const u=new URL(url);if(u.hostname!=='clips.kick.com')throw Error('Unexpected host');const b=await fs.readFile(path.join(fixture,path.basename(u.pathname)));const range=opts.headers?.Range;
 if(range){const [start,end]=range.replace('bytes=','').split('-').map(Number);return new Response(b.subarray(start,end+1),{status:206,headers:{'content-range':`bytes ${start}-${end}/${b.length}`,'content-length':String(end-start+1)}});}
 return new Response(b,{headers:{'content-length':String(b.length)}});
};
let result,error;globalThis.postMessage=msg=>{if(msg.status)console.log(msg.status);else if(msg.error)error=msg.error;else result=msg.bytes;};
await import(pathToFileURL(path.join(root,'kick-remux.js')).href);await self.onmessage({data:{src:'https://clips.kick.com/clips/fixture/master.m3u8'}});
if(error||!result)throw Error(error||'No media');await fs.writeFile(out,new Uint8Array(result instanceof Blob?await result.arrayBuffer():result));console.log('WASM remux produced',result.size||result.byteLength,'bytes');
