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
 page.evaluate('''()=>{const f=document.createElement('canvas');f.width=320;f.height=180;f.getContext('2d').fillRect(0,0,320,180);Object.assign(f,{duration:90,currentTime:0,videoWidth:320,videoHeight:180,readyState:4,paused:true,file:new File(['main'],'main.mp4'),play(){this.paused=false;return Promise.resolve()},pause(){this.paused=true}});media[0]=f;mode(false);$('begin').value=0;$('end').value=90;draw();}''')
 page.evaluate("media[0].currentTime=60;draw();$('splitAt').click();focusTimeline('main',1);$('deleteSegment').click();draw()")
 assert page.evaluate("editedDuration()===60 && +$('seek').max===60 && $('totalClock').textContent==='/ 1:00'"),page.evaluate("[editedDuration(),$('seek').max,$('totalClock').textContent]")
 page.evaluate("$('seek').value=40;$('seek').oninput()")
 assert page.evaluate("media[0].currentTime===40 && $('clock').textContent==='0:40' && formatTime(61)==='1:01'")
 page.evaluate("focusTimeline('main',0)")
 # Clicking unrelated toolbar or input clears the current selection.
 page.locator('#tab_headline').click();assert page.evaluate('selectedPiece===-1 && selectedLayer===null')
 page.locator('#headlineEmoji').click()
 for q,want in [('funny','😂'),('happy','😀'),('angry','😠')]:
  page.locator('#emojiSearch').fill(q);assert page.locator('#emojiGrid button').first.inner_text()==want,(q,page.locator('#emojiGrid button').first.inner_text())
 page.locator('#emojiClose').click()
 page.evaluate("tab('frame');focusTimeline('main',0)");page.locator('#jumpStart').click();assert page.evaluate('selectedLayer===null && selectedPiece===-1')
 page.evaluate("tab('publish')");page.wait_for_timeout(100)
 for name in ('TikTok','Instagram','YouTube'):
  page.locator('#publishTab'+name).click();page.locator('#socialFullscreen').click();assert page.locator('.socialFull').count()==1;assert page.locator('#socialDevice').is_visible();page.keyboard.press('Escape');assert page.locator('.socialFull').count()==0
 page.evaluate("tab('published')");assert page.locator('#publishedTabs button').count()==3
 if 'NStudio-Web' in str(root):assert page.locator('#publishedHosted').is_visible()
 else:
  page.evaluate('''()=>{bufferChannels=['tiktok','instagram','youtube'].map(x=>({id:x,service:x,name:x,org:'one'}));window.fetch=async(url,opts)=>new Response(JSON.stringify({rows:[{status:'sent',schedulingType:'automatic',text:'Example',channelId:JSON.parse(opts.body).channel,externalLink:'https://www.tiktok.com/@test/video/1'}],pageInfo:{hasNextPage:false}}));}''')
  page.locator('#publishedTabs button').nth(1).click();page.wait_for_function("$('bufferPosts').textContent.includes('Published (Buffer confirmed)')");assert page.locator('#bufferManageChannel').input_value()=='instagram';assert page.locator('#bufferPosts a').count()==1
 assert not errors,errors
 print('PASS edited duration, outside selection, emoji aliases, social full screen, published history',root,flush=True);b.close()
