"""No real posts: verify separate platform text/options and automatic delivery."""
import sys,unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import integrations as x

class PlatformPublishing(unittest.TestCase):
    def test_per_platform_now_and_schedule(self):
        channels={k:{'org':'o','service':k} for k in ('tiktok','instagram','youtube')}
        for mode in ('shareNow','customScheduled'):
            with self.subTest(mode=mode), patch.dict(x.STATE,key='test-key',channels=channels,asset={'id':'a','org':'o'}), patch.object(x,'graphql',return_value={'createPost':{'post':{'id':'mock'}}}) as q:
                result=x.publish({'assetId':'a','mode':mode,'channels':list(channels),'dueAt':'2099-01-01T12:00:00Z','text':'not shared','channelText':{'tiktok':'TikTok #love','instagram':'IG #reels','youtube':''},'channelCover':{'tiktok':250,'instagram':500},'title':'My Short','firstComment':'IG only','shareToFeed':False,'madeForKids':True})
                self.assertTrue(all(r['ok'] for r in result))
                t,i,y=[c.args[1]['input'] for c in q.call_args_list]
                self.assertEqual([t['text'],i['text'],y['text']],['TikTok #love','IG #reels',''])
                self.assertEqual([t['assets'][0]['video']['metadata']['thumbnailOffset'],i['assets'][0]['video']['metadata']['thumbnailOffset']],[250,500])
                self.assertNotIn('metadata',y['assets'][0]['video'])
                self.assertEqual(i['metadata']['instagram']['firstComment'],'IG only')
                self.assertTrue(y['metadata']['youtube']['madeForKids'])
                self.assertTrue(all(not p['saveToDraft'] and p['schedulingType']=='automatic' and p['mode']==mode for p in (t,i,y)))
                self.assertTrue(all(('dueAt' in p)==(mode=='customScheduled') for p in (t,i,y)))
    def test_invalid_cover_not_consumed(self):
        with patch.dict(x.STATE,key='test-key',channels={'t':{'org':'o','service':'tiktok'}},asset={'id':'a','org':'o'}),patch.object(x,'graphql') as q:
            with self.assertRaises(ValueError):x.publish({'assetId':'a','mode':'shareNow','channels':['t'],'channelCover':{'t':-1}})
            q.assert_not_called();self.assertEqual(x.STATE['asset']['id'],'a')
