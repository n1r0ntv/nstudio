"""Provider calls mocked: never publish or cancel a real post."""
import unittest,sys
from unittest.mock import patch
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import integrations as x

class V17BufferTests(unittest.TestCase):
    def test_cancel_only_owned_scheduled(self):
        data={'channel':'a','id':'p1'}
        post={'id':'p1','channelId':'a','status':'scheduled'}
        with patch.dict(x.STATE,key='fake',channels={'a':{'org':'org','service':'tiktok'}}):
            with patch.object(x,'graphql',side_effect=[{'post':post},{'deletePost':{'id':'p1'}}]) as q:
                self.assertTrue(x.cancel_scheduled_post(data)['cancelled']);self.assertIn('deletePost',q.call_args.args[0]);self.assertEqual(q.call_count,2)
            for bad in ({**post,'status':'sent'},{**post,'status':'sending'},{**post,'channelId':'b'}):
                with patch.object(x,'graphql',return_value={'post':bad}) as q:
                    with self.assertRaises(ValueError):x.cancel_scheduled_post(data)
                    self.assertEqual(q.call_count,1)
    def test_metrics_owned_sent(self):
        data={'channel':'a','id':'p1'};post={'id':'p1','channelId':'a','status':'sent'}
        metric={'name':'Views','type':'views','unit':'count','value':123}
        with patch.dict(x.STATE,key='fake',channels={'a':{'org':'org','service':'tiktok'}}):
            with patch.object(x,'graphql',side_effect=[{'post':post},{'post':{**post,'metrics':[metric],'metricsUpdatedAt':'2026-12-15T00:00:00Z'}}]):
                self.assertEqual(x.post_metrics(data)['metrics'],[metric])
            with patch.object(x,'graphql',return_value={'post':{**post,'status':'scheduled'}}) as q:
                with self.assertRaises(ValueError):x.post_metrics(data)
                self.assertEqual(q.call_count,1)
