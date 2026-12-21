from pathlib import Path
from playwright.sync_api import sync_playwright
import re,sys
root=Path(sys.argv[1]);html=(root/'index.html').read_text();scripts=re.findall(r'<script src="([^"?]+)(?:\?[^\"]*)?"></script>',html);html=re.sub(r'<script src=".*?"></script>','',html);html=re.sub(r'<link rel="stylesheet" href="studio.css[^\"]*"\s*/?>','<style>'+ (root/'studio.css').read_text()+'</style>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);page=b.new_page(viewport={'width':393,'height':852},has_touch=True,is_mobile=True,device_scale_factor=2);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 for name in scripts:
  code=(root/name).read_text()
  if name=='studio.js':code=code.replace('const MB = import("./media.mjs");','const MB = Promise.resolve({});').replace('document.fonts.load("54px " + name)','Promise.resolve()')
  page.add_script_tag(content=code)
 assert not errors,errors
 page.evaluate('''()=>{function fake(){const f=document.createElement('canvas');f.width=320;f.height=180;f.getContext('2d').fillRect(0,0,320,180);Object.assign(f,{duration:90,currentTime:0,videoWidth:320,videoHeight:180,readyState:4,paused:true,file:new File(['main'],'main.mp4'),play(){this.paused=false;return Promise.resolve()},pause(){this.paused=true},load(){}});return f;}media[0]=fake();media[1]=fake();mode(true);$('begin').value=0;$('end').value=90;draw();media[0].currentTime=30;draw();$('splitAt').click();focusTimeline('main',1);media[0].currentTime=40;ensureSegment(selectedSpan()).view[2]=1;draw();}''')
 page.locator('#cv').scroll_into_view_if_needed();page.wait_for_timeout(100)
 cdp=page.context.new_cdp_session(page);c=page.locator('#cv');box=c.bounding_box();print('box',box,flush=True)
 def touch(typ,points):
  cdp.send('Input.dispatchTouchEvent',{'type':typ,'touchPoints':[{'x':x,'y':y,'id':i} for i,x,y in points]});page.wait_for_timeout(50)
 def pinch(n,d1,d2,leave=False):
  x,y=page.evaluate('''n=>{const r=cv.getBoundingClientRect(),g=footageGeometry[n];return [r.left+r.width*g.cx/W,r.top+r.height*(g.clipY+g.clipH/2)/H]}''',n)
  touch('touchStart',[(1,x-d1,y)])
  touch('touchStart',[(1,x-d1,y),(2,x+d1,y)])
  assert page.evaluate('!!pinch'), page.evaluate('({pinch,fingers:[...fingers],selectedLayer,split,drag,footageGeometry})')
  touch('touchMove',[(1,x-d2,y),(2,x+d2,y)])
  if leave:
   touch('touchEnd',[(1,x-d2,y)]);touch('touchMove',[(1,x-d2,y+12)])
  touch('touchEnd',[])
  assert page.evaluate('!pinch && !pinchLocked && !fingers.size && !drag')
 pinch(0,12,24,True)
 assert page.evaluate('Math.abs(editForSpan(spanAtTime(40)).view[2]-2)<.05 && views[0][2]===1 && views[1][2]===1 && selectedPiece===1 && Math.abs(+$("zoom").value-2)<.051')
 page.evaluate("$('trimUndo').click()");assert page.evaluate('editForSpan(spanAtTime(40)).view[2]===1')
 page.evaluate("$('trimRedo').click()");assert page.evaluate('editForSpan(spanAtTime(40)).view[2]===2')
 page.evaluate('media[0].currentTime=40;draw()')
 pinch(0,24,12)
 assert page.evaluate('Math.abs(editForSpan(spanAtTime(40)).view[2]-1)<.05 && editForSpan(spanAtTime(10)).view[2]===1')
 page.evaluate("$('fit').checked=true;draw()")
 pinch(1,12,18)
 assert page.evaluate('Math.abs(views[1][2]-1.5)<.05 && Math.abs(editForSpan(spanAtTime(40)).view[2]-1)<.05 && selectedLayer===1 && $("fit").checked')
 assert page.evaluate('getComputedStyle(cv).touchAction==="none"')
 assert not errors,errors
 print('PASS touch pinch in/out, independent main split and secondary, no trailing drag, synchronized slider',root,flush=True);b.close()
