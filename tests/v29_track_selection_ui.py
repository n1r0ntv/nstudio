from pathlib import Path
from playwright.sync_api import sync_playwright
import re,sys,base64
root=Path(sys.argv[1]);mobile='Web' in str(root);html=(root/'index.html').read_text();scripts=re.findall(r'<script src="([^"?]+)(?:\?[^\"]*)?">\s*</script>',html);html=re.sub(r'<script src=".*?"></script>','',html);html=re.sub(r'<link rel="stylesheet" href="studio.css[^\"]*"\s*/?>','<style>'+ (root/'studio.css').read_text()+'</style>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);page=b.new_page(viewport={'width':393 if mobile else 1440,'height':852 if mobile else 900},has_touch=mobile,is_mobile=mobile);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 for name in scripts:
  code=(root/name).read_text()
  if name=='studio.js':code=code.replace('const MB = import("./media.mjs");','const MB = Promise.resolve({});').replace('document.fonts.load("54px " + name)','Promise.resolve()')
  page.add_script_tag(content=code)
 assert not errors,errors
 data=base64.b64encode((root/'loops/BXUA2FncVPI_00.mp4').read_bytes()).decode()
 page.evaluate('''async data=>{window.videoFixture=new File([Uint8Array.from(atob(data),x=>x.charCodeAt(0))],'fixture.mp4',{type:'video/mp4'});if(!await load(0,videoFixture,'Main fixture'))throw Error('main load');if(!await load(1,videoFixture,'Secondary fixture'))throw Error('secondary load');window.mainOriginal=media[0];window.secondaryOriginal=media[1];views[1][2]=1.15;mode(true);tab('clipEdit');$('clean').checked=false;clearSelection();draw();}''',data)
 page.wait_for_function('media.every(m=>m?.readyState>=2)')
 def tap_clip(n):
  page.locator('#cv').scroll_into_view_if_needed();page.wait_for_timeout(60)
  x,y=page.evaluate('''n=>{const r=cv.getBoundingClientRect(),g=footageGeometry[n];return [r.left+r.width*.5,r.top+r.height*(g.clipY+g.clipH*.5)/H]}''',n)
  (page.touchscreen.tap if mobile else page.mouse.click)(x,y)
  assert page.evaluate(f'selectedLayer==={n} && selectedSecondary==={str(n==1).lower()}'),page.evaluate('({selectedLayer,selectedSecondary,selectedPiece,drag})')
  assert page.evaluate(f'''()=>{{const r=selectionRect({n}),s=W/cv.getBoundingClientRect().width,x=Math.round(r[0]+Math.max(3,s*2.5)/2+1),y=Math.round(r[1]+r[3]/2);const pixel=previewContext.getImageData(x,y,1,1).data;return pixel[0]<120&&pixel[1]>100&&pixel[2]>220}}'''), 'blue selection outline missing'
  assert page.evaluate("$('bottomTrack').classList.contains('selected')" if n else "$('mainTrack').querySelector('.segment.selected')!==null")
 tap_clip(0);tap_clip(1);tap_clip(0)
 page.evaluate("$('play').click()")
 page.wait_for_function('!media[0].paused && !media[1].paused && media[0].currentTime>.12')
 tap_clip(1);tap_clip(0)
 page.evaluate("$('play').click()")
 page.wait_for_function('media[0].paused && media[1].paused && $("play").textContent==="Play"')
 tap_clip(0)
 # Delete while playing as well; the current main must be the only removed media.
 page.evaluate("$('play').click()")
 page.wait_for_function('!media[0].paused && !media[1].paused')
 tap_clip(0)
 page.evaluate("$('previewDelete').click()")
 page.wait_for_function('!media[0] && media[1]===secondaryOriginal && media[1].paused')
 assert page.evaluate('''media[1]===secondaryOriginal && views[1][2]===1.15 && !media[1].loop && previewDuration()>0 && +$('seek').max===media[1].duration && $('bottomTrack').style.width==='100%' && $('mainTrack').children.length===0 && $('mainTrack').style.width==='0%' && $('play').textContent==='Play' ''')
 tap_clip(1)
 page.evaluate("$('seek').value=2;$('seek').oninput()")
 page.wait_for_function('Math.abs(media[1].currentTime-2)<.1 && !media[1].seeking')
 page.evaluate("$('play').click()")
 page.wait_for_function('!media[1].paused && media[1].currentTime>2.15 && $("play").textContent==="Pause"')
 page.evaluate("$('play').click()")
 page.wait_for_function('media[1].paused && $("play").textContent==="Play"')
 # Verify seeking still works via timeline on both platforms.
 page.evaluate("$('jumpStart').click()")
 page.wait_for_function('media[1].currentTime<.05 && !media[1].seeking')
 if mobile:
  # Actual touch gesture test uses the v28 scroll implementation, with secondary only.
  page.evaluate("document.querySelector('main').dataset.phone='tracks';draw()")
  page.wait_for_timeout(100)
  page.evaluate('''()=>{const e=$('timelineTracks').querySelector('.trackBody'),b=e.getBoundingClientRect(),x=b.left+Math.min(160,b.width*.4),y=b.top+b.height/2;const send=(type,x)=>e.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'touch',pointerId:91,isPrimary:true,clientX:x,clientY:y}));send('pointerdown',x);send('pointermove',x-80);send('pointerup',x-80);}''')
  page.wait_for_function('media[1].currentTime>.1')
 # Load another main, then delete secondary, preserving main identity, timeline and playback.
 page.evaluate("load(0,videoFixture,'Replacement main')")
 page.wait_for_function('media[0] && media[0]!==mainOriginal && media[1]===secondaryOriginal && media[1].loop')
 page.evaluate("tab('clipEdit');clearSelection();draw()")
 tap_clip(1)
 page.evaluate("window.replacementMain=media[0];$('previewDelete').click()")
 assert page.evaluate("media[0]===replacementMain && !media[1] && $('bottomTrack').style.width==='0%' && $('mainTrack').children.length===1")
 page.evaluate("$('play').click()")
 page.wait_for_function('!media[0].paused && media[0].currentTime>.12')
 page.evaluate("$('play').click()")
 page.wait_for_function('media[0].paused && $("play").textContent==="Play"')
 assert not errors,errors
 print('PASS',root,'real video selection/blue outline, independent track deletion, playback and pause, secondary-only seek and timeline, main replacement'+(', mobile swipe' if mobile else ''),flush=True)
 b.close()
