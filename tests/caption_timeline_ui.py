from playwright.sync_api import sync_playwright
from pathlib import Path
import re,base64
root=Path(__file__).resolve().parents[1]/'dist' if (Path(__file__).resolve().parents[1]/'dist').is_dir() else Path('/tmp/work/Clip-Studio/dist')
html=(root/'index.html').read_text()
html=re.sub(r'<script src=".*?"></script>','',html)
html=html.replace('<link rel="stylesheet" href="studio.css" />','<style>'+ (root/'studio.css').read_text() +'</style>')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox']); page=b.new_page(viewport={'width':1440,'height':900}); errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content(html)
 # The test is an isolated DOM, so fake only external decoding, media network and storage; exercise original UI and logic.
 page.evaluate('''()=>{const c=document.createElement('canvas');c.width=320;c.height=180;const cx=c.getContext('2d');cx.fillStyle='red';cx.fillRect(0,0,320,180);window.fakeFrame=c;window.testStore=new Map();}''')
 for name in ['progress.js','edit.js','captions.js','engine.js','studio.js','gameplay.js','workspace.js','integrations.js','banner-presets.js','timeline-audio.js','music.js','manual-editor.js','shortcuts.js','recovery.js','segment-editor.js','caption-timeline.js']:
  code=(root/name).read_text()
  if name=='studio.js': code=code.replace('const MB = import("./media.mjs");','const MB = Promise.resolve({});').replace('document.fonts.load("54px " + name)','Promise.resolve()')
  page.add_script_tag(content=code)
 assert not errors,errors
 page.evaluate('''()=>{const f=fakeFrame,q=f.getContext('2d');q.fillStyle='white';q.fillRect(0,0,320,180);q.fillStyle='black';q.fillRect(0,0,160,180);Object.assign(f,{duration:4,currentTime:0,videoWidth:320,videoHeight:180,readyState:4,paused:true,file:new File(['main'],'main.mp4'),play(){this.paused=false;return Promise.resolve()},pause(){this.paused=true}});media[0]=f;mode(false);setBlur(false);$('begin').value=0;$('end').value=4;$('mark').checked=false;$('neon').checked=false;$('visible').checked=true;$('cues').value='0.2 1.2 fuck hello\\n1.6 2.8 two words';draw();}''')
 assert page.locator('#captionTrack .captionSegment').count()==2
 assert page.locator('#captionTrack .captionSegment').first.text_content()=='f**k hello'
 assert page.evaluate("Math.abs(parseFloat($('captionTrack').firstChild.style.left)-5)<.01 && Math.abs(parseFloat($('captionTrack').firstChild.style.width)-25)<.01")
 page.locator('#captionTrack .captionSegment').first.click()
 assert page.evaluate("selectedLayer==='cue' && selectedCaption==='0.2 1.2 fuck hello' && selectedPiece===-1")
 page.locator('#captionClipText').fill('clean hello');page.locator('#captionClipSave').click();assert page.evaluate("$('cues').value.includes('0.2 1.2 clean hello')")
 page.evaluate("$('trimUndo').click()");assert page.evaluate("$('cues').value.includes('0.2 1.2 fuck hello')")
 page.evaluate("focusCaption(timelineCaptionRows()[1].row);media[0].currentTime=2.2;draw();$('splitAt').click()")
 assert page.locator('#captionTrack .captionSegment').count()==3;assert page.evaluate('pieces().length===1')
 page.evaluate("$('deleteSegment').click()");assert page.locator('#captionTrack .captionSegment').count()==2;assert page.evaluate('pieces().length===1')
 page.evaluate("$('trimUndo').click();$('trimUndo').click();clearSelection();media[0].currentTime=.65;draw()")
 # Hit test actual preview caption and single main video, not simulated selection state.
 pos=page.evaluate("()=>{const r=cv.getBoundingClientRect(),q=cueBox;return {x:r.left+(q[0]+q[2]/2)*r.width/W,y:r.top+(q[1]+q[3]/2)*r.height/H}}")
 page.mouse.click(pos['x'],pos['y']);assert page.evaluate("selectedCaption===timelineCaptionRows()[0].row && document.querySelector('.captionSegment.selected')!==null")
 pos=page.evaluate("()=>{const r=cv.getBoundingClientRect();return{x:r.left+r.width*.3,y:r.top+r.height*.2}}")
 page.mouse.click(pos['x'],pos['y']);assert page.evaluate("selectedPiece===0 && selectedCaption===null && document.querySelector('.segment.selected')!==null")
 print('Caption blocks, preview selection, text edit, split/delete and undo passed')
 # Detached audio is padded to the video duration if the source audio ends early.
 page.evaluate('''async()=>{clearSelection();focusTimeline('main',0);const a=new OfflineAudioContext(1,144000,48000),o=a.createOscillator(),g=a.createGain();g.gain.value=.2;o.connect(g).connect(a.destination);o.start();const buf=await a.startRendering();readAudio=async()=>buf;window.originalSound=await soundtrack(4);await $('detachAudio').onclick();window.detachedSound=await soundtrack(4);}''')
 assert page.evaluate("extraAudioTracks.length===1 && extraAudioTracks[0].detached && Math.abs(audioLength(extraAudioTracks[0])-4)<.001 && segmentGain(1,1)===0")
 assert page.evaluate("Math.abs(parseFloat(document.querySelector('.detachedAudio').style.width)-100)<.001 && document.querySelector('.detachedAudio canvas')!==null")
 assert page.evaluate("()=>{const a=originalSound.getChannelData(0),b=detachedSound.getChannelData(0);let err=0;for(let i=0;i<a.length;i+=31)err=Math.max(err,Math.abs(a[i]-b[i]));return err<.001;}")
 page.evaluate("focusTimeline('audio',0);media[0].currentTime=2;draw();$('splitAt').click()")
 assert page.evaluate("extraAudioTracks.length===2 && extraAudioTracks.every(a=>Math.abs(audioLength(a)-2)<.001) && pieces().length===1")
 print('Full-length extracted waveform, silent tail, no duplicated audio and audio splitting passed')
 # Background-only blur is verified by v13_editor_ui.py.
 page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(100);assert page.evaluate('document.documentElement.scrollWidth<=390');assert page.locator('#captionTrack').is_visible();assert not errors,errors
 print('Mobile layout and no JS errors passed');b.close()
