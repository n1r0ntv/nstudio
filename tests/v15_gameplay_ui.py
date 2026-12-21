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
 page.evaluate('''()=>{window.gameRequests=[];window.testMedia={};const old=fetch;window.fetch=async(url,opts)=>{if(String(url).startsWith('loops/')){gameRequests.push([url,opts.credentials]);if(opts.credentials!=='same-origin')return new Response('unauthorized',{status:401});const bytes=Uint8Array.from(atob(testMedia[url]),c=>c.charCodeAt(0));return new Response(bytes,{headers:{'content-type':'video/mp4','content-length':String(bytes.length)}})}return old(url,opts)};window.confirm=()=>true;}''')
 for path in sorted((root/'loops').glob('*.mp4')):
  page.evaluate('([k,v])=>testMedia[k]=v',['loops/'+path.name,base64.b64encode(path.read_bytes()).decode()])
  result=page.evaluate('''async id=>{await getGameplay(gameplayCatalog.find(x=>x.id===id),false,null,{approved:true,target:0});return [media[0]?.readyState,media[0]?.file?.name,$('gameStatus').textContent]}''',path.stem)
  assert result[0]>=2 and result[1]==path.stem+'-loop.mp4',result
 assert page.evaluate("gameRequests.length===12&&gameRequests.every(x=>x[1]==='same-origin')")
 page.evaluate("async()=>{await getGameplay(gameplayCatalog.find(x=>gameLoops.has(x.id)),false,null,{approved:true,target:2});}")
 assert page.evaluate("media[0]!==media[1]&&media[0].file===media[1].file&&levels().every(x=>x===0)")
 page.evaluate("mode(false);$('middle').click();draw()")
 assert page.evaluate("blurEnabled&&Number(videoFx[0].clipBlur)===0")
 page.evaluate("$('blurBtn').click();draw()")
 assert page.evaluate("Number(videoFx[0].clipBlur)===50")
 assert not errors,errors
 print('PASS: all 12 bundled real MP4s imported with authenticated-request simulation, both tracks and Middle layout',root,flush=True);b.close()
