from pathlib import Path
from playwright.sync_api import sync_playwright
import re,sys,base64
root=Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parents[1]/"dist";html=(root/'index.html').read_text();scripts=re.findall(r'<script src="([^"?]+)(?:\?[^\"]*)?"></script>',html);html=re.sub(r'<script src=".*?"></script>','',html);html=re.sub(r'<link rel="stylesheet" href="studio.css[^\"]*"\s*/?>','<style>'+ (root/'studio.css').read_text()+'</style>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROMIUM_PATH') or __import__('shutil').which('chromium'),headless=True,args=['--no-sandbox']);page=b.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 for name in scripts:
  code=(root/name).read_text()
  if name=='studio.js':code=code.replace('const MB = import("./media.mjs");','const MB = Promise.resolve({});').replace('document.fonts.load("54px " + name)','Promise.resolve()')
  page.add_script_tag(content=code)
 page.evaluate("tab('publish')");page.wait_for_timeout(120);assert not errors,errors
 page.locator('#desc').fill('TikTok #love');page.locator('#publishTabInstagram').click();assert page.locator('#desc').input_value()=='';assert page.locator('#socialDevice').get_attribute('data-preview-platform')=='instagram';assert page.locator('#nativeDraftNote').count()==0;assert not page.locator('#trendLink').is_visible()
 page.locator('#desc').fill('IG #reels');page.locator('#publishTabYouTube').click();page.locator('#desc').fill('YT #shorts');assert page.locator('#socialShortTitle').is_visible();page.locator('#publishTabTikTok').click();assert page.locator('#desc').input_value()=='TikTok #love'
 page.locator('#publishTabInstagram').click();assert page.locator('#desc').input_value()=='IG #reels';page.locator('#publishTabYouTube').click();assert page.locator('#desc').input_value()=='YT #shorts'
 if 'NStudio-Web' not in str(root):
  page.evaluate("bufferChannels=['tiktok','instagram','youtube'].map(x=>({id:x,org:'one',service:x,name:x,displayName:x}));bufferRender()")
  page.locator('#publishAllPlatforms').click();assert page.locator('.bufferChannel:checked').count()==3
  assert page.locator('#publishSharedDescription').is_checked()
  page.locator('#desc').fill('Shared #love 🔥')
  for key in ('TikTok','Instagram','YouTube'):
   page.locator('#publishTab'+key).click();assert page.locator('#desc').input_value()=='Shared #love 🔥'
  assert page.evaluate("['tiktok','instagram','youtube'].every(k=>nstudioPublishDrafts.get(k).desc==='Shared #love 🔥')")
  page.locator('#publishSharedDescription').uncheck();page.locator('#publishTabTikTok').click();assert page.locator('#desc').input_value()=='TikTok #love'
  page.locator('#publishTabInstagram').click();assert page.locator('#desc').input_value()=='IG #reels'
  page.locator('#publishOnlyPlatform').click();assert page.locator('.bufferChannel:checked').count()==1;assert page.locator('.bufferChannel:checked').input_value()=='instagram'
  page.locator('#publishAllPlatforms').click();page.locator('#desc').fill('One post #love')
  assert page.evaluate("['tiktok','instagram','youtube'].every(k=>nstudioPublishDrafts.get(k).desc==='One post #love')")
  # Capture actual UI payload, mock only provider transfer and mutation.
  page.evaluate("""()=>{finish(new File(['mock'],'test.mp4',{type:'video/mp4'}));window.confirm=()=>true;window.sentPayload=null;const real=window.fetch;window.fetch=async(path,opts)=>{if(String(path).startsWith('/api/buffer/part?'))return new Response(JSON.stringify({id:'fake-asset'}));if(path==='/api/buffer/publish'){const payload=JSON.parse(opts.body);sentPayload=payload;return new Response(JSON.stringify(payload.channels.map(id=>({id,ok:true,post:'mock'}))),{headers:{'Content-Type':'application/json'}})}return real(path,opts)}}""")
  page.wait_for_function("$('socialFinished').getAttribute('aria-pressed')==='true'")
  page.locator('#publishAllPlatforms').click();page.locator('#desc').fill('One post #love')
  page.locator('#bufferSend').click();page.wait_for_function('sentPayload!==null && !bufferBusy');assert page.evaluate("sentPayload.mode==='shareNow' && sentPayload.channels.length===3 && Object.values(sentPayload.channelText).every(t=>t==='One post #love')")
  page.locator('#publishAllPlatforms').click();page.locator('#bufferMode').select_option('customScheduled');page.locator('#bufferDate').fill('2099-01-01T12:00');page.evaluate('sentPayload=null');page.locator('#bufferSend').click();page.wait_for_function('sentPayload!==null && !bufferBusy');assert page.evaluate("sentPayload.mode==='customScheduled' && !!sentPayload.dueAt && Object.values(sentPayload.channelText).every(t=>t==='One post #love')")
  assert page.locator('#bufferMode option').count()==2;assert page.locator('#nativeDraftOption').count()==0
 else:
  page.locator('#publishAllPlatforms').click();page.locator('#desc').fill('Same web text #love');page.locator('#publishTabTikTok').click();assert page.locator('#desc').input_value()=='Same web text #love';assert not page.locator('#bufferSend').is_visible()
 page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(100);assert page.evaluate('document.documentElement.scrollWidth<=390');assert not errors,errors
 print('PASS shared/independent descriptions, account selection, mock posting and scheduling, platform previews and mobile',root,flush=True);b.close()
