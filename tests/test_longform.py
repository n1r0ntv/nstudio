"""AI Clips (longform.py) — settings, scorer, hallucination filter, suggestions,
link validation, job registry and the local routes. No network, no media."""
import sys, unittest, threading, http.client, json, tempfile, time, shutil
from pathlib import Path
from functools import partial
from unittest.mock import patch, Mock
from http.server import ThreadingHTTPServer
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(ROOT / '.nstudio-tools'))
import longform as lf
try:
    import numpy as np
except ImportError:  # the scorer needs numpy; keep the rest of the file runnable
    np = None
import local_server as server


def energy(n=12000, burst=None, seed=1):
    rng = np.random.default_rng(seed)
    e = rng.normal(.2, .03, n)
    if burst is not None:
        e[burst] += 0.5
    return lf.energy_features(e)


def words(count=400, t0=0.0, pool=('so', 'we', 'were', 'playing', 'and', 'then', 'this', 'guy'), seed=1):
    """~0.27 s per word, so 400 words span ~108 s and 4000 words ~1080 s."""
    import random
    random.seed(seed)
    out, t = [], t0
    for i in range(count):
        out.append({'start': round(t, 3), 'end': round(t + .25, 3), 'text': random.choice(pool) + ('.' if random.random() < .12 else '')})
        t += .27
    return out


DURATION = 4000 * .27   # matches the 4000-word transcript below


class Settings(unittest.TestCase):
    def test_defaults(self):
        s = lf._settings({})
        self.assertEqual((s['min_len'], s['max_len'], s['target_len'], s['count'], s['model']), (15.0, 60.0, 30.0, 10, 'small'))
        self.assertFalse(s['reframe']); self.assertFalse(s['reanalyse']); self.assertIsNone(s['language'])

    def test_range_and_type_validation(self):
        for bad in ({'count': 0}, {'count': 31}, {'count': True}, {'min_len': 4}, {'max_len': 181}, {'target_len': 'x'}, {'min_len': float('nan')}, {'language': 'abcdefghi'}):
            with self.assertRaises(lf.LongformError, msg=str(bad)): lf._settings(bad)
        with self.assertRaises(lf.LongformError): lf._settings({'min_len': 50, 'max_len': 20})
        with self.assertRaises(lf.LongformError): lf._settings({'min_len': 10, 'max_len': 20, 'target_len': 30})
        with self.assertRaises(lf.LongformError): lf._settings('nope')
        with self.assertRaises(lf.LongformError): lf._settings({'evil': 1})

    def test_unknown_model_falls_back_and_count_is_int(self):
        s = lf._settings({'model': 'gpt', 'count': 7.6, 'focus': '  Clutch  ', 'reframe': 'yes'})
        self.assertEqual(s['model'], 'small'); self.assertEqual(s['count'], 7); self.assertEqual(s['focus'], 'Clutch'); self.assertIs(type(s['count']), int)
        self.assertFalse(s['reframe']); self.assertTrue(lf._settings({'reframe': True})['reframe'])


class Links(unittest.TestCase):
    def test_valid(self):
        for url in ('https://youtu.be/x', 'https://www.youtube.com/watch?v=abc', 'https://kick.com/clavicular/clips/clip_abc', 'https://vimeo.com/123456'):
            self.assertEqual(lf.validate_link(url), url)

    def test_invalid(self):
        for url in ('http://youtu.be/x', 'ftp://x/y', 'https://user:pw@youtu.be/x', 'https://youtu bi.be/x', 'javascript:alert(1)', '', 'https://', 'x' * 5000, None, 42):
            with self.assertRaises(lf.LongformError, msg=repr(url)[:40]): lf.validate_link(url)


