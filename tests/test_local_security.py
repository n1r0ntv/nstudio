import sys, unittest, threading, http.client, json
from pathlib import Path
from functools import partial
from unittest.mock import patch, Mock
from http.server import ThreadingHTTPServer
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import local_server as s
class LocalSecurity(unittest.TestCase):
 def test_opt_in_install(self):
  with patch.object(s,'_IMPORTER_READY',False), patch.object(s,'_FFMPEG',None), patch.object(s.subprocess,'run',return_value=Mock(returncode=1)) as run:
   with self.assertRaises(s.ImporterSetupRequired): s.downloader_env()
   self.assertEqual(run.call_count,1)
 def test_local_requests(self):
  server=ThreadingHTTPServer(('127.0.0.1',0),partial(s.Handler,directory=str(s.DIST)))
  t=threading.Thread(target=server.serve_forever,daemon=True);t.start();port=server.server_port;host=f'localhost:{port}'
  def req(method,path,headers,body=None):
   c=http.client.HTTPConnection('127.0.0.1',port,timeout=3)
   try:
    c.request(method,path,body=body,headers=headers);r=c.getresponse();r.read();return r.status,r.getheader('X-Frame-Options')
   finally:c.close()
  try:
   self.assertEqual(req('GET','/',{'Host':host}),(200,'DENY'))
   self.assertEqual(req('GET','/',{'Host':'evil.example'})[0],403)
   self.assertEqual(req('POST','/api/importer/setup',{'Host':host,'Origin':'https://evil.example'},'{}')[0],403)
   self.assertEqual(req('POST','/api/importer/setup',{'Host':host,'Origin':'http://'+host},'{}')[0],400)
   with patch.object(s,'downloader_env',return_value={}) as setup:
    self.assertEqual(req('POST','/api/importer/setup',{'Host':host,'Origin':'http://'+host,'Sec-Fetch-Site':'same-origin'},json.dumps({'consent':True}))[0],200)
    setup.assert_called_once_with(install=True,require_ffmpeg=True,update=False)
  finally: server.shutdown();server.server_close();t.join()
