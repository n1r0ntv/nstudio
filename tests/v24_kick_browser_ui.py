"""Real editor browser controls against deterministic simulated provider; no live requests."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import base64,re,sys
root=Path(sys.argv[1]);html=(root/'index.html').read_text();scripts=re.findall(r'<script src="([^"?]+)(?:\?[^\"]*)?"></script>',html)
html=re.sub(r'<script src=".*?"></script>','',html);html=re.sub(r'<link rel="stylesheet" href="studio.css[^\"]*"\s*/?>','<style>'+(root/'studio.css').read_text()+'</style>',html)
web='NStudio-Web' in str(root);width=int(sys.argv[2]) if len(sys.argv)>2 else (393 if web else 1440)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);page=b.new_page(viewport={'width':width,'height':852 if width<761 else 900},is_mobile=width<761,has_touch=width<761);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 page.evaluate('''()=>{window.kickMock={calls:[]};const orig=fetch;window.fetch=async (url,opts)=>{if(typeof url!=="string"||!/^https:\\/\\/(web\\.)?kick\\.com\\/api\\//.test(url))return orig(url,opts);const u=new URL(url);kickMock.calls.push(url);if(!u.pathname.endsWith('/clips'))return Response.json({id:123,user:{username:'xQc'}});const q=u.searchParams;if(!q.has('cursor'))return Response.json({data:{clips:Array.from({length:12},(_,i)=>({id:'clip_'+i,title:i===0?'Unique test clip':'Clip '+i,created_at:new Date(Date.now()-(12-i)*60000).toISOString(),views_count:100-i,duration:98+i,category:{name:'Just Chatting'},channel:{slug:'xqc'},privacy:'public'})),cursor:null}});throw Error('Unexpected cursor')}}''')
 for name in scripts:
  code=(root/name).read_text()
  if name=='studio.js':code=code.replace('const MB = import("./media.mjs");','const MB = Promise.resolve({});').replace('document.fonts.load("54px " + name)','Promise.resolve()')
  page.add_script_tag(content=code)
 if not web:page.evaluate('()=>{localImportFetch=async()=>{throw Error("offline")}}')
 page.evaluate('''()=>{tab('streamers');document.getElementById('kickSlug').value='xqc';document.getElementById('kickRefresh').click()}''');page.wait_for_function('!kickFeedBusy',timeout=12000)
 page.wait_for_timeout(250)
 assert page.locator('#kickCards .streamClip').count()==12,page.locator('#kickStatus').inner_text()
 assert page.locator('#kickSort').is_visible() and page.locator('#kickPeriod').is_visible()
 assert page.locator('#kickCards .streamClip').first.get_attribute('data-clip-url').endswith('clip_11')
 assert page.locator('#kickCards .streamClip').first.locator('.streamCategory').inner_text()=='Just Chatting'
 assert page.locator('#kickCards .streamClip').first.locator('.streamDuration').inner_text()=='1:49'
 assert '89' in page.locator('#kickCards .streamClip').first.locator('.streamViews').inner_text()
 print('layout',width,page.locator('#kickCards').evaluate('(e)=>({width:e.clientWidth,cols:getComputedStyle(e).gridTemplateColumns})'),flush=True)
 cols=page.locator('#kickCards').evaluate('(e)=>getComputedStyle(e).gridTemplateColumns.split(" ").length')
 assert cols>=(4 if width>=1440 else 2 if 350<width<761 else 1)
 page.locator('#kickSort').select_option('view');page.wait_for_function('!kickFeedBusy');assert page.locator('#kickCards .streamClip').first.get_attribute('data-clip-url').endswith('clip_0')
 page.locator('#kickPeriod').select_option('week');page.wait_for_function('!kickFeedBusy');assert 'time=week' in page.evaluate('kickMock.calls.at(-1)')
 page.locator('#kickClipSearch').fill('Unique test');assert page.locator('#kickCards .streamClip:visible').count()==1;page.locator('#kickClipSearch').fill('');assert page.locator('#kickCards .streamClip:visible').count()==12
 page.locator('#kickCards .streamMenu summary').first.click();assert page.locator('#kickCards .streamMenu[open]').count()==1
 page.locator('#kickCards .streamMenu[open]').get_by_text('Open on Kick').get_attribute('href')
 page.locator('#kickClipSearch').click();assert page.locator('#kickCards .streamMenu[open]').count()==0
 # Use actual bundled video bytes, mocking only the transfer from provider.
 f=next((root/'loops').rglob('*.mp4'));payload=base64.b64encode(f.read_bytes()).decode()
 page.evaluate('''(data)=>{recentKickFile=async()=>new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'test.mp4',{type:'video/mp4'});window.preWatchMain=media[0];}''',payload)
 page.locator('#kickCards .streamActions button').nth(2).click();page.wait_for_selector('.kickWatchDialog[open]',timeout=10000)
 page.wait_for_function('document.querySelector(".kickWatchDialog video").readyState>=1',timeout=10000)
 assert page.evaluate('media[0]===preWatchMain');page.locator('.kickWatchDialog').get_by_text('Close',exact=True).click();page.wait_for_function('!document.querySelector(".kickWatchDialog")')
 # Check target selector still opens from the card without changing media.
 page.locator('#kickCards .streamActions button').first.click();assert page.locator('#kickTargetDialog').is_visible();page.evaluate('()=>document.getElementById("kickTargetDialog").close("cancel")')
 page.locator('.kickBrowserHeader').get_by_text('Back to editor').click();page.wait_for_timeout(100);assert page.locator('#streamers').is_hidden();assert not page.evaluate('document.querySelector("main").classList.contains("kickBrowsing")')
 assert not errors,errors
 print('PASS',root,width,'visible filters, sort, period, search, menu, real MP4 metadata playback, destination and editor return',flush=True);b.close()