@unittest.skipIf(np is None, 'numpy not installed')
class Scorer(unittest.TestCase):
    def setUp(self):
        self.feat = energy(n=12000, burst=slice(3000, 3060))
        self.words = words(4000)
        for w in self.words:
            if 300 < w['start'] < 306:
                w['text'] = 'clutch.'

    def run_scorer(self, **settings):
        return lf.score_candidates(self.words, self.feat, DURATION, settings)[0]

    def test_no_words(self):
        self.assertEqual(lf.score_candidates([], self.feat, 10, {}), ([], []))

    def test_non_overlapping_sorted_and_within_band(self):
        chosen = self.run_scorer(count=10, target_len=30, min_len=15, max_len=60)
        self.assertEqual(len(chosen), 10)
        spans = [(c['start'], c['end']) for c in chosen]
        self.assertEqual(spans, sorted(spans))
        self.assertTrue(all(spans[i][1] <= spans[i + 1][0] for i in range(len(spans) - 1)))
        self.assertTrue(all(15 <= c['length'] <= 60 for c in chosen))
        self.assertTrue(all(0 <= c['score'] <= 1 for c in chosen))

    def test_loud_burst_ranks_first(self):
        best = max(self.run_scorer(count=10, target_len=30, min_len=15, max_len=60), key=lambda c: c['score'])
        # The clip opens at a sentence start a few seconds before the burst so the
        # burst lands inside it; what matters is that the loud moment is covered.
        self.assertTrue(best['start'] <= 300 and best['end'] >= 306, (best['start'], best['end']))

    def test_count_respected_and_capped_by_material(self):
        for n in (1, 3, 30):
            self.assertEqual(len(self.run_scorer(count=n)), n)
        # A short video simply has fewer non-overlapping windows than asked for.
        self.assertLess(len(lf.score_candidates(words(400), self.feat, 108, {'count': 30})[0]), 30)

    def test_focus_changes_choice(self):
        base = self.run_scorer(count=3)
        focused = self.run_scorer(count=3, focus='clutch')
        self.assertNotEqual([c['start'] for c in base], [c['start'] for c in focused])
        self.assertTrue(all(c['parts']['focus'] == 0 for c in base))
        # The best focused clip must actually contain the focus term; only a few
        # windows can, so lower-ranked clips may legitimately score zero.
        self.assertGreater(focused[0]['parts']['focus'], 0)
        self.assertTrue(any('clutch' in c['text'].lower() for c in focused))

    def test_clips_start_at_sentence_or_pause(self):
        ws = self.words
        for c in self.run_scorer(count=10):
            i = next(k for k, w in enumerate(ws) if abs(w['start'] - c['start']) < 1e-9)
            self.assertTrue(i == 0 or lf._sentence_end(ws[i - 1]['text']) or ws[i]['start'] - ws[i - 1]['end'] > 0.6)

    def test_payload_and_keywords(self):
        chosen, kw = lf.score_candidates(self.words, self.feat, DURATION, {'count': 5})
        payloads = [lf._clip_payload(c, i, 1080, self.words) for i, c in enumerate(chosen)]
        for p in payloads:
            self.assertTrue(p['id'].startswith('clip-')); self.assertIn(p['label'], ('Strong', 'Good', 'Fair')); self.assertTrue(0 <= p['score'] <= 100)
            self.assertTrue(p['words']); self.assertTrue(all(0 <= w['s'] < w['e'] <= p['length'] + .05 for w in p['words']))
            self.assertEqual(set(p['parts']), {'Pace', 'Energy', 'Hook', 'Focus'})
        self.assertEqual([p['index'] for p in payloads], [1, 2, 3, 4, 5])
        self.assertTrue(kw and all(set(k) >= {'word', 'weight', 'count'} for k in kw))
        out = lf.score_payload(payloads, kw, 1080, 'src', 'small')
        self.assertEqual((out['source'], out['model'], out['duration']), ('src', 'small', 1080))


