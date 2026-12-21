from pathlib import Path
from playwright.sync_api import sync_playwright
import re,sys
root=Path(sys.argv[1]);html=(root/'index.html').read_text();scripts=re.findall(r'<script src="([^"?]+)(?:\?[^\"]*)?"></script>',html);html=re.sub(r'<script src=".*?"></script>','',html);html=re.sub(r'<link rel="stylesheet" href="studio.css[^\"]*"\s*/?>','<style>'+ (root/'studio.css').read_text()+'</style>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);page=b.new_page(viewport={'width':393,'height':852},is_mobile=True,has_touch=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 for name in scripts:
  code=(root/name).read_text()
  if name=='studio.js':code=code.replace('const MB = import("./media.mjs");','const MB = Promise.resolve({});').replace('document.fonts.load("54px " + name)','Promise.resolve()')
  page.add_script_tag(content=code)
 assert not errors,errors
 for w,h in [(320,568),(375,667),(393,852),(430,932)]:
  page.set_viewport_size({'width':w,'height':h});page.wait_for_timeout(120)
  cv=page.locator('#cv').bounding_box();stage=page.locator('#stage').bounding_box(); dock=page.locator('#phoneDock').bounding_box(); tabs=page.locator('#tabs').bounding_box(); article=page.locator('article').bounding_box()
  print('phone',w,h,'canvas',cv,'dock',dock,flush=True)
  assert cv['height']>=h*.49,cv
  assert cv['width']<=w and abs(cv['width']/cv['height']-9/16)<.015,cv
  assert cv['y']>=stage['y']-1 and cv['y']+cv['height']<=stage['y']+stage['height']+1
  assert tabs['y']+tabs['height']<=h+1 and dock['width']<=w+1,(tabs,dock)
  assert page.locator('#tools').is_hidden() and page.locator('.timeline').is_visible()
  page.locator('#phonePicker').select_option('streamers'); assert page.locator('#streamers').is_visible() and page.locator('article').is_hidden()
  page.locator('#mobileEditorBack').click();assert page.locator('#cv').is_visible() and page.locator('#tools').is_hidden()
  page.locator('#phoneTracks').click();page.wait_for_timeout(100);assert page.locator('#timelineRuler').is_visible();assert page.locator('#cv').is_visible();page.locator('#phoneTracks').click()
  page.locator('#phonePanel').click();assert page.locator('#streamers').is_visible();page.locator('#mobileEditorBack').click();page.locator('#phonePicker').select_option('clipEdit');assert page.locator('#clipEdit').is_visible() and page.locator('#cv').is_visible();page.locator('#mobileEditorBack').click()
 page.screenshot(path='/tmp/ns21/'+root.parent.name+'-phone.png')
 page.set_viewport_size({'width':1440,'height':900});page.wait_for_timeout(150)
 assert page.locator('#tools').is_visible() and page.locator('#cv').is_visible()
 page.locator('#inspectorToggle').click();assert page.locator('#tools').is_hidden();page.locator('#inspectorToggle').click();assert page.locator('#tools').is_visible()
 page.locator('#railToggle').click();assert page.locator('#tabs').is_hidden();page.locator('#railToggle').click();assert page.locator('#tabs').is_visible()
 page.evaluate("tab('publish')");assert page.locator('#publish').is_visible();page.evaluate("tab('frame')")
 page.screenshot(path='/tmp/ns21/'+root.parent.name+'-desktop.png')
 assert not errors,errors
 print('PASS responsive layout, canvas aspect, tools navigation, timeline and desktop panels',root,flush=True);b.close()
