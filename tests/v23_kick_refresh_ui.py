"""Isolated Chromium test of real refresh UI against simulated modern Kick responses."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import re, sys
root=Path(sys.argv[1]); html=(root/'index.html').read_text(); scripts=re.findall(r'<script src="([^"?]+)(?:\?[^\"]*)?"></script>',html)
html=re.sub(r'<script src=".*?"></script>','',html); html=re.sub(r'<link rel="stylesheet" href="studio.css[^\"]*"\s*/?>','<style>'+(root/'studio.css').read_text()+'</style>',html)
web='NStudio-Web' in str(root)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);page=b.new_page(viewport={'width':393,'height':852} if web else {'width':1440,'height':900},is_mobile=web,has_touch=web);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 page.evaluate('''()=>{const original=window.fetch;window.kickMock={fresh:0,calls:[],fail:false};window.fetch=async (url,opts)=>{if(typeof url!=="string"||!/^https:\\/\\/(web\\.)?kick\\.com\\/api\\//.test(url))return original(url,opts);const u=new URL(url),m=window.kickMock;m.calls.push(url);if(m.fail)throw Error('offline');if(!u.pathname.endsWith('/clips'))return Response.json({id:123});if(u.hostname!=='web.kick.com')throw Error('unexpected legacy call');const q=u.searchParams;if(q.get('sort')!=='date')throw Error('unexpected order');if(!q.has('cursor'))return Response.json({data:{clips:[],cursor:'next'}});return Response.json({data:{clips:[1,3,2].map(i=>({id:'clip_'+(i+m.fresh),title:'Clip '+(i+m.fresh),created_at:new Date(1700000000000+(i+m.fresh)*1000).toISOString(),channel:{slug:'xqc'},privacy:'public'})),cursor:null}})}}''')
 for name in scripts:
  code=(root/name).read_text()
  if name=='studio.js':code=code.replace('const MB = import("./media.mjs");','const MB = Promise.resolve({});').replace('document.fonts.load("54px " + name)','Promise.resolve()')
  page.add_script_tag(content=code)
 if not web:page.evaluate('()=>{localImportFetch=async()=>{throw Error("offline")}}')
 page.evaluate('''()=>{tab('streamers');document.getElementById('kickSlug').value='xqc';document.getElementById('kickSort').value='date';document.getElementById('kickPeriod').value='all';document.getElementById('kickRefresh').click()}''');page.wait_for_function('!kickFeedBusy',timeout=10000)
 assert page.locator('#kickCards [data-clip-url]').count()==3,page.locator('#kickStatus').inner_text()
 assert page.locator('#kickCards [data-clip-url]').first.get_attribute('data-clip-url').endswith('clip_3')
 page.evaluate('()=>{kickMock.fresh=100;document.getElementById("kickRefresh").click()}');page.wait_for_function('!kickFeedBusy',timeout=10000)
 assert page.locator('#kickCards [data-clip-url]').first.get_attribute('data-clip-url').endswith('clip_103')
 assert 'Newest first' in page.locator('#kickStatus').inner_text()
 page.evaluate('()=>{kickMock.fail=true;document.getElementById("kickRefresh").click()}');page.wait_for_function('!kickFeedBusy',timeout=10000)
 assert 'not refreshed' in page.locator('#kickStatus').inner_text()
 assert page.locator('#kickCards [data-clip-url]').first.get_attribute('data-clip-url').endswith('clip_103')
 assert not errors,errors
 print('PASS',root,'Refresh button, newest-first replacement, stale indication',flush=True);b.close()
