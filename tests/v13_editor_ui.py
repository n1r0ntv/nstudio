from pathlib import Path
from playwright.sync_api import sync_playwright
import re,sys,base64
root=Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parents[1]/"dist";html=(root/'index.html').read_text();scripts=re.findall(r'<script src="([^"?]+)(?:\?[^\"]*)?"></script>',html);html=re.sub(r'<script src=".*?"></script>','',html);html=re.sub(r'<link rel="stylesheet" href="studio.css[^\"]*"\s*/?>','<style>'+ (root/'studio.css').read_text()+'</style>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);page=b.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 for name in scripts:
  code=(root/name).read_text()
  if name=='studio.js': code=code.replace('const MB = import("./media.mjs");','const MB = Promise.resolve({});').replace('document.fonts.load("54px " + name)','Promise.resolve()')
  page.add_script_tag(content=code)
 assert not errors,errors
 print('Loaded all scripts',root,flush=True)
 page.evaluate("tab('headline')")
 page.locator('#headlineEmoji').click();page.locator('#emojiSearch').fill('fire');assert page.locator('#emojiGrid button').count()>0;page.locator('#emojiGrid button').first.click();assert page.locator('#text').input_value()
 page.evaluate("$('cues').value='0 1.5 Great football goal';$('headlineSuggest').click()")
 assert 'football' in page.locator('#headlineSuggestions').inner_text()
 page.evaluate("tab('words');$('look').value='Colour + emoji';$('look').dispatchEvent(new Event('change'));$('cues').value='0 1.5 Great goal';$('visible').checked=true")
 assert page.evaluate('cueFrames(2).length===1');page.evaluate("()=>{const c=document.createElement('canvas');c.width=1080;c.height=1920;cueFrames(2)[0].paint(c.getContext('2d'),.5)}")
 page.evaluate("tab('publish')");page.locator('#desc').fill('Great goal #gam');page.locator('#desc').press('End');page.locator('#desc').press('Tab');assert '#gaming ' in page.locator('#desc').input_value();assert page.evaluate("postText().includes('#gaming') && !postText().includes('##')")
 assert page.evaluate("$('bufferMode').value==='shareNow'");assert page.evaluate("$('bufferMode').options.length===2")
 print('Emoji, transcript suggestions, custom caption render, inline hashtag completion, publish defaults passed',flush=True)
 # render real canvas pixels with synthetic video to verify foreground and backdrop independently
 page.evaluate('''()=>{const f=document.createElement('canvas');f.width=320;f.height=180;const q=f.getContext('2d');q.fillStyle='white';q.fillRect(0,0,320,180);q.fillStyle='black';q.fillRect(0,0,160,180);Object.assign(f,{duration:4,currentTime:0,videoWidth:320,videoHeight:180,readyState:4,paused:true,file:new File(['main'],'main.mp4'),play(){this.paused=false;return Promise.resolve()},pause(){this.paused=true}});media[0]=f;mode(false);setBlur(false);$('begin').value=0;$('end').value=4;$('mark').checked=false;$('neon').checked=false;$('visible').checked=false;$('text').value='';setCanvasRatio('9:16');draw();}''')
 page.evaluate("tab('frame');clearSelection();views[0]=[.5,.5,.2];videoFx[0].clipBlur=0;draw()")
 assert page.evaluate("!footageHit(0,W/2,30)&&footageHit(0,W/2,H/2)")
 assert page.evaluate("""()=>{const f=media[0],o=document.createElement('canvas');o.width=W;o.height=H;const c=o.getContext('2d');videoFx[0].clipBlur=0;paintOutput(c,[f,null],.5);const a=[...c.getImageData(W*.6,H*.5,1,1).data],b=[...c.getImageData(W*.6,30,1,1).data];videoFx[0].clipBlur=90;paintOutput(c,[f,null],.5);const a2=[...c.getImageData(W*.6,H*.5,1,1).data],b2=[...c.getImageData(W*.6,30,1,1).data];return a.every((v,i)=>v===a2[i])&&b2[0]>b[0]+20}""")
 page.evaluate("draw();focusTimeline('main',0)");pos=page.evaluate("()=>{const r=cv.getBoundingClientRect();return {x:r.left+r.width*.5,y:r.top+r.height*.04}}")
 page.mouse.click(pos['x'],pos['y']);assert page.evaluate('selectedLayer===null&&selectedPiece===-1');assert page.evaluate("()=>{const p=snapDragCenter(W/2+1,H/2+1);return p[0]===W/2&&p[1]===H/2&&alignmentGuides.x&&alignmentGuides.y===H/2}")
 print('Sharp foreground unchanged, blur changes empty background pixels, empty-space deselection and centre snapping passed',flush=True)
 page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(150);assert page.evaluate('document.documentElement.scrollWidth<=390')
 assert not errors,errors
 b.close()
