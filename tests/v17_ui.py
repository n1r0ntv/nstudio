from pathlib import Path
from playwright.sync_api import sync_playwright
import re,sys
root=Path(sys.argv[1]);html=(root/'index.html').read_text();scripts=re.findall(r'<script src="([^"?]+)(?:\?[^\"]*)?"></script>',html);html=re.sub(r'<script src=".*?"></script>','',html);html=re.sub(r'<link rel="stylesheet" href="studio.css[^\"]*"\s*/?>','<style>'+ (root/'studio.css').read_text()+'</style>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);page=b.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 for name in scripts:
  code=(root/name).read_text()
  if name=='studio.js':code=code.replace('const MB = import("./media.mjs");','const MB = Promise.resolve({});').replace('document.fonts.load("54px " + name)','Promise.resolve()')
  page.add_script_tag(content=code)
 assert not errors,errors
 page.evaluate('''()=>{const f=document.createElement('canvas');f.width=320;f.height=180;f.getContext('2d').fillRect(0,0,320,180);Object.assign(f,{duration:90,currentTime:0,videoWidth:320,videoHeight:180,readyState:4,paused:true,file:new File(['main'],'main.mp4'),play(){this.paused=false;return Promise.resolve()},pause(){this.paused=true},load(){}});media[0]=f;mode(false);$('begin').value=0;$('end').value=90;draw();}''')
 page.evaluate("media[0].currentTime=30;draw();$('splitAt').click();focusTimeline('main',1);media[0].currentTime=40;draw();ensureSegment(selectedSpan()).view[2]=1.5;draw()")
 cv=page.locator('#cv');box=cv.bounding_box();page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2);page.mouse.wheel(0,-100);page.wait_for_timeout(100)
 assert page.evaluate("Math.abs(editForSpan(spanAtTime(40)).view[2]-1.55)<.001 && views[0][2]===1"),page.evaluate('segmentEdits')
 page.evaluate("tab('clipEdit');focusTimeline('main',1);$('clipZoom').value=2;$('clipZoom').oninput()")
 assert page.evaluate('editForSpan(spanAtTime(40)).view[2]===2')
 page.locator('#reset_clipEdit').click();assert page.evaluate('editForSpan(spanAtTime(40)).view[2]===1')
 page.evaluate("$('text').value='Headline';$('neon').checked=true;draw();selectLayer('cap');draw();document.activeElement.blur()")
 page.keyboard.press('Delete');assert page.evaluate("$('text').value==='' && $('neon').checked && media[0]!==null")
 page.evaluate("selectLayer('line');draw();document.activeElement.blur()")
 page.keyboard.press('Delete');assert page.evaluate("!$('neon').checked && media[0]!==null")
 page.evaluate("$('text').value='Keep me';$('cues').value='0 2 hello';$('cues').dispatchEvent(new Event('input'));tab('headline');draw()")
 page.locator('#reset_headline').click();assert page.evaluate("$('text').value==='' && $('cues').value==='0 2 hello'")
 page.evaluate("$('text').value='Keep edited';tab('publish');finish(new File(['mock'],'rendered.mp4',{type:'video/mp4'}));$('desc').value='Post text';$('bufferDate').value='2099-01-01T12:00';draw()")
 page.wait_for_timeout(150);page.locator('#reset_publish').click();page.wait_for_timeout(150)
 assert page.evaluate("!finishedFile && $('desc').value==='' && $('bufferDate').value==='' && media[0]!==null && $('text').value==='Keep edited' && !$('socialEmpty').hidden && $('socialCanvas').hidden && $('socialTime').textContent==='0:00 / 0:00'"),page.evaluate("[$('desc').value,$('socialEmpty').hidden,$('socialTime').textContent]")
 page.locator('#socialCurrent').click();assert page.evaluate("!$('socialCanvas').hidden")
 page.evaluate("tab('frame');focusTimeline('main',1);document.activeElement.blur()")
 page.keyboard.press('Delete');assert page.evaluate('editedDuration()===30 && media[0]!==null')
 page.evaluate("focusTimeline('main',0);document.activeElement.blur()")
 page.keyboard.press('Delete');assert page.evaluate("media[0]===null && editedDuration()===0 && $('text').value==='Keep edited' && selectedLayer===null")
 page.locator('#shortcuts').click();assert page.locator('#shortcutList .shortcutRow').count()>=35;page.locator('#doneShortcuts').click()
 assert not errors,errors
 print('PASS wheel zoom, segment inspector, section isolation, publish reset, overlay delete, last clip delete and shortcuts',root,flush=True);b.close()
