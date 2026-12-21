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
 # Decode bundled licensed gameplay with the real browser decoder. No external calls.
 data=base64.b64encode((root/'loops/BXUA2FncVPI_00.mp4').read_bytes()).decode()
 page.evaluate("""data=>{window.sourceFile=new File([Uint8Array.from(atob(data),x=>x.charCodeAt(0))],'local.mp4',{type:'video/mp4'});}""",data)
 assert page.evaluate("currentGameTarget()===0")
 page.evaluate("""async()=>{await getGameplay(gameplayCatalog[0],false,sourceFile,{approved:true,target:0})}""")
 assert page.evaluate("media[0] instanceof HTMLVideoElement && !media[1] && levels()[0]===0 && currentGameTarget()===1"),page.locator('#gameStatus').text_content()
 page.evaluate("""async()=>{await getGameplay(gameplayCatalog[0],false,sourceFile,{approved:true,target:1})}""")
 assert page.evaluate("media[1] instanceof HTMLVideoElement && media[1].loop && levels()[1]===0 && split")
 page.evaluate("""async()=>{await getGameplay(gameplayCatalog[0],false,sourceFile,{approved:true,target:2})}""")
 assert page.evaluate("media[0]!==media[1] && media[0].file===media[1].file && media[0].src!==media[1].src && levels().every(x=>x===0)")
 # Exercise the streamer destination dialog and real local decode, with the provider fetch stubbed.
 page.evaluate("""()=>{recentKickFile=async()=>sourceFile;chooseKick('https://kick.com/example/clips/clip_test','Local test clip')}""")
 assert page.locator('#kickTargetBoth').is_visible()
 page.locator('#kickTargetBoth').click()
 page.wait_for_function("!kickBusy && media[0]?.file===sourceFile && ! $('kickTargetDialog').open && $('kickImportStatus').textContent.includes('both tracks')")
 assert page.evaluate("media[0]!==media[1] && media[0].file===media[1].file && levels()[0]>0 && levels()[1]===0")
 page.set_viewport_size({'width':390,'height':844});page.evaluate("tab('library')");assert page.locator('#gameTarget').is_visible();assert not errors,errors
 print('Real bundled MP4 decode, gameplay Main/Secondary/Both, streamer Both dialog, audio defaults and mobile selector passed');b.close()
