"""Synthetic checks for longform.py scoring (no media, no network)."""
import os, sys, random
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / '.nstudio-tools'))
import numpy as np
import longform as lf

rng = np.random.default_rng(1)
e = rng.normal(.2, .03, 12000)
e[3000:3060] += 0.5  # loud burst at 300 s
feat = lf.energy_features(e)
words = []
t = 0.0
random.seed(1)
pool = ['so', 'we', 'were', 'playing', 'and', 'then', 'this', 'guy', 'clutch', 'insane', 'no', 'way', 'wait', 'what', 'happened', 'next', 'is', 'crazy']
for i in range(4000):
    txt = random.choice(pool) + ('.' if random.random() < .12 else '')
    words.append({'start': round(t, 3), 'end': round(t + .25, 3), 'text': txt})
    t += .27
for w in words:
    if 300 < w['start'] < 306:
        w['text'] = random.choice(['clutch', 'insane', 'no way', 'unbelievable', 'wait what']) + '.'

chosen, kw = lf.score_candidates(words, feat, t, {'count': 10, 'target_len': 30, 'min_len': 15, 'max_len': 60})
print('clips', len(chosen))
best = max(chosen, key=lambda c: c['score'])
print('best clip start (expect near 300 s):', best['start'], best['end'], round(best['score'], 3))
assert 290 <= best['start'] <= 320, 'the loud burst should be the top-ranked clip'
for c in chosen:
    print(' ', c['start'], c['end'], round(c['score'], 3), round(c['length'], 1),
          {k: round(v, 2) for k, v in c['parts'].items() if k in ('speech', 'energy', 'spike', 'hook')})
s = sorted((c['start'], c['end']) for c in chosen)
print('non-overlapping:', all(s[i][1] <= s[i + 1][0] for i in range(len(s) - 1)))
print('lengths within band:', all(15 <= c['length'] <= 60 for c in chosen))
print('keywords', kw[:6])
# The payload the browser receives: scores, labels, per-word timings, post text.
payload = [lf._clip_payload(c, i, t, words) for i, c in enumerate(chosen)]
print('payload clip 0:', {k: v for k, v in payload[0].items() if k not in ('words', 'text')})
print('payload clip 0 words:', payload[0]['words'][:5])
assert all(p['words'] for p in payload) and 0 <= payload[0]['score'] <= 100 and payload[0]['label'] in ('Strong', 'Good', 'Fair')
assert lf.score_payload(payload, kw, t, 'src', 'small')['source'] == 'src'
print('titles:', lf.suggest_titles(' '.join(w['text'] for w in words if 300 < w['start'] < 306)))
print('hashtags:', lf.suggest_hashtags('clutch insane no way', kw))
print('caption:', lf.suggest_caption('clutch insane no way. we were playing and then this guy clutch.', kw)[:200])
print('focus filter:', [c['start'] for c in lf.score_candidates(words, feat, t, {'count': 3, 'focus': 'clutch'})[0]][:3])
