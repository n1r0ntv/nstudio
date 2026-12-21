import sys, unittest, json
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import integrations as x
class TestIntegrations(unittest.TestCase):
 def setUp(self): x.STATE.update(key='',channels={},asset=None)
 def test_buffer_workflow(self):
  channels=[{'id':'a','name':'n1','service':'instagram'},{'id':'b','name':'n1','service':'youtube'},{'id':'c','name':'n1','service':'tiktok'}]
  with patch.object(x,'graphql',side_effect=[{'account':{'organizations':[{'id':'org'}]}},{'channels':channels}]) as q:
   self.assertEqual(len(x.connect('test-key-123')),3)
  with patch.object(x,'request_json',return_value={'id':'asset','type':'video','status':'ready'}):
   x.upload_video(b'\x00\x00\x00\x18ftyp'+b'a'*40,'org')
  with patch.object(x,'graphql',side_effect=[{'createPost':{'post':{'id':'p1'}}},{'createPost':{'post':{'id':'p2'}}},{'createPost':{'message':'rejected'}}]) as q:
   results=x.publish({'assetId':'asset','channels':['a','b','c'],'mode':'shareNow','title':'Example'})
   self.assertEqual([r['ok'] for r in results],[True,True,False])
   self.assertEqual(q.call_args_list[0].args[1]['input']['metadata']['instagram']['type'],'reel')
   self.assertFalse(q.call_args_list[0].args[1]['input']['saveToDraft'])
   self.assertEqual(q.call_args_list[1].args[1]['input']['metadata']['youtube']['type'],'short')
  with self.assertRaises(ValueError): x.publish({'assetId':'asset','channels':['a','a'],'mode':'shareNow'})
 def test_queue_and_edit(self):
  x.STATE.update(key='test-key-123',channels={'a':{'org':'org','service':'instagram'}})
  post={'id':'p1','channelId':'a','status':'scheduled','text':'original','dueAt':'2099-01-01T12:00:00Z'}
  with patch.object(x,'graphql',return_value={'posts':{'edges':[{'node':post}], 'pageInfo':{'hasNextPage':False,'endCursor':None}}}) as q:
   self.assertEqual(x.list_posts({'channel':'a','status':'scheduled'})['rows'],[post]);self.assertIn('status:[scheduled]',q.call_args.args[0])
  with patch.object(x,'graphql',side_effect=[{'post':post},{'editPost':{'post':post}}]) as q:
   x.edit_post({'channel':'a','id':'p1','mode':'customScheduled','dueAt':'2099-01-02T12:00:00Z','text':'updated'})
   self.assertIn('post(input:{id:',q.call_args_list[0].args[0]);item=q.call_args_list[1].args[1]['input'];self.assertEqual(item['mode'],'customScheduled');self.assertEqual(item['text'],'updated')
  with patch.object(x,'graphql',return_value={'post':{**post,'channelId':'different'}}) as q:
   with self.assertRaises(ValueError):x.edit_post({'channel':'a','id':'p1','mode':'shareNow'})
   self.assertEqual(q.call_count,1)
  with patch.object(x,'graphql',return_value={'post':post}):
   with self.assertRaises(ValueError):x.edit_post({'channel':'a','id':'p1','mode':'customScheduled','dueAt':'2000-01-01T12:00:00Z'})
 def test_platform_options(self):
  x.STATE.update(key='test-key-123',channels={'a':{'org':'org','service':'instagram'}},asset={'id':'asset','org':'org'})
  with patch.object(x,'graphql',return_value={'createPost':{'post':{'id':'post'}}}) as q:
   result=x.publish({'assetId':'asset','channels':['a'],'mode':'shareNow','text':'shared','channelText':{'a':'custom'},'thumbnailOffset':1000,'shareToFeed':False,'firstComment':'first'})
   self.assertTrue(result[0]['ok']);item=q.call_args.args[1]['input'];self.assertEqual(item['text'],'custom');self.assertEqual(item['assets'][0]['video']['metadata']['thumbnailOffset'],1000);self.assertEqual(item['metadata']['instagram']['firstComment'],'first');self.assertFalse(item['metadata']['instagram']['shouldShareToFeed'])
 def test_kick_feed(self):
  rows={'entries':[{'url':'https://kick.com/clavicular/clips/clip_123','title':'test','duration':25},{'url':'https://example.com/evil'}]}
  with patch.object(x.subprocess,'run') as run:
   run.return_value.returncode=0;run.return_value.stdout=json.dumps(rows).encode()
   self.assertEqual(len(x.kick_feed('clavicular','date',{})),1)
   self.assertIn('sort=date',run.call_args.args[0][-1])
  with self.assertRaises(ValueError):x.kick_feed('https://evil','date',{})
  with self.assertRaises(ValueError):x.kick_import('https://evil',{},Path('x'))
 def test_kick_many_clips(self):
  rows={'entries':[{'id':f'clip_{i}','url':f'https://kick.com/clavicular?clip=clip_{i}','timestamp':i} for i in range(60)]+[{'id':'clip_60','url':'clip_60','timestamp':60},{'url':'https://kick.com/clavicular/clips/clip_60'},{'url':'https://kick.com/other/clips/clip_abc'}]}
  with patch.object(x.subprocess,'run') as run:
   run.return_value.returncode=0;run.return_value.stdout=json.dumps(rows).encode()
   clips=x.kick_feed('clavicular','date',{},'all',100)
   self.assertEqual(len(clips),61);self.assertEqual(clips[0]['url'],'https://kick.com/clavicular/clips/clip_60');self.assertIn('range=all',run.call_args.args[0][-1]);self.assertIn('100',run.call_args.args[0])
  self.assertIsNone(x.canonical_kick_clip('https://evil.example/clavicular?clip=clip_123'))
if __name__=='__main__':unittest.main()
