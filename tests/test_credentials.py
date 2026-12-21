import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import credential_store as store
import integrations as app

class CredentialTests(unittest.TestCase):
    def setUp(self):
        app.STATE.update(key='', channels={}, asset=None,expires_on=None)
        app.SAVED_ERROR = ''
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / 'outside-install' / 'key.dpapi'
        self.key = 'mock-only-buffer-key'
        self.channels = [{'id':'one','service':'tiktok','name':'example'}]

    def test_file_round_trip_with_mock_dpapi(self):
        # No live credentials and no plaintext fallback. Real DPAPI requires Windows.
        with patch.object(store, 'credential_path', return_value=self.path), patch.object(store,'_crypt',side_effect=lambda b,decrypt=False: self.key.encode() if decrypt else b'mock-ciphertext'):
            store.save(self.key)
            self.assertEqual(self.path.read_bytes(), b'mock-ciphertext')
            self.assertNotIn(self.key.encode(), self.path.read_bytes())
            self.assertEqual(store.load(), self.key)
            store.remove()
            self.assertFalse(self.path.exists())

    def test_connect_restore_forget(self):
        saved = {}
        def connect(key):
            if key != self.key: raise ValueError('invalid')
            app.STATE.update(key=key,channels={'one':self.channels[0]},asset=None)
        with patch.object(app,'connect',side_effect=connect), patch.object(store,'save',side_effect=lambda k,expiry=None:saved.update(key=k,expires_on=expiry)), patch.object(store,'exists',side_effect=lambda:bool(saved)), patch.object(store,'load_record',side_effect=lambda:saved.copy()), patch.object(store,'remove',side_effect=saved.clear):
            status=app.connect_and_remember(self.key,True,'2027-12-15')
            self.assertEqual(status['expires_on'],'2027-12-15')
            self.assertTrue(status['connected'] and status['saved'])
            self.assertNotIn(self.key,str(status))
            with self.assertRaises(ValueError): app.connect_and_remember('bad-key',True)
            self.assertEqual(saved['key'],self.key)
            app.STATE.update(key='',channels={},asset=None,expires_on=None)
            restored=app.restore_session()
            self.assertTrue(restored['connected'])
            self.assertEqual(restored['expires_on'],'2027-12-15')
            self.assertFalse(app.forget_session()['saved'])
            self.assertFalse(app.restore_session()['connected'])

    def test_failure_does_not_claim_saved(self):
        with patch.object(app,'connect',side_effect=lambda k:app.STATE.update(key=k)), patch.object(store,'exists',return_value=False), patch.object(store,'save',side_effect=OSError('unavailable')):
            status=app.connect_and_remember(self.key,True)
            self.assertTrue(status['connected'])
            self.assertFalse(status['saved'])
            self.assertIn('could not',status['message'])

    def test_expired_key_retry(self):
        with patch.object(store,'exists',return_value=True), patch.object(store,'load_record',return_value={'key':self.key,'expires_on':'2027-12-15'}), patch.object(app,'connect',side_effect=RuntimeError('expired')) as connect:
            self.assertFalse(app.restore_session()['connected'])
            self.assertFalse(app.restore_session()['connected'])
            self.assertEqual(connect.call_count,1)
            app.restore_session(True)
            self.assertEqual(connect.call_count,2)

    @unittest.skipUnless(os.name=='nt','Requires Windows DPAPI')
    def test_real_dpapi_round_trip(self):
        with patch.object(store,'credential_path',return_value=self.path):
            store.save(self.key)
            self.assertNotIn(self.key.encode(),self.path.read_bytes())
            self.assertEqual(store.load(),self.key)
            store.remove()

if __name__=='__main__': unittest.main()
