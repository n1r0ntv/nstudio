import sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'.nstudio-tools'))
import longform as lf
try:
    import numpy as np
except ImportError:
    np = None


class StudioTests(unittest.TestCase):
    def test_invalid_ranges(self):
        for a,b in [(-10, 1), (45, 20), (50, 51), (False, 60)]:
            with self.assertRaises(lf.LongformError):
                lf._settings(dict(range_start=a,range_end=b))

    def test_long_recording(self):
        self.assertEqual(lf._settings(dict(range_end=90000))['range_end'],90000)
        self.assertIsNone(lf.MAX_IMPORT_BYTES)
        self.assertNotIn('--max-filesize',lf.download_options())
        self.assertIn('*60-120',lf.download_options(0,60,120))
        self.assertNotIn('height',lf.download_options(0)[1])

    @unittest.skipIf(np is None, 'Requires local audio tools')
    def test_reuse_and_source_clock(self):
        words = [dict(start=i*.5, end=i*.5+.48, text=('Hello','how','are','you.')[i%4], p=.99) for i in range(60)]
        transcript = dict(words=words,language='en',language_probability=.98,model='tiny')
        with tempfile.TemporaryDirectory() as tmp, patch.object(lf,'_LAST_SPEECH',{}), \
             patch.object(lf,'media_duration',return_value=501), patch.object(lf,'media_dimensions',return_value={}), \
             patch.object(lf,'audio_profile',return_value=(np.zeros(480000),np.ones(300))) as decode, \
             patch.object(lf,'transcribe',return_value=transcript) as recognize:
            source = Path(tmp)/'clip.mp4'
            source.touch()
            settings=lf._settings(dict(range_start=60,range_end=90,min_len=5,max_len=15,target_len=8,model='tiny'))
            r=lf.analyse(source,settings,'test')
            decode.assert_called_once_with(source,start=60,length=30)
            self.assertFalse(r['reused_transcript'])
            for clip in r['clips']:
                self.assertTrue(60<=clip['start']<clip['end']<=90)
                self.assertAlmostEqual(clip['words'][0]['s'],0)
            again=lf.analyse(source,dict(settings,count=1,focus='hello'),'test')
            self.assertTrue(again['reused_transcript'])
            self.assertEqual(len(again['clips']),1)
            self.assertEqual(recognize.call_count,1)
            for key,val in [('language','en'),('range_start',59),('model','small'),('reanalyse',True)]:
                self.assertFalse(lf.analyse(source,dict(settings,**{key:val}),'test')['reused_transcript'])
            self.assertEqual(recognize.call_count,5)
