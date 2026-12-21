import unittest
from pathlib import Path
from unittest.mock import patch
import local_server as server

class GameplayV27(unittest.TestCase):
    def test_fc27_short_and_full(self):
        entry=next(e for e in server.CATALOG.values() if e['game']=='FC27')
        with patch.object(server.ext,'yt_command',return_value=['yt-dlp']):
            quick=server.gameplay_command(entry,Path('out.mp4'),{'NSTUDIO_FFMPEG':'ffmpeg'},True)
            full=server.gameplay_command(entry,Path('out.mp4'),{},False)
        self.assertEqual(quick[quick.index('--download-sections')+1],'*0-12')
        self.assertNotIn('--download-sections',full)
        self.assertNotIn('--max-filesize',quick)
        self.assertIn('--max-filesize',full)
        self.assertNotIn('filesize',quick[quick.index('-f')+1])
        self.assertEqual(quick[-2:],['--',entry['source']])
        self.assertEqual(full[-2:],['--',entry['source']])
        self.assertIn('--ignore-config',quick)
        self.assertEqual(quick[quick.index('--ffmpeg-location')+1],'ffmpeg')

if __name__=='__main__': unittest.main()
