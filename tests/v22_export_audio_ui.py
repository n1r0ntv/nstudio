from pathlib import Path
import base64, subprocess, tempfile, sys, json
from playwright.sync_api import sync_playwright
root=Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parents[1]/"dist";
with tempfile.TemporaryDirectory() as td:
 td=Path(td)
 def gen(name, dur, audio=None, adel=0):
  f=td/name;args=['ffmpeg','-y','-v','error','-f','lavfi','-i',f'color=c=red:s=320x240:r=30:d={dur}']
  if audio:args+=['-itsoffset',str(adel),'-f','lavfi','-i',f'sine=frequency=440:sample_rate=48000:duration={audio}']
  subprocess.run(args+['-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',str(f)],check=True);return f
 main=gen('main.mp4',3,3);sec=gen('secondary.mp4',2,.8);silent=gen('silent.mp4',2); delayed=gen('delayed.mp4',2,1,.5)
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox']);page=b.new_page();page.set_content('<div id="cancelRender"></div><div id="renderInfo"></div><input id="offset" value="0">');
  # Load exact bundled demuxer, no network or installed package needed.
  code=base64.b64encode((root/'media.mjs').read_bytes()).decode();page.evaluate('(s)=>{window.moduleURL="data:text/javascript;base64,"+s}',code)
  page.add_script_tag(content='const MB=import(window.moduleURL);const $=id=>document.getElementById(id);const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));async function openInput(file){const M=await MB;return new M.Input({formats:M.ALL_FORMATS,source:new M.BlobSource(file)})};let media=[null,null],split=false, gains=[1,1],spans=[[0,3]], extraAudioTracks=[];const levels=()=>gains,sourceSegments=()=>spans,segmentGain=t=>t<1?1:t<2?0:.5,start=()=>0;const audioLength=(a,d)=>Math.min(a.length,d-a.at); const fadeTimes=()=>[0,0];')
  page.add_script_tag(content=(root/'engine.js').read_text());
  tl=(root/'timeline-audio.js').read_text();page.add_script_tag(content=tl[tl.index('async function addExtraSoundtrack'):tl.index('$("audioImport").onchange')]);
  for key,f,dur in [('main',main,3),('secondary',sec,2),('silent',silent,2),('delayed',delayed,2)]:
   page.evaluate('([name,b64,d])=>window[name]={file:new File([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],name+".mp4",{type:"video/mp4"}),duration:d,play:true}',[key,base64.b64encode(f.read_bytes()).decode(),dur])
  print('module and real track inspection',page.evaluate('async()=>{const M=await MB;const input=await openInput(main.file);const a=await input.getPrimaryAudioTrack();return [await a.getFirstTimestamp(),await a.computeDuration()]}'),flush=True)
  print('real AAC decode',page.evaluate('async()=>{const x=await readAudio(main);return [x.duration,x.sampleRate,x.numberOfChannels]}'),flush=True)
  assert page.evaluate('async()=>await readAudio(silent)===null')
  # RMS per interval, comparing native actual audio (not mocked samples).
  page.add_script_tag(content='function rms(b,a,z){const d=b.getChannelData(0).subarray(Math.round(a*b.sampleRate),Math.round(z*b.sampleRate));return Math.sqrt(d.reduce((s,v)=>s+v*v,0)/d.length)}')
  vals=page.evaluate('async()=>{media[0]=main;spans=[[2,3],[0,1],[1,2]];split=false;gains=[1,1];const a=await soundtrack(3);return [a.duration,rms(a,.15,.85),rms(a,1.15,1.85),rms(a,2.15,2.85)]}')
  print('reordered main, segment mute and volume',vals,flush=True);assert abs(vals[0]-3)<.001 and .025<vals[1]<.07 and vals[2]>vals[1]*1.8 and vals[3]<.001
  vals=page.evaluate('async()=>{media[0]=silent;media[1]=secondary;spans=[[0,2]];split=true;gains=[0,1];const a=await soundtrack(4);return [rms(a,.1,.65),rms(a,1.0,1.7),rms(a,2.1,2.65),rms(a,3,3.7)]}')
  print('secondary video-period loop + silent tail',vals,flush=True);assert vals[0]>.03 and vals[1]<.001 and vals[2]>.03 and vals[3]<.001
  vals=page.evaluate('async()=>{ $("offset").value=-.5; const a=await soundtrack(4);return [rms(a,.1,.4),rms(a,.65,1.15),rms(a,1.5,2.3),rms(a,2.65,3.15)]}')
  print('negative offset',vals,flush=True);assert vals[0]<.001 and vals[1]>.03 and vals[2]<.001 and vals[3]>.03
  vals=page.evaluate('async()=>{const a=await readAudio(delayed);return [a.duration,rms(a,.05,.3),rms(a,.65,1.2)]}')
  print('delayed source decode',vals,flush=True);assert vals[1]<.01 and vals[2]>.03
  vals=page.evaluate('async()=>{media[0]=silent;split=false;gains=[0,0];spans=[[0,2]];const buffer=await readAudio(main);extraAudioTracks=[{buffer,at:.5,offset:.25,volume:.7,length:1,duration:3,loop:false}];const a=await soundtrack(2);return [rms(a,.1,.4),rms(a,.6,1.3),rms(a,1.6,1.9)]}')
  print('detached/additional audio only',vals,flush=True);assert vals[0]<.001 and vals[1]>.03 and vals[2]<.001
  assert page.evaluate('async()=>{await verifyExport(main.file,3,30,true,320,240);await verifyExport(silent.file,2,30,false,320,240);return true}')
  for expr in ['verifyExport(silent.file,2,30,true,320,240)','verifyExport(main.file,2,30,true,320,240)','verifyExport(main.file,3,30,true,640,480)']:
   assert page.evaluate('async()=>{try{await '+expr+';return false}catch(e){return true}}')
  print('verified real MP4 track integrity; rejected silent/mistimed/wrong dimensions',flush=True)
  page.evaluate('async()=>{globalThis.Mediabunny=await MB}')
  page.add_script_tag(content=(root/'aac.js').read_text())
  # The environment cannot use WebCodecs video encoding. Exercise the actual bundled
  # AAC encoder and MP4 muxer with an existing encoded H.264 track instead.
  result=page.evaluate("""async()=>{const M=await MB; await allowAAC(M); const input=await openInput(main.file);try{const track=await input.getPrimaryVideoTrack();const config=await track.getDecoderConfig();const out=new M.Output({format:new M.Mp4OutputFormat({fastStart:'in-memory'}),target:new M.BufferTarget()});const v=new M.EncodedVideoPacketSource('avc'), a=new M.AudioBufferSource({codec:'aac',bitrate:160000});out.addVideoTrack(v,{frameRate:30});out.addAudioTrack(a);await out.start();media[0]=main;spans=[[0,1],[1,2],[2,3]];split=false;extraAudioTracks=[];const mix=await soundtrack(3);let first=true;for await(const packet of new M.EncodedPacketSink(track).packets()){await v.add(packet,first?{decoderConfig:config}:undefined);first=false;}for(let offset=0;offset<mix.length;offset+=12000){const len=Math.min(12000,mix.length-offset);const piece=new AudioBuffer({numberOfChannels:2,length:len,sampleRate:48000});for(let ch=0;ch<2;ch++)piece.copyToChannel(mix.getChannelData(ch).subarray(offset,offset+len),ch);await a.add(piece);}await out.finalize();const file=new File([out.target.buffer],'result.mp4',{type:'video/mp4'});await verifyExport(file,3,30,true,320,240);return Array.from(new Uint8Array(out.target.buffer));}finally{input.dispose()}}""")
  result_path=td/'result.mp4';result_path.write_bytes(bytes(result));data=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(result_path)]))['streams'];assert {x['codec_name'] for x in data}=={'h264','aac'}
  import array, math
  pcm=array.array('f',subprocess.check_output(['ffmpeg','-v','error','-i',str(result_path),'-vn','-ac','1','-ar','48000','-f','f32le','-'])); rms=lambda a,b:math.sqrt(sum(x*x for x in pcm[int(a*48000):int(b*48000)])/(int((b-a)*48000)))
  values=[rms(.2,.8),rms(1.2,1.8),rms(2.2,2.8)];print('Actual AAC encode/mux and FFmpeg-decoded output RMS',values,flush=True);assert values[0]>.03 and values[1]<.002 and values[2]>.015
  b.close()