@unittest.skipIf(np is None, 'numpy not installed')
class Hallucinations(unittest.TestCase):
    def test_quiet_low_confidence_and_stretched_words_are_dropped(self):
        feat = {'loudness': np.zeros(200) + 0.01}
        keep = {'start': 1.0, 'end': 1.5, 'text': 'hello', 'p': .9}       # quiet but confident: kept
        quiet = {'start': 2.0, 'end': 2.5, 'text': 'bye', 'p': .5}         # quiet and unsure: dropped
        long = {'start': 3.0, 'end': 12.0, 'text': 'streak', 'p': .99}     # one word over 9 s: dropped
        self.assertEqual(lf._drop_hallucinations([keep, quiet, long], feat), [keep])

    def test_repeats_collapse(self):
        feat = {'loudness': np.ones(400)}
        run = [{'start': i * .3, 'end': i * .3 + .25, 'text': 'the', 'p': .9} for i in range(10)]
        out = lf._drop_hallucinations(run, feat)
        self.assertEqual(len(out), 4)
        mixed = run[:2] + [{'start': 3, 'end': 3.2, 'text': 'end', 'p': .9}] + run[2:4]
        self.assertEqual(lf._drop_hallucinations(mixed, feat), mixed)


class Suggestions(unittest.TestCase):
    def test_titles(self):
        t = lf.suggest_titles('We were playing and then this guy hit an insane clutch. It was unreal. I could not believe what happened next.')
        self.assertTrue(1 <= len(t) <= 3); self.assertTrue(all(len(x) <= 100 for x in t)); self.assertEqual(len(t), len(set(t)))
        self.assertEqual(lf.suggest_titles(''), []); self.assertEqual(lf.suggest_titles('short'), [])

    def test_hashtags(self):
        kw = [{'word': 'clutch', 'weight': .5, 'count': 5}, {'word': 'next', 'weight': .3, 'count': 3}, {'word': 'an', 'weight': .1, 'count': 1}, {'word': 'insane', 'weight': .1, 'count': 1}]
        tags = lf.suggest_hashtags('what a clutch on kick', kw)
        self.assertTrue(all(t.startswith('#') and len(t) > 1 for t in tags)); self.assertNotIn('#an', tags)
        self.assertTrue({'#fyp', '#foryou', '#viral'} <= set(tags)); self.assertIn('#kick', tags)
        self.assertTrue(lf.suggest_hashtags('', []))  # fallbacks, never empty

    def test_caption(self):
        c = lf.suggest_caption('Insane clutch. We were playing and then this guy hit an insane clutch.', [{'word': 'clutch', 'weight': 1, 'count': 2}])
        self.assertTrue(c); self.assertLessEqual(len(c), 2200)
        long = ' '.join(['word%d' % i for i in range(400)])
        self.assertLessEqual(len(lf.suggest_caption(long, [])), 2200)


class ProviderErrors(unittest.TestCase):
    """yt-dlp runs with stderr merged into stdout, so the reason must be read from stdout."""
    def proc(self, lines, code=1):
        return type('P', (), {'stdout': '\n'.join(lines), 'stderr': '', 'returncode': code})()

    def test_unavailable_video(self):
        msg = lf._provider_error(self.proc(['[youtube] F0JWM607Aeg: Downloading webpage', 'ERROR: [youtube] F0JWM607Aeg: This video is unavailable']))
        self.assertIn('unavailable', msg); self.assertIn('public', msg); self.assertNotIn('Kick', msg)

    def test_categories(self):
        cases = {
            'ERROR: Sign in to confirm you are not a bot': 'sign in to prove we are not a bot',
            'ERROR: This video is private. Use --cookies': 'unavailable',   # "private video" rule, not the cookies rule
            'ERROR: This video may be inappropriate for some users.': 'age-restricted',
            'ERROR: Unsupported URL: https://example.com/x': 'not supported',
            'ERROR: Unable to extract uploader id': 'not supported',
            'WARNING: timeout reached': 'timed out',
            'ERROR: HTTP Error 429: Too Many Requests': 'rate-limiting',
            'ERROR: no such option: --foo': 'incompatible',
        }
        for line, expected in cases.items():
            with self.subTest(line=line):
                self.assertIn(expected, lf._provider_error(self.proc([line])))

    def test_unknown_error_keeps_sanitised_detail(self):
        msg = lf._provider_error(self.proc(['ERROR: Something odd happened at https://signed.example/abc?id=42 in C:\\Users\\me\\x.mp4']))
        self.assertTrue(msg.startswith('The provider refused this video: '), msg)
        self.assertNotIn('signed.example', msg); self.assertNotIn('id=42', msg); self.assertNotIn('C:\\Users', msg)
        self.assertIn('[URL]', msg); self.assertIn('[local path]', msg)
        self.assertNotIn('Kick', msg)

    def test_sensitive_detail_is_not_echoed(self):
        msg = lf._provider_error(self.proc(['ERROR: Authorization: Bearer abc123 failed']))
        self.assertNotIn('abc123', msg); self.assertNotIn('Bearer', msg)
        self.assertIn('did not complete', msg)

    def test_no_output(self):
        self.assertIn('did not complete', lf._provider_error(self.proc([], code=1)))
        self.assertIn('did not complete', lf._provider_error(self.proc([], code=None)))

    def test_kick_error_style_failure_uses_stdout(self):
        # The old path called ext.kick_error() on a result whose stderr was empty.
        with tempfile.TemporaryDirectory(dir=ROOT, prefix='.nstudio-test-') as tmp, patch.object(lf, 'WORK', Path(tmp)), \
             patch.object(lf, 'IMPORT_LOCK', threading.Lock()), patch.object(lf.ext, 'yt_command', return_value=['yt-dlp']), \
             patch('local_server.downloader_env', return_value={}):
            proc = self.proc(['[youtube] abc: Downloading webpage', 'ERROR: [youtube] abc: This video is unavailable'])
            proc.wait = lambda timeout=None: None
            with patch.object(lf.subprocess, 'Popen', return_value=proc):
                with self.assertRaises(lf.LongformError) as cm: lf.import_link('https://youtu.be/abc', {})
            self.assertIn('unavailable', str(cm.exception)); self.assertNotIn('Kick', str(cm.exception))


