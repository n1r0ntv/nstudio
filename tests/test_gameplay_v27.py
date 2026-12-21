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
        self.assertEqual(quick[quick.index('--download-sections')+1],'*600-612')  # FC 27 matches skip 10 minutes of walkouts and cutscenes
        self.assertEqual(full[full.index('--download-sections')+1],'*600-900')
        self.assertNotIn('--max-filesize',quick)
        # The full import is a 5-minute section; the 180 MiB output cap in gameplay_process still applies.
        self.assertNotIn('filesize',full[full.index('-f')+1])
        self.assertNotIn('filesize',quick[quick.index('-f')+1])
        self.assertEqual(quick[-2:],['--',entry['source']])
        self.assertEqual(full[-2:],['--',entry['source']])
        self.assertIn('--ignore-config',quick)
        self.assertEqual(quick[quick.index('--ffmpeg-location')+1],'ffmpeg')

if __name__=='__main__': unittest.main()
