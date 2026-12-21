from pathlib import Path
from playwright.sync_api import sync_playwright
import re, os
root=Path(__file__).resolve().parents[1]/'dist'
html=re.sub(r'<script src=".*?"></script>','',(root/'index.html').read_text()).replace('<link rel="stylesheet" href="studio.css" />','<style>'+(root/'studio.css').read_text()+'</style>')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
 for viewport in [{'width':1440,'height':900},{'width':393,'height':852}]:
  page=b.new_page(viewport=viewport); errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
  for name in ['progress.js','edit.js','captions.js','engine.js','studio.js','gameplay.js','workspace.js','integrations.js','banner-presets.js','timeline-audio.js','music.js','manual-editor.js','shortcuts.js','recovery.js','segment-editor.js','caption-timeline.js']:
   code=(root/name).read_text()
   if name=='studio.js':code=code.replace('const MB = import("./media.mjs");','const MB = Promise.resolve({});').replace('document.fonts.load("54px " + name)','Promise.resolve()')
   page.add_script_tag(content=code)
  modal=page.locator('#taskProgressDialog');bar=page.locator('#taskProgressBar');cancel=page.locator('#taskProgressCancel');msg=page.locator('#taskProgressMessage')
  page.evaluate("window.task=taskProgress.begin('Main clip','Requesting clip…')")
  assert modal.is_visible() and not bar.get_attribute('value') and cancel.is_hidden(); assert modal.bounding_box()['width'] <= viewport['width']-20
  page.evaluate("task.update('Downloading',5,10)");assert bar.get_attribute('value')=='5' and bar.get_attribute('max')=='10'
  page.evaluate("window.child=taskProgress.begin('Audio','Decoding…')");assert 'Decoding' in msg.inner_text() and bar.get_attribute('value') is None
  page.evaluate('child.end()');assert 'Downloading' in msg.inner_text() and bar.get_attribute('value')=='5'
  page.evaluate('task.end()');assert modal.is_hidden()
  # Streams report actual received bytes, and cancel during the read.
  page.evaluate('''()=>{window.abortCtl=new AbortController();window.streamTask=taskProgress.begin('Stream','Waiting',{cancel:()=>abortCtl.abort()});window.stream=new ReadableStream({start(c){window.streamController=c;c.enqueue(new Uint8Array(1024));}});window.streamOutcome=taskProgress.blob(new Response(stream,{headers:{'content-length':'2048'}}),streamTask,'Receiving',4096,abortCtl.signal).then(()=> 'success',()=> 'cancelled').finally(()=>streamTask.end());}''')
  page.wait_for_function("document.getElementById('taskProgressBar').value===1024");assert cancel.is_visible();cancel.click();assert page.evaluate('streamOutcome')=='cancelled';assert modal.is_hidden()
  # Unknown content length stays indeterminate.
  page.evaluate('''()=>{window.unknown=taskProgress.begin('Unknown','Waiting');window.unknownStream=new ReadableStream({start(c){window.unknownController=c;c.enqueue(new Uint8Array(512));}});window.unknownOutcome=taskProgress.blob(new Response(unknownStream),unknown).finally(()=>unknown.end());}''')
  page.wait_for_function("document.getElementById('taskProgressMessage').textContent.startsWith('Downloading')");assert bar.get_attribute('value') is None
  page.evaluate('unknownController.close()');page.wait_for_function("!document.getElementById('taskProgressDialog').open")
  # Kick cancellation: mock network, verify actual request aborted, no load and cleared busy.
  page.evaluate('''()=>{window.calledLoad=0;load=async()=>{calledLoad++;return true};fetch=(url,opts)=>new Promise((resolve,reject)=>{opts.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true})});importKick('https://kick.com/clavicular?clip=clip_123',false,0,'gg');}''')
  # The exact Kick link validator accepts clip_ followed by sufficient characters; use standard clip URL if needed.
  if not modal.is_visible():
   page.evaluate("importKick('https://kick.com/clavicular/clips/clip_0123456789ABCDEF0123456789',false,0,'gg')")
  assert modal.is_visible(),page.locator('#kickStatus').text_content();cancel.click();page.wait_for_function('!kickBusy');assert page.evaluate('calledLoad===0');assert modal.is_hidden()
  assert not errors,errors
  page.close();print('Progress dialog, nested stages, actual byte count, cancel, unknown length and Kick import cancel passed:',viewport,flush=True)
 b.close()
