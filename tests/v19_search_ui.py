from pathlib import Path
from playwright.sync_api import sync_playwright
import re,sys
root=Path(sys.argv[1]); html=(root/'index.html').read_text(); scripts=re.findall(r'<script src="([^"?]+)(?:\?[^\"]*)?"></script>',html); html=re.sub(r'<script src=".*?"></script>','',html); html=re.sub(r'<link rel="stylesheet" href="studio.css[^\"]*"\s*/?>','<style>'+ (root/'studio.css').read_text()+'</style>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);page=b.new_page(viewport={'width':393,'height':650} if 'NStudio-Web' in str(root) else {'width':1440,'height':900},is_mobile='NStudio-Web' in str(root),has_touch=True,device_scale_factor=1);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html,wait_until='domcontentloaded')
 for name in scripts:
  code=(root/name).read_text()
  if name=='studio.js':code=code.replace('const MB = import("./media.mjs");','const MB = Promise.resolve({});').replace('document.fonts.load("54px " + name)','Promise.resolve()')
  page.add_script_tag(content=code)
 assert not errors,errors
 web='NStudio-Web' in str(root)
 if web: page.evaluate('''()=>{webKick.feed=async({slug})=>({json:async()=>[{url:'https://kick.com/'+slug+'/clips/clip_test',title:slug+' clip',timestamp:1,view_count:1}],more:false})}''')
 else: page.evaluate('''()=>{localImportFetch=async(url,opts)=>new Response(JSON.stringify([{url:'https://kick.com/'+JSON.parse(opts.body).slug+'/clips/clip_test',title:JSON.parse(opts.body).slug+' clip',timestamp:1,view_count:1}]))}''')
 page.evaluate("tab('streamers')")
 page.locator('#kickSlug').fill('Xq')
 assert page.locator('#kickSuggestionButtons button').first.inner_text()=='xQc'
 page.locator('#kickSuggestionButtons button').first.tap(); page.wait_for_function('!kickFeedBusy')
 assert 'xqc clip' in page.locator('#kickCards').inner_text()
 page.locator('#kickQuickPicks button[data-slug="asmongold"]').tap();page.wait_for_function('!kickFeedBusy');assert 'asmongold clip' in page.locator('#kickCards').inner_text()
 page.locator('#kickSlug').fill('@customchannel');page.locator('#kickSearch').tap();page.wait_for_function('!kickFeedBusy');assert 'customchannel clip' in page.locator('#kickCards').inner_text()
 page.locator('#kickAdd').tap();page.locator('#kickSlug').fill('custom');assert page.locator('#kickSuggestionButtons button').first.inner_text()=='customchannel'
 page.locator('#kickSlug').fill('bad name');assert page.locator('#kickSearch').is_disabled()
 if web:
  for width in [320,375,393,430]:
   page.set_viewport_size({'width':width,'height':650})
   page.evaluate("tab('streamers')")
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(width,page.evaluate('document.documentElement.scrollWidth'))
   assert page.locator('#mobileToolSelect option').count()==18
   assert page.locator('.timelineTracks').is_visible()
   stage=page.locator('#stage').bounding_box();canvas=page.locator('#cv').bounding_box();assert canvas['height']<=stage['height']+1 and canvas['y']>=stage['y']-1 and canvas['y']+canvas['height']<=stage['y']+stage['height']+1,(width,stage,canvas)
   assert page.locator('#kickSearch').bounding_box()['height']>=44
   page.locator('#mobileToolSelect').select_option('words');assert page.locator('#words').is_visible()
   page.locator('#mobileToolSelect').select_option('publish');assert page.locator('#publish').is_visible()
   page.locator('#mobileToolSelect').select_option('streamers');assert page.locator('#streamers').is_visible()
  page.locator('#kickSlug').fill('xq');page.locator('.kickSearchPanel').scroll_into_view_if_needed();page.screenshot(path='/tmp/ns19/mobile-search.png')
 assert not errors,errors
 print('PASS',root,'suggestions, quick picks, saved search, valid custom search, mobile tool access' if web else 'suggestions, quick picks, saved search, valid custom search',flush=True);b.close()
