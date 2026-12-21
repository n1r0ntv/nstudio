from pathlib import Path
from playwright.sync_api import sync_playwright
import base64,re,sys
root=Path(sys.argv[1]);web='NStudio-Web' in str(root); width=393 if web else 1440
html=(root/'index.html').read_text(); scripts=re.findall(r'<script src="([^"?]+)(?:\?[^\"]*)?"></script>',html)
html=re.sub(r'<script src=".*?"></script>','',html);html=re.sub(r'<link rel="stylesheet" href="studio.css[^\"]*"\s*/?>','<style>'+(root/'studio.css').read_text()+'</style>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);page=b.new_page(viewport={'width':width,'height':852 if web else 900},is_mobile=web,has_touch=web);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 for name in scripts:
  code=(root/name).read_text()
  if name=='studio.js':code=code.replace('const MB = import("./media.mjs");','const MB = Promise.resolve({});').replace('document.fonts.load("54px " + name)','Promise.resolve()')
  page.add_script_tag(content=code)
 source=(root/'loops/BXUA2FncVPI_00.mp4').read_bytes();payload=base64.b64encode(source).decode()
 page.evaluate('''async(data)=>{window.sourceFile=new File([Uint8Array.from(atob(data),x=>x.charCodeAt(0))],'test-main.mp4',{type:'video/mp4'});await load(0,sourceFile,'Original main');window.beforeMain=media[0];window.beforeSerial=loadSerial[0];tab('library');$('gameFilter').value='FC27';renderGameplay();}''',payload)
 page.locator('#gameTarget').select_option('1');page.on('dialog',lambda d:d.accept())
 assert page.locator('#gameCards .gameCard').count()==5
 if not web:
  page.evaluate('''data=>{const bytes=Uint8Array.from(atob(data),x=>x.charCodeAt(0));window.gameRequest=null;localImportFetch=async(url,opts)=>{window.gameRequest={url,options:JSON.parse(opts.body)};return new Response(bytes,{headers:{'Content-Type':'video/mp4','Content-Length':String(bytes.length)}})}}''',payload)
  page.locator('#gameLength').count() # length selector is generated without an id
  page.locator('#gameCards .gameCard').first.get_by_role('button',name='Add to preview').click();page.wait_for_function('!gameLoading && media[1]?.readyState>=1',timeout=40000)
  assert page.evaluate('gameRequest.options.quick===true && gameRequest.url.endsWith("/twMclBCv_gY")')
 else:
  page.locator('#gameCards .gameCard').first.get_by_role('button',name='Add to preview').click()
  page.wait_for_selector('dialog[open] input[type=file]',state='attached')
  page.locator('dialog[open] input[type=file]').set_input_files({'name':'permitted-fc27-test.mp4','mimeType':'video/mp4','buffer':source})
  page.wait_for_function('!gameLoading && media[1]?.readyState>=1',timeout=40000)
 assert page.evaluate('media[0]===beforeMain && loadSerial[0]===beforeSerial && media[1]!==media[0] && selectedLayer===1 && split && levels()[1]===0'), page.locator('#gameStatus').inner_text()
 assert not errors,errors
 print('PASS', 'Web' if web else 'PC','FC27 import route with fixture MP4, selected Secondary, original Main retained; live FC27 media not tested',flush=True);b.close()