class Jobs(unittest.TestCase):
    def setUp(self):
        with lf.JOBS_LOCK: lf.JOBS.clear()

    def test_status_is_a_snapshot_without_private_keys(self):
        lf._new_job('j', {'kind': 'analyze', 'state': 'running', 'cancel': False, 'result': {'path': 'C:/secret/x.mp4', 'clips': []}})
        s = lf.job_status('j')
        self.assertNotIn('cancel', s); self.assertNotIn('path', s['result'])
        s['state'] = 'hacked'
        self.assertEqual(lf.job_status('j')['state'], 'running')  # a copy, not the live dict
        with self.assertRaises(lf.LongformError): lf.job_status('missing')

    def test_status_never_blocks_behind_a_writer(self):
        # Hold JOBS_LOCK only as long as a writer would (microseconds) while a
        # reader hammers job_status: no exception, no stale half-updates.
        lf._new_job('j', {'kind': 'analyze', 'state': 'running', 'progress': 0.0})
        stop = time.monotonic() + .4; reads = 0
        while time.monotonic() < stop:
            lf._update('j', progress=reads / 1000.0); reads += 1
            self.assertIn(lf.job_status('j')['state'], ('running',))
        self.assertGreater(reads, 100)

    def test_import_link_adopts_precreated_job(self):
        with tempfile.TemporaryDirectory(dir=ROOT, prefix='.nstudio-test-') as tmp, patch.object(lf, 'WORK', Path(tmp)), \
             patch.object(lf, 'IMPORT_LOCK', threading.Lock()), patch.object(lf.ext, 'yt_command', return_value=['yt-dlp']), \
             patch.object(lf, '_yt_title', return_value='My Video!'), patch('local_server.downloader_env', return_value={'NSTUDIO_FFMPEG': 'ffmpeg'}), \
             patch.object(lf, '_ffmpeg', return_value='ffmpeg'), patch.object(lf, 'probe', return_value={'duration': 10, 'dimensions': None, 'bytes': 5}):
            lf._new_job('pre', {'kind': 'import', 'state': 'running', 'progress': 0, 'message': 'Connecting…', 'started': 1.0})
            proc = Mock(returncode=0, stderr=''); proc.stdout = ['[download]  50.0% of   1.00MiB', '[download] 100% of   1.00MiB']
            def popen(*a, **k):
                Path(tmp, 'pre.mp4').write_bytes(b'\x00\x00\x00\x18ftypisom' + b'\x00' * 32)
                return proc
            with patch.object(lf.subprocess, 'Popen', side_effect=popen), patch.object(lf.ext, 'is_mp4', return_value=True):
                info = lf.import_link('https://youtu.be/abc', {}, preset_id='pre')
            self.assertEqual(info['id'], 'pre'); self.assertEqual(info['title'], 'My Video!')
            self.assertEqual(lf.job_status('pre')['state'], 'done')
            self.assertEqual(lf.job_status('pre')['result']['title'], 'My Video!')
            self.assertFalse(lf.IMPORT_LOCK.locked())

    def test_import_link_reports_failure_and_cleans_up(self):
        with tempfile.TemporaryDirectory(dir=ROOT, prefix='.nstudio-test-') as tmp, patch.object(lf, 'WORK', Path(tmp)), \
             patch.object(lf, 'IMPORT_LOCK', threading.Lock()), patch.object(lf.ext, 'yt_command', return_value=['yt-dlp']), \
             patch('local_server.downloader_env', return_value={}), patch.object(lf, '_ffmpeg', return_value='ffmpeg'):
            proc = Mock(returncode=1, stderr=''); proc.stdout = ['ERROR: Sign in to confirm you are not a bot']
            with patch.object(lf.subprocess, 'Popen', return_value=proc):
                with self.assertRaises(lf.LongformError): lf.import_link('https://youtu.be/abc', {})
            (job_id,) = self._ids()
            self.assertEqual(lf.job_status(job_id)['state'], 'error')
            self.assertNotIn('http', lf.job_status(job_id)['message'])
            self.assertFalse(lf.IMPORT_LOCK.locked())

    def _ids(self):
        with lf.JOBS_LOCK: return list(lf.JOBS)

    def test_delete_guards_and_cascades(self):
        # WORK is patched too: delete_source() saves history, which must not touch the real file.
        with tempfile.TemporaryDirectory(dir=ROOT, prefix='.nstudio-test-') as tmp, patch.object(lf, 'WORK', Path(tmp)):
            p = Path(tmp, 's.mp4'); p.write_bytes(b'x')
            lf._new_job('s', {'kind': 'import', 'state': 'done', 'result': {'path': str(p)}, 'started': 1})
            lf._new_job('a', {'kind': 'analyze', 'state': 'running', 'source': 's'})
            with self.assertRaises(lf.LongformError): lf.delete_source('s')   # analysis in flight
            lf._update('a', state='done'); lf._update('s', state='running')
            with self.assertRaises(lf.LongformError): lf.delete_source('s')   # import in flight
            lf._update('s', state='done')
            lf.delete_source('s')
            self.assertFalse(p.exists()); self.assertEqual(self._ids(), [])
            lf.delete_source('s')  # idempotent

    def test_list_sources_hides_paths_and_unfinished(self):
        with tempfile.TemporaryDirectory(dir=ROOT, prefix='.nstudio-test-') as tmp:
            p = Path(tmp, 's.mp4'); p.write_bytes(b'x')
            lf._new_job('s', {'kind': 'import', 'state': 'done', 'started': 5, 'result': {'path': str(p), 'title': 'A', 'duration': 3, 'bytes': 1, 'url': None, 'dimensions': None}})
            lf._new_job('t', {'kind': 'import', 'state': 'running', 'started': 9})
            lf._new_job('u', {'kind': 'import', 'state': 'done', 'started': 9, 'result': {'path': str(Path(tmp, 'gone.mp4')), 'title': 'B'}})
            out = lf.list_sources()
            self.assertEqual([s['title'] for s in out], ['A']); self.assertNotIn('path', out[0])


