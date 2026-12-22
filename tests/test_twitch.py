import json
import sys
import unittest
from pathlib import Path
from subprocess import CompletedProcess
from tempfile import TemporaryDirectory
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import integrations as ext


def page(*rows):
    entries = [{'url': f'https://www.twitch.tv/xqc/clip/{i}', 'title': i, 'timestamp': t, 'view_count': v, 'duration': 20} for i, t, v in rows]
    return CompletedProcess([], 0, json.dumps({'entries': entries}).encode(), b'')


class Twitch(unittest.TestCase):
    def setUp(self):
        ext.TWITCH_FEED_CACHE.clear()

    def test_links(self):
        ok = ext.canonical_twitch_clip
        self.assertEqual(ok('https://m.twitch.tv/XQC/clip/Abcd-1?x=1'), 'https://www.twitch.tv/xqc/clip/Abcd-1')
        self.assertEqual(ok('https://clips.twitch.tv/Abcd-1'), 'https://clips.twitch.tv/Abcd-1')
        for bad in ('http://www.twitch.tv/a/clip/abcd', 'https://twitch.tv.evil.com/a/clip/abcd', 'https://a@www.twitch.tv/a/clip/abcd', 'https://www.twitch.tv/videos/123', None, 5):
            self.assertIsNone(ok(bad))

    def test_newest_widens_until_enough(self):
        calls = []

        def run(cmd, **k):
            calls.append(cmd[-1])
            n = len(calls)
            return page(('oldd', 10, 900)) if n == 4 else page((f'new{n}', 100 - n, 5))
        with patch.object(ext.subprocess, 'run', run):
            rows = ext.twitch_feed('xqc', 'date', {}, 'all', 30)
        self.assertEqual([r['title'] for r in rows], ['new1', 'new2', 'new3', 'oldd'])
        self.assertEqual([c.rsplit('=', 1)[1] for c in calls], ['24hr', '7d', '30d', 'all'])

    def test_views_use_one_window_and_the_cache(self):
        with patch.object(ext.subprocess, 'run', return_value=page(('aaaa', 1, 5), ('bbbb', 2, 9))) as run:
            self.assertEqual(ext.twitch_feed('xqc', 'view', {}, 'week')[0]['title'], 'bbbb')
            ext.twitch_feed('xqc', 'view', {}, 'week')
        self.assertEqual(run.call_count, 1)

    def test_bad_input_and_errors(self):
        for bad in ('a/b', 'https://evil', 'a b', None):
            with self.assertRaises(ValueError):
                ext.twitch_feed(bad, 'date', {})
        with patch.object(ext.subprocess, 'run', return_value=CompletedProcess([], 1, b'', b'HTTP Error 429')):
            with self.assertRaisesRegex(RuntimeError, 'Twitch is rate limiting'):
                ext.twitch_feed('xqc', 'view', {})
        with TemporaryDirectory() as d, self.assertRaises(ValueError):
            ext.twitch_import('https://evil.com/x', {}, Path(d) / 'c.mp4')


if __name__ == '__main__':
    unittest.main()
