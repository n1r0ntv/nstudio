"""Run with Python and Playwright, from the project folder. Uses synthetic upload
bytes and mocks all provider calls. Never uses saved Windows credentials."""
import os, sys, threading, json
from functools import partial
from unittest.mock import patch
from playwright.sync_api import sync_playwright
sys.path.insert(0,os.getcwd())
sys.path.insert(0,os.getcwd()+'/tests')
import local_server as l
import integrations as x
from test_buffer_parts import response
channels={s:dict(name='stub',org='org',service=s,id=s) for s in ['instagram','youtube','tiktok']}
x.STATE.update(key='mock',channels=channels)
server=l.ThreadingHTTPServer(('127.0.0.1',0),partial(l.Handler,directory=str(l.DIST)))
threading.Thread(target=server.serve_forever,daemon=True).start()
start=response(201,{'Location':'/uploads/test'})
part=response(204,{'Upload-Offset':str(8*1024**2)})
finish=response(200,body={'type':'video','id':'ready-id','status':'ready'})
with patch.object(x.PROVIDER_OPENER,'open',side_effect=[start,part,finish]) as api, patch.object(x,'graphql',return_value={'createPost':{'post':{'id':'mock'}}}) as g, sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM'),headless=True)
 page=b.new_page()
 page.set_default_timeout(5000)
 page.route('**/*',lambda route:route.continue_() if route.request.url.startswith(('http://127.0.0.1:', 'blob:', 'data:')) else route.abort())
 page.on('pageerror',lambda err:print(str(err)))
 page.on('dialog',lambda d:d.accept())
 page.goto('http://127.0.0.1:%d/'%server.server_port)
 page.wait_for_function('bufferChannels.length===3')
 page.evaluate("""()=>{finish(new File(['ftyp',new Uint8Array(9*1024*1024)],'mock.mp4',{type:'video/mp4'}));for(const c of document.querySelectorAll('.bufferChannel')) c.click();$('desc').value='Hi #gaming';$('bufferTitle').value='Short custom title';$('bufferSend').click()}""")
 try:page.wait_for_function('!bufferBusy')
 finally: print(page.locator('#bufferPublishStatus').text_content(), page.locator('#bufferResults').text_content())
 assert g.call_count==3
 items=[c.args[1]['input'] for c in g.call_args_list]
 assert all(i['saveToDraft'] is False and i['mode']=='shareNow' and i['schedulingType']=='automatic' and i['text']=='Hi #gaming' for i in items)
 assert items[1]['metadata']['youtube']['title']=='Short custom title'
 assert not page.locator('.bufferChannel:checked').count()
 assert page.locator('#kickChoices option').count()>10
 print('passed')
 b.close()
server.shutdown()