class History(unittest.TestCase):
    """Imports and finished analyses survive a server restart via history.json."""
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='.nstudio-hist-', dir=ROOT)
        self.work = Path(self.tmp)
        self.patches = [patch.object(lf, 'WORK', self.work), patch.object(lf, 'HISTORY', self.work / 'history.json')]
        for p in self.patches: p.start()
        with lf.JOBS_LOCK: lf.JOBS.clear()

    def tearDown(self):
        with lf.JOBS_LOCK: lf.JOBS.clear()
        for p in self.patches: p.stop()
        shutil.rmtree(self.tmp, ignore_errors=True)

    def video(self, name='v.mp4'):
        p = self.work / name; p.write_bytes(b'\x00\x00\x00\x18ftypisom' + b'\x00' * 16); return p

    def test_import_then_restart_restores_source_and_analysis(self):
        src = self.video()
        lf._new_job('s1', {'kind': 'import', 'state': 'done', 'started': 5, 'result': {'id': 's1', 'title': 'My talk', 'duration': 60, 'bytes': 10, 'url': None, 'dimensions': None, 'path': str(src), 'warning': None}})
        lf._new_job('a1', {'kind': 'analyze', 'state': 'done', 'source': 's1', 'started': 6, 'settings': {'model': 'tiny'}, 'result': {'clips': [{'score': 70}, {'score': 55}], 'model': 'tiny', 'language': 'en'}})
        self.assertTrue(lf.save_history())
        self.assertTrue((self.work / 'history.json').is_file())
        self.assertNotIn(str(self.work), (self.work / 'history.json').read_text(encoding='utf-8').replace(str(src), ''))  # path only in the sources entry
        # Restart: wipe the registry and reload from disk.
        with lf.JOBS_LOCK: lf.JOBS.clear()
        self.assertEqual(lf.load_history(), 1)
        sources = lf.list_sources()
        self.assertEqual(len(sources), 1)
        self.assertEqual(sources[0]['title'], 'My talk')
        self.assertEqual(sources[0]['analysis']['clips'], 2); self.assertEqual(sources[0]['analysis']['score'], 70); self.assertEqual(sources[0]['analysis']['model'], 'tiny')
        job = lf.job_status('a1')
        self.assertEqual(job['state'], 'done'); self.assertEqual(len(job['result']['clips']), 2)
        self.assertEqual(lf.source_path('s1'), src)
        # The browser-facing views never expose the path.
        self.assertNotIn('path', sources[0]); self.assertNotIn('path', lf.job_status('s1')['result'])

    def test_running_jobs_are_not_persisted(self):
        self.video()
        lf._new_job('s1', {'kind': 'import', 'state': 'done', 'started': 1, 'result': {'id': 's1', 'title': 'T', 'path': str(self.work / 'v.mp4')}})
        lf._new_job('a1', {'kind': 'analyze', 'state': 'running', 'source': 's1', 'result': None})
        lf.save_history()
        with lf.JOBS_LOCK: lf.JOBS.clear()
        lf.load_history()
        self.assertEqual(lf.list_sources()[0]['analysis'], None)   # a half-finished analysis is not restored as a result
        with self.assertRaises(lf.LongformError): lf.job_status('a1')

    def test_missing_video_is_dropped_from_history(self):
        lf._new_job('s1', {'kind': 'import', 'state': 'done', 'started': 1, 'result': {'id': 's1', 'title': 'Gone', 'path': str(self.work / 'gone.mp4')}})
        lf.save_history()
        with lf.JOBS_LOCK: lf.JOBS.clear()
        self.assertEqual(lf.load_history(), 0); self.assertEqual(lf.list_sources(), [])

    def test_corrupt_history_is_ignored(self):
        (self.work / 'history.json').write_text('{not json', encoding='utf-8')
        with lf.JOBS_LOCK: lf.JOBS.clear()
        self.assertEqual(lf.load_history(), 0)

    def test_orphan_videos_from_before_history_are_adopted(self):
        # A video imported by an older build: on disk, 32-hex name, not in any history file.
        orphan = self.work / ('ab' * 16 + '.mp4'); orphan.write_bytes(b'\x00' * 64)
        with patch.object(lf, 'probe', return_value={'duration': 12.5, 'dimensions': None, 'bytes': 64}):
            with lf.JOBS_LOCK: lf.JOBS.clear()
            self.assertEqual(lf.load_history(), 1)          # no history.json at all
            src = lf.list_sources()[0]
            self.assertEqual(src['id'], 'ab' * 16); self.assertEqual(src['duration'], 12.5); self.assertTrue(src['title'].startswith('Imported video'))
            self.assertEqual(lf.source_path(src['id']), orphan)
            # Non-video and non-id files are left alone.
            (self.work / 'notes.mp4').write_bytes(b'x'); (self.work / ('cd' * 16 + '.mp4')).write_bytes(b'y')
            def probe(p, *_a, **_k):
                if p.name == 'cd' * 16 + '.mp4': raise lf.LongformError('bad')
                return {'duration': 12.5, 'dimensions': None, 'bytes': 64}
            with patch.object(lf, 'probe', side_effect=probe):
                with lf.JOBS_LOCK: lf.JOBS.clear()
                self.assertEqual(lf.load_history(), 1)      # only the readable one; notes.mp4 has a non-id name, cd.. fails probe
                self.assertEqual(lf.list_sources()[0]['id'], 'ab' * 16)
                self.assertTrue((self.work / 'notes.mp4').exists() and (self.work / ('cd' * 16 + '.mp4')).exists())

    def test_clear_removes_everything_but_refuses_while_running(self):
        a, b = self.video('a.mp4'), self.video('b.mp4')
        lf._new_job('a', {'kind': 'import', 'state': 'done', 'result': {'path': str(a)}}); lf._new_job('b', {'kind': 'import', 'state': 'done', 'result': {'path': str(b)}})
        lf._new_job('x', {'kind': 'analyze', 'state': 'running', 'source': 'a'})
        with self.assertRaises(lf.LongformError): lf.clear_history()
        lf._update('x', state='done', result={'clips': []}); lf.save_history()
        self.assertEqual(lf.clear_history(), 2)
        self.assertFalse(a.exists()); self.assertFalse(b.exists()); self.assertFalse((self.work / 'history.json').exists())
        self.assertEqual(self._ids(), [])
        with lf.JOBS_LOCK: lf.JOBS.clear()
        self.assertEqual(lf.load_history(), 0)

    def _ids(self):
        with lf.JOBS_LOCK: return list(lf.JOBS)


