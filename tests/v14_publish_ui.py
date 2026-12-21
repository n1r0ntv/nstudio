from pathlib import Path
from playwright.sync_api import sync_playwright
import re,sys,base64
root=Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parents[1]/'dist';html=(root/'index.html').read_text();scripts=re.findall(r'<script src="([^"?]+)(?:\?[^\"]*)?"></script>',html);html=re.sub(r'<script src=".*?"></script>','',html);html=re.sub(r'<link rel="stylesheet" href="studio.css[^\"]*"\s*/?>','<style>'+ (root/'studio.css').read_text()+'</style>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=__import__('os').environ.get('CHROMIUM_PATH') or __import__('shutil').which('chromium'),headless=True,args=['--no-sandbox']);page=b.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 for name in scripts:
  code=(root/name).read_text()
  if name=='studio.js': code=code.replace('const MB = import("./media.mjs");','const MB = Promise.resolve({});').replace('document.fonts.load("54px " + name)','Promise.resolve()')
  page.add_script_tag(content=code)
 page.evaluate("tab('publish')");page.wait_for_timeout(150)
 assert not page.locator('#stage').is_visible();assert page.locator('#socialDevice').is_visible();assert page.locator('#socialEmpty').is_visible();assert page.locator('#socialPlay').is_disabled()
 assert page.evaluate("document.querySelector('main').classList.contains('publishingWorkspace')")
 assert page.locator('#socialPreview').bounding_box()['x']>page.locator('#publishComposer').bounding_box()['x']
 page.locator('#desc').fill('Great goal 🔥 #football');assert page.locator('#socialDescription').inner_text()=='Great goal 🔥 #football'
 for platform in ['instagram','youtube','tiktok']:
  page.locator('#socialPreviewPlatform').select_option(platform)
  assert page.locator('#socialDevice').get_attribute('data-preview-platform')==platform
  assert page.locator('#socialRail svg').count()==5
 page.locator('#socialSafe').check();assert page.locator('#socialSafeBounds').is_visible()
 page.locator('#socialSafe').uncheck();assert not page.locator('#socialSafeBounds').is_visible()
 # Decode actual bundled media in Chromium, using the normal editor importer.
 video=next((root/'loops').glob('*.mp4'));data=base64.b64encode(video.read_bytes()).decode()
 result=page.evaluate('''async (data)=>{const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));window.testFile=new File([bytes],'test.mp4',{type:'video/mp4'});mode(false);$('mark').checked=false;return await load(0,testFile,'test.mp4')}''',data)
 assert result, page.locator('#msg').inner_text()
 page.evaluate("tab('publish');$('mark').checked=false;draw()")
 page.wait_for_timeout(250);assert page.locator('#socialCanvas').is_visible();assert page.evaluate("media[0].readyState>=2")
 assert page.evaluate("()=>{const a=$('socialCanvas').getContext('2d').getImageData(0,0,W,H).data;return a.some((v,i)=>i%4!==3&&v>30)}")
 page.locator('#socialPlay').click();page.wait_for_timeout(600);assert page.evaluate('media[0].currentTime>0.1&&!media[0].paused')
 page.locator('#socialPlay').click();assert page.evaluate('media[0].paused');page.locator('#socialMute').click();assert page.evaluate('monitorMuted');page.locator('#socialMute').click();assert not page.evaluate('monitorMuted')
 # Verify finished-video handling without doing a full encode.
 page.evaluate('finish(testFile)');page.wait_for_function("$('finalVideo').readyState>=2 && $('socialFinished').getAttribute('aria-pressed')==='true'");assert page.locator('#finalVideo').is_visible();assert page.locator('#socialFinished').get_attribute('aria-pressed')=='true'
 page.locator('#socialPlay').click();page.wait_for_timeout(500);assert page.evaluate("$('finalVideo').currentTime>0.1&&!$('finalVideo').paused")
 page.locator('#socialCurrent').click();assert page.evaluate("$('finalVideo').paused");assert page.locator('#socialCanvas').is_visible()
 # Check use-current rendering keeps user-entered text/destinations; mocked export only.
 page.locator('#desc').fill('Ready to post #football');page.evaluate("()=>{$('save').onclick=async()=>finish(new File([testFile],'rendered.mp4',{type:'video/mp4'}),true)}")
 page.locator('#publishUseCurrent').click();page.wait_for_function("finishedFile?.name==='rendered.mp4'");page.wait_for_timeout(300);assert page.locator('#desc').input_value()=='Ready to post #football';assert page.locator('#socialFinished').get_attribute('aria-pressed')=='true'
 if 'NStudio-Web' not in str(root):
  page.evaluate("bufferChannels=[{id:'abc',service:'tiktok',name:'testaccount',displayName:'Test account'}];bufferRender()")
  page.locator('.bufferChannel').check();page.wait_for_timeout(150);assert page.locator('#socialUsername').inner_text()=='@testaccount';assert page.locator('#bufferSend').is_enabled()
  page.locator('#bufferMode').select_option('customScheduled');assert page.locator('#bufferDateBox').is_visible()
 else:
  assert page.locator('#publishHostedNote').is_visible();assert not page.locator('#bufferSend').is_visible();assert page.locator('#manualPublish').is_visible()
 page.locator('#socialPreviewPlatform').select_option('instagram');page.evaluate("$('tools').scrollTop=0");page.wait_for_timeout(150);pass
 page.set_viewport_size({'width':390,'height':844});page.evaluate("$('tools').scrollTop=0");page.wait_for_timeout(250)
 assert page.evaluate('document.documentElement.scrollWidth<=390');assert page.locator('#socialDevice').bounding_box()['width']<=390
 pass
 page.locator('#publishBack').click();assert page.locator('#stage').is_visible();assert page.evaluate("$('finalVideo').paused&&media[0].paused")
 assert not errors,errors
 print('PASS: real decoded edit and MP4 playback, three simulated feeds, live text, safe zones, monitor mute, export handoff (mocked encoder), mobile layout, exit pauses, publishing state',root,flush=True)
 b.close()
