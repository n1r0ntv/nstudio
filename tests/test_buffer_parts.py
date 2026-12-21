"""No external services. Simulate a provider upload and safe automatic submission."""
import json,sys,unittest
from unittest.mock import patch,MagicMock
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import integrations as x

def response(status,headers=None,body=None):
    ctx=MagicMock()
    res=ctx.__enter__.return_value
    res.status=status
    res.headers=headers or {}
    res.read.return_value=json.dumps(body).encode()
    return ctx

class Upload(unittest.TestCase):
    def setUp(self):
        context=patch.dict(x.STATE, key="mock-value", channels={"t":{"service":"tiktok","org":"org"}}, upload=None, asset=None)
        context.start(); self.addCleanup(context.stop)
        self.start=response(201,{'Location':'/uploads/test'})
        self.part=response(204,{'Upload-Offset':'10'})
        self.finish=response(200,body={'type':'video','id':'ready-id','status':'ready'})

    def first(self):
        return x.upload_part(b'ftyp012345','org',0,14,None)
    def test_complete_and_publish(self):
        with patch.object(x.PROVIDER_OPENER,'open',side_effect=[self.start,self.part,self.finish]) as api:
            result=self.first()
            self.assertEqual(set(result),{'transfer','offset'})
            self.assertEqual(result['offset'],10)
            with self.assertRaises(ValueError):
                x.upload_part(b'1234','org',10,14,'another-window')
            receipt=x.upload_part(b'1234','org',10,14,result['transfer'])
            self.assertEqual(api.call_args.args[0].get_method(),'PATCH')
            self.assertEqual(receipt['id'],'ready-id')
        payload={'mode':'shareNow','channels':['t'],'assetId':'ready-id'}
        with patch.object(x,'graphql',return_value={'createPost':{'post':{'id':'mock'}}}) as g:
            with self.assertRaises(ValueError): x.publish({**payload,'assetId':'old-id'})
            with self.assertRaises(ValueError): x.publish({**payload,'mode':'draft'})
            g.assert_not_called()
            self.assertTrue(x.publish(payload)[0]['ok'])
            self.assertFalse(g.call_args.args[1]['input']['saveToDraft'])
            with self.assertRaises(ValueError): x.publish(payload)
            g.assert_called_once()
    def test_recover_ack(self):
        with patch.object(x.PROVIDER_OPENER,'open',side_effect=[self.start,TimeoutError(),response(200,{'Upload-Offset':'10'})]) as api:
            self.assertEqual(self.first()['offset'],10)
            self.assertEqual(api.call_args.args[0].get_method(),'HEAD')
    def test_refuse_unexpected_upload_location(self):
        with patch.object(x.PROVIDER_OPENER,'open',return_value=response(201,{'Location':'https://example.org/other'})) as api:
            with self.assertRaises(RuntimeError):self.first()
            api.assert_called_once()
    def test_limits(self):
        with self.assertRaises(ValueError):x.upload_part(b'ftyp1234','org',0,2**30+1,None)
        with self.assertRaises(ValueError):x.upload_part(b'not mp4','org',0,14,None)
