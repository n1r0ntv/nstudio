"""Run with Playwright, Chrome and ffmpeg/ffprobe. No account or network access required."""
import http.server, threading, base64, subprocess, json, tempfile, os
from functools import partial
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'dist'
class H(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
with tempfile.TemporaryDirectory() as folder, http.server.ThreadingHTTPServer(('127.0.0.1',0),partial(H,directory=str(root))) as server, sync_playwright() as pw:
 threading.Thread(target=server.serve_forever,daemon=True).start()
 src=Path(folder)/'test.mp4'
 subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','testsrc2=size=480x270:rate=30','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','2','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',str(src)],check=True)
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),headless=True)
 p=b.new_page();err=[]
 p.on('pageerror',lambda e:err.append(str(e)))
 p.on('dialog',lambda d:d.accept())
 url='http://127.0.0.1:'+str(server.server_port)
 p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url+'/') else r.abort())
 p.goto(url)
 for i in (0,1):
  p.set_input_files('#f'+str(i),src);p.wait_for_function('!!media['+str(i)+']')
 ev=p.evaluate
 ev("()=>{$('play').click()}")
 p.wait_for_function('media[0].currentTime>.12');ev("()=>{$('play').click()}")
 assert ev('media[0].paused && media[1].paused')
 print('Playback ok')
 # Independent clip controls, local audio extraction and non-destructive preview gain.
 ev("()=>{media[0].currentTime=1; $('splitAt').click();focusTimeline('main',0);openClipInspector(0);}")
 ev("()=>{$('clipVolume').value=40;$('clipVolume').oninput();$('clipZoom').value=1.5;$('clipZoom').oninput();}")
 assert ev("editForSpan(pieces()[0]).volume===40 && editForSpan(pieces()[1]).volume===100 && editForSpan(pieces()[0]).view[2]===1.5 && editForSpan(pieces()[1]).view[2]===1")
 ev("()=>{focusTimeline('main',1);openClipInspector(0);}")
 assert ev("$('clipVolume').value==='100' && $('clipZoom').value==='1'")
 ev("()=>{focusTimeline('main',0);openClipInspector(0);}")
 p.locator('#clipVolume + .exactValue').fill('75');p.locator('#clipVolume + .exactValue').press('Enter')
 assert ev("editForSpan(pieces()[0]).volume===75 && editForSpan(pieces()[1]).volume===100")
 ev("()=>{media[0].currentTime=.25;draw();$('monitorVolume').value=20;$('monitorVolume').oninput();}")
 assert ev("Math.abs(media[0].volume-.15)<.001 && segmentGain(.25,1)===.75")
 ev("()=>{$('monitorMute').click()}");assert ev("media[0].muted && segmentGain(.25,1)===.75")
 ev("()=>{$('monitorMute').click();$('monitorVolume').value=100;$('monitorVolume').oninput()}")
 ev("async()=>{await $('detachAudio').onclick()}")
 assert ev("extraAudioTracks.length===1 && Math.abs(extraAudioTracks[0].duration-1)<.03 && editForSpan(pieces()[0]).mute && !editForSpan(pieces()[1]).mute && extraAudioTracks[0].volume===.75")
 assert ev("async()=>{const b=await soundtrack(2);return !!b}")
 ev("()=>{$('trimUndo').click()}");assert ev("!extraAudioTracks.length && !editForSpan(pieces()[0]).mute")
 ev("()=>{$('trimRedo').click()}");assert ev("extraAudioTracks.length===1 && editForSpan(pieces()[0]).mute")
 ev("()=>{clearSelection();}");assert ev("selectedPiece===-1 && selectedAudio===-1 && selectedLayer===null")
 ev("()=>{clearTimelineMedia();draw()}")
 print('Independent segment transform/audio, typed values, monitor gain, real audio detach, soundtrack, undo/redo and deselection passed')

 # Auto Edit was removed in v32; the same undo/redo + save machinery is exercised through trim cuts.
 ev("()=>{clearTimelineMedia();draw();$('cues').value='0.4 1.4 CIAO MONDO';$('cues').dispatchEvent(new Event('input'));$('visible').checked=true;tab('trim');}")
 ev("()=>{media[0].currentTime=start()+1;$('trimRight').click()}")
 ev("()=>{media[0].currentTime=start()+0.5;$('trimLeft').click()}")
 assert ev("Math.abs(editedDuration()-0.5)<0.05")
 ev("()=>{$('trimUndo').click()}");assert ev("Math.abs(editedDuration()-(media[0].duration-1))<0.05")
 ev("()=>{$('trimRedo').click()}");assert ev("Math.abs(editedDuration()-0.5)<0.05")
 print('Trim cuts and undo/redo ok')
 ev("""async()=>{$('trimReset').click();$('trimReset').click();$('projectName').value='Trial';await $('saveProject').onclick();}""")
 print(ev("$('msg').textContent"));assert ev("currentSavedProject==='project/Trial'")
 ev("()=>{$('recoveryEnabled').click()}")
 p.wait_for_function("!$('recoverLast').disabled",timeout=6000)
 ev("async()=>{await openSavedProject('recovery/latest')}")
 assert ev("autoAccents.length && extraAudioTracks.length && $('projectName').value.includes('recovered')")
 ev("async()=>{await openSavedProject('project/Trial')}")
 print(ev("[$('msg').textContent,$('cues').value,extraAudioTracks.length,autoAccents.length]"))
 assert ev("autoAccents.length && extraAudioTracks.length && $('cues').value.includes('CIAO')")
 print('Save/recover/open ok')
 ev("()=>{cutPoints=[1];moveMainPiece(1,0)}")
 assert ev("Math.abs(extraAudioTracks[0].at-editTime(autoAccents[0].time))<.001 && Math.abs(extraAudioTracks[0].at-autoAccents[0].at)>.9")
 ev("()=>{$('trimUndo').click()}")
 print('Sound anchor on reordered video ok')
 ev("async()=>{$('guideOutline').checked=true;setSafeGuide(true);$('showSplitRatio').checked=true;await exportVideo(editedDuration())}")
 print(ev("[$('msg').textContent,finishedFile?.size]"))
 assert ev('!!finishedFile')
 data=ev("()=>new Promise(ok=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.readAsDataURL(finishedFile)})")
 path=Path(folder)/'result.mp4';path.write_bytes(base64.b64decode(data))
 streams=json.loads(subprocess.check_output(['ffprobe','-loglevel','error','-show_streams','-of','json',str(path)]))['streams']
 v=next(s for s in streams if s['codec_type']=='video')
 a=next(s for s in streams if s['codec_type']=='audio')
 print(v['width'],v['height'],v['avg_frame_rate'],v['nb_frames'],v['duration'],a['duration'])
 assert (v['width'],v['height'],int(v['nb_frames']))==(1080,1920,120) and abs(float(a['duration'])-2)<.05
 assert not err,err
 b.close();server.shutdown()