class Routes(unittest.TestCase):
    def setUp(self):
        with lf.JOBS_LOCK: lf.JOBS.clear()
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), partial(server.Handler, directory=str(server.DIST)))
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.port = self.server.server_port; self.host = f'localhost:{self.port}'

    def tearDown(self):
        self.server.shutdown(); self.server.server_close()

    def req(self, method, path, body=None, headers=None):
        c = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        h = {'Host': self.host, 'Origin': 'http://' + self.host, 'Content-Type': 'application/json'}; h.update(headers or {})
        try:
            c.request(method, path, body=body, headers=h); r = c.getresponse(); data = r.read()
            try: data = json.loads(data)
            except Exception: pass
            return r.status, data, r.getheader('Cache-Control')
        finally: c.close()

    def test_same_origin_only(self):
        self.assertEqual(self.req('POST', '/api/longform/status', '{}', {'Origin': 'https://evil.example'})[0], 403)
        self.assertEqual(self.req('POST', '/api/longform/status', '{}', {'Host': 'evil.example'})[0], 403)
        self.assertEqual(self.req('POST', '/api/longform/status', '{}', {'Sec-Fetch-Site': 'cross-site'})[0], 403)
        self.assertEqual(self.req('GET', '/api/longform/sources', None, {'Host': 'evil.example'})[0], 403)

    def test_status_and_sources(self):
        s, d, cc = self.req('POST', '/api/longform/status', '{}')
        self.assertEqual((s, d['ok'], cc), (200, True, 'no-store')); self.assertIn('ready', d['tools']); self.assertIn('missing', d['tools'])
        s, d, _ = self.req('GET', '/api/longform/sources')
        self.assertEqual((s, d['ok'], d['sources']), (200, True, []))

    def test_import_requires_permission_and_https(self):
        self.assertEqual(self.req('POST', '/api/longform/import', json.dumps({'url': 'https://youtu.be/x'}))[0], 400)
        self.assertEqual(self.req('POST', '/api/longform/import', json.dumps({'url': 'http://x', 'permission': True}))[0], 400)
        self.assertEqual(self.req('POST', '/api/longform/import', '[]')[0], 400)
        self.assertEqual(self.req('POST', '/api/longform/import', 'x' * 9000)[0], 400)

    def test_file_import_shape(self):
        with tempfile.TemporaryDirectory(dir=ROOT, prefix='.nstudio-test-') as tmp, patch.object(lf, 'WORK', Path(tmp)), \
             patch.object(lf, 'probe', return_value={'duration': 20, 'dimensions': None, 'bytes': 4}):
            s, d, _ = self.req('POST', '/api/longform/import/file', b'\x00\x00\x00\x18ftypisom\x00\x00\x00\x00', {'Content-Type': 'video/mp4', 'X-NStudio-Name': 'Tone test.mp4'})
            self.assertEqual(s, 200); self.assertEqual(d['job']['title'], 'Tone test'); self.assertNotIn('path', d['job'])
            s, d, _ = self.req('POST', '/api/longform/import/file', b'', {'Content-Type': 'video/mp4'})
            self.assertEqual(s, 400)
            with patch.object(server.longform, 'MAX_IMPORT_BYTES', 10):
                s, d, _ = self.req('POST', '/api/longform/import/file', b'x' * 40, {'Content-Type': 'video/mp4'})
            self.assertEqual(s, 400)

    def test_analyze_rejects_bad_requests_before_starting(self):
        for body in ({'source': '', 'count': 999}, {'source': 'nope', 'evil': 1}, {'count': 3}, []):
            s, d, _ = self.req('POST', '/api/longform/analyze', json.dumps(body) if isinstance(body, dict) else json.dumps(list(body)))
            self.assertEqual(s, 400, body)
        self.assertEqual(self.req('POST', '/api/longform/analyze', json.dumps({'source': 'x' * 4000}))[0], 400)
        self.assertEqual(self.req('POST', '/api/longform/analyze', '{}')[0], 400)

    def test_job_get_validates_id(self):
        self.assertEqual(self.req('GET', '/api/longform/job/not-an-id')[0], 404)
        self.assertEqual(self.req('GET', '/api/longform/job/' + '0' * 32)[0], 400)
        lf._new_job('f' * 32, {'kind': 'analyze', 'state': 'done', 'cancel': False, 'result': {'path': 'C:/x'}})
        s, d, _ = self.req('GET', '/api/longform/job/' + 'f' * 32)
        self.assertEqual((s, d['job']['state'], 'path' in d['job']['result']), (200, 'done', False))

    def test_cancel_and_delete(self):
        lf._new_job('c' * 32, {'kind': 'analyze', 'state': 'running', 'cancel': False})
        s, d, _ = self.req('POST', '/api/longform/cancel', json.dumps({'job': 'c' * 32}))
        self.assertEqual(s, 200); self.assertTrue(lf._cancelled('c' * 32))
        self.assertEqual(self.req('POST', '/api/longform/cancel', json.dumps({'job': 'zzz'}))[0], 400)
        self.assertEqual(self.req('POST', '/api/longform/delete', json.dumps({'source': 'zzz'}))[0], 200)  # unknown id is a no-op
        self.assertEqual(self.req('POST', '/api/longform/delete', 'x' * 3000)[0], 400)

    def test_unknown_route_and_install_consent(self):
        self.assertEqual(self.req('POST', '/api/longform/nope', '{}')[0], 404)
        self.assertEqual(self.req('POST', '/api/longform/tools/install', json.dumps({'consent': False}))[0], 400)
        self.assertEqual(self.req('POST', '/api/longform/tools/install', '{}')[0], 400)
        with patch.object(server.longform, 'install_ai_tools', return_value={'ready': True, 'missing': []}) as install:
            s, d, _ = self.req('POST', '/api/longform/tools/install', json.dumps({'consent': True}))
            self.assertEqual((s, d['ready']), (200, True)); install.assert_called_once()

    def test_media_unknown(self):
        self.assertEqual(self.req('GET', '/api/longform/media/' + '0' * 32)[0], 400)


if __name__ == '__main__':
    unittest.main()
