"""Offline regression for Kick HLS media and feed cache."""
import json, shutil, subprocess, tempfile, unittest, sys
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import integrations as ext
class KickMediaTests(unittest.TestCase):
    def test_cache_and_manual_refresh(self):
        ext.KICK_FEED_CACHE.clear()
        rows={'entries':[{'id':'clip_abc','timestamp':123,'title':'A'}]}
        with patch.object(ext.subprocess,'run',return_value=subprocess.CompletedProcess([],0,json.dumps(rows).encode(),b'')) as run:
            self.assertEqual(ext.kick_feed('xqc','date',{})[0]['title'],'A')
            ext.kick_feed('xqc','date',{})
            self.assertEqual(run.call_count,1)
            ext.kick_feed('xqc','date',{},force=True)
            self.assertEqual(run.call_count,2)
        ext.KICK_FEED_CACHE.clear()
    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'),'FFmpeg/ffprobe needed')
    def test_remux_transport_stream(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); src=root/'wrong.mp4'; dst=root/'correct.mp4'
            subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=25','-f','lavfi','-i','sine=frequency=440','-t','1','-c:v','libx264','-c:a','aac','-f','mpegts',str(src)],check=True)
            self.assertFalse(ext.is_mp4(src))
            ext.remux_clip(src,dst,shutil.which('ffmpeg'))
            self.assertTrue(ext.is_mp4(dst))
            streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(dst)]))['streams']
            self.assertEqual({s['codec_name'] for s in streams},{'h264','aac'})
