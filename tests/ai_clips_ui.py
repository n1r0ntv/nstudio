"""AI Clips panel UI regression (mock fetch, fake media) — same harness as progress_ui.py.
Run: python tests\\ai_clips_ui.py   (needs Playwright + a Chromium; see CHROMIUM env below)
Checks: tab wiring, Install button visibility from /status, link validation + permission
confirm, analyse -> poll -> clip list render, selection -> Export selected, Edit in
timeline handoff, settings reset, and that every pre-existing page is still reachable.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json, os, re
root = Path(__file__).resolve().parents[1] / 'dist'
html = (re.sub(r'<script src=".*?"></script>', '', (root / 'index.html').read_text(encoding='utf-8'))
        .replace('<link rel="stylesheet" href="studio.css?v=32" />', '<style>' + (root / 'studio.css').read_text(encoding='utf-8') + '</style>'))
SCRIPTS = ['progress.js', 'edit.js', 'captions.js', 'engine.js', 'studio.js', 'gameplay.js', 'workspace.js', 'integrations.js', 'banner-presets.js',
           'timeline-audio.js', 'music.js', 'manual-editor.js', 'shortcuts.js', 'recovery.js', 'segment-editor.js', 'caption-timeline.js',
           'emoji-data.js', 'text-tools.js', 'publish-workspace.js', 'quick-actions.js', 'phone.js', 'kick-browser-v24.js', 'ai-clips.js', 'ai-clips-edit.js']
SOURCE = {'id': 'a' * 32, 'title': 'Fake long video', 'duration': 120.5, 'bytes': 5_000_000, 'url': None, 'dimensions': {'width': 640, 'height': 360}}
LONG_TEXT = ' '.join(f'word{i}' for i in range(120))   # > 280 chars: exercises the excerpt cut (the rsplit bug)
CLIPS = [{'id': 'clip-' + str(i), 'index': i + 1, 'start': 10.0 * i + 5, 'end': 10.0 * i + 25, 'length': 20.0, 'score': 70 - i * 10,
          'label': ['Strong', 'Good', 'Fair'][min(i, 2)], 'text': LONG_TEXT, 'hook': 'Insane clutch.',
          'words': [{'s': 0.0, 'e': 1.0, 't': 'Insane'}, {'s': 1.0, 'e': 2.0, 't': 'clutch.'}], 'track': [],
          'parts': {'Pace': 60, 'Energy': 40, 'Hook': 100, 'Focus': 0}, 'titles': ['Insane clutch.'], 'hashtags': ['#clutch', '#fyp'], 'caption': 'Insane clutch.'} for i in range(3)]
# A deliberately malformed clip must never stop the others from rendering.
BAD_CLIP = {'id': 'clip-bad', 'text': None, 'words': 'not-a-list', 'parts': None, 'titles': None, 'hashtags': {}, 'start': 'x'}
RESULT = {'source': SOURCE['id'], 'title': SOURCE['title'], 'duration': 120.5, 'language': 'en', 'model': 'small', 'clips': CLIPS + [BAD_CLIP], 'keywords': [], 'settings': {'reframe': False}, 'width': 640, 'height': 360, 'reframe_error': None}

MOCK = r'''
(() => {
  window.__calls = []; window.__confirms = []; window.confirm = (m) => { window.__confirms.push(m); return true; };
  window.__toolsReady = true; window.__jobState = 'running'; window.__polls = 0;
  const media = new Blob([new Uint8Array(2048)], {type: 'video/mp4'});
  window.fetch = async (url, opts = {}) => {
    const u = String(url); window.__calls.push(u);
    const json = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'Content-Type': 'application/json'}});
    if (u.endsWith('/api/longform/status')) return json({ok: true, tools: {ready: window.__toolsReady, missing: window.__toolsReady ? [] : ['numpy']}, models: []});
    if (u.endsWith('/api/longform/sources')) {
      // Like the real server: each source carries a summary of its latest finished analysis.
      const sources = (window.__sources || []).map(s => { const a = window.__analyses && window.__analyses[s.id]; return a ? {...s, analysis: {id: a.id, model: 'small', clips: a.result.clips.length, score: Math.max(...a.result.clips.map(c => c.score)), language: 'en'}} : {...s, analysis: null}; });
      return json({ok: true, sources});
    }
    if (u.endsWith('/api/longform/import')) { window.__jobId = 'b' * 32; return json({ok: true, job: window.__jobId}); }
    if (u.includes('/api/longform/job/')) {
      window.__polls++;
      const id = u.split('/').pop();
      // A restored history analysis is served by id, like the real server.
      for (const a of Object.values(window.__analyses || {})) if (a.id === id) return json({ok: true, job: {state: 'done', progress: 1, message: 'Done', result: a.result}});
      return json({ok: true, job: {state: window.__jobState, progress: window.__jobState === 'done' ? 1 : 0.4, message: window.__jobState === 'done' ? 'Done' : 'Transcribing · 40%', result: window.__jobState === 'done' ? window.__result : undefined}});
    }
    if (u.includes('/api/longform/analyze')) { window.__jobId = 'c' * 32; return json({ok: true, job: window.__jobId}); }
    if (u.endsWith('/api/longform/cancel')) { window.__jobState = 'error'; return json({ok: true, job: {state: 'error'}}); }
    if (u.endsWith('/api/longform/delete')) {
      const body = JSON.parse(opts.body || '{}');
      if (body.all) { window.__sources = []; window.__analyses = {}; return json({ok: true, removed: 1}); }
      window.__sources = (window.__sources || []).filter(s => s.id !== body.source); delete (window.__analyses || {})[body.source]; return json({ok: true});
    }
    if (u.includes('/api/longform/media/')) return new Response(media, {status: 200, headers: {'Content-Type': 'video/mp4', 'Content-Length': '2048'}});
    if (u.endsWith('/api/longform/tools/install')) { window.__toolsReady = true; return json({ready: true, missing: []}); }
    return new Response('{}', {status: 404});
  };
  // The editor cannot decode the fake bytes; make load() succeed for the handoff test.
  window.__fakeLoad = async (n, file, label) => { window.__loaded = {n, name: file.name, label, sourceId: file.nstudioSourceId}; return true; };
})();
'''

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROMIUM', '/usr/bin/chromium'), headless=True, args=['--no-sandbox'])
    for viewport in [{'width': 1600, 'height': 960}, {'width': 1366, 'height': 768}, {'width': 393, 'height': 852}]:
        page = b.new_page(viewport=viewport); errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.set_content(html)
        page.add_script_tag(content=MOCK)
        for name in SCRIPTS:
            code = (root / name).read_text(encoding='utf-8')
            if name == 'studio.js':
                code = code.replace('const MB = import("./media.mjs");', 'const MB = Promise.resolve({});').replace('document.fonts.load("54px " + name)', 'Promise.resolve()')
            page.add_script_tag(content=code)
        page.wait_for_function("typeof pages === 'object'")
        # 1. Tab wiring: six top tabs, AI Studio present, AI Clips page registered.
        assert page.evaluate("topTabs.map(t => t[1]).join()") == 'Media,Text,Audio,Effects,AI Studio,Export'
        assert page.evaluate("pages.aiClips[0]") == 'AI Clips'
        # 2. Every page (old and new) is reachable through tab().
        for pid in page.evaluate("Object.keys(pages)"):
            page.evaluate(f"tab('{pid}')")
            shown = page.evaluate("[...Object.keys(pages)].filter(k => !document.getElementById(k).hidden)")
            assert shown == [pid], (pid, shown)
        page.evaluate("tab('aiClips')")
        assert page.evaluate("document.querySelector('main').classList.contains('fullWidth') && currentTopTab === 'ai'")
        # 3. Install button follows /status; tools-ready hides it.
        page.wait_for_function("document.getElementById('aiClipToolsNote').textContent.length > 0")
        assert page.locator('#aiClipInstall').is_hidden()
        assert page.locator('#aiClipAnalyse').is_disabled()
        # 4. Link import: validation, permission confirm, job poll, then the source is adopted.
        page.evaluate("window.__jobState = 'done'; window.__result = undefined")
        page.fill('#aiClipLink', 'http://insecure.example/x')
        page.click('#aiClipImport')
        assert 'https' in page.locator('#aiClipStatus').inner_text()
        page.fill('#aiClipLink', 'https://youtu.be/abc')
        page.click('#aiClipImport')
        page.wait_for_function("window.__confirms.some(m => /may download/.test(m))")
        page.wait_for_function("!document.getElementById('aiClipAnalyse').disabled", timeout=5000)
        assert page.evaluate("window.__polls") >= 1
        # 5. Analyse -> poll -> clip list.
        page.evaluate("window.__jobState = 'running'; window.__result = undefined")
        page.click('#aiClipAnalyse')
        page.wait_for_function("!document.getElementById('aiClipCancel').hidden", timeout=3000)
        assert page.locator('#aiClipProgress').get_attribute('value') == '40' or page.evaluate("document.getElementById('aiClipProgress').value") == 40
        page.evaluate("window.__result = " + json.dumps(RESULT) + "; window.__jobState = 'done'")
        page.wait_for_function("document.querySelectorAll('.aiClipCard').length === 4", timeout=5000)
        assert 'Found 4 clips' in page.locator('#aiClipStatus').inner_text()
        assert page.locator('#aiClipCancel').is_hidden() and page.locator('#aiClipProgress').is_hidden()
        card = page.locator('.aiClipCard').first
        assert card.locator('.aiClipScore').inner_text().startswith('70') and 'Strong' in card.locator('.aiClipScore').inner_text()
        assert re.search(r'#t=5(\.0)?$', card.locator('video').get_attribute('src'))   # the browser normalises 5.0 -> 5
        # Long transcripts are cut on a word boundary (regression: a Python-only rsplit used to throw here).
        excerpt = card.locator('.aiClipExcerpt').inner_text()
        assert excerpt.endswith('…') and len(excerpt) < 300 and ' ' in excerpt, excerpt
        # The malformed clip renders with safe defaults instead of breaking the list.
        bad = page.locator('.aiClipCard').last
        assert '(no speech recognised in this clip)' in bad.locator('.aiClipExcerpt').inner_text()
        assert 'Clip 4' in bad.locator('b').first.inner_text() and '0 s' in bad.locator('.aiClipLength').inner_text()
        # 6. Selection drives Export selected; Select all ticks everything.
        page.click('#aiClipExportSelected')
        page.wait_for_function("window.__confirms.some(m => /Export 0 clips/.test(m))")  # nothing ticked -> hint, no run
        assert page.evaluate("window.__calls.filter(u => u.includes('/media/')).length") == 0
        page.locator('.aiClipCard').nth(1).locator('input[type=checkbox]').check()
        assert page.locator('#aiClipExportSelected').inner_text().startswith('Export selected (1)')
        page.check('#aiClipSelectAll')
        assert page.locator('#aiClipExportSelected').inner_text().startswith('Export selected (4)')
        # 7. Edit in timeline hands the clip to the editor bridge with the source id tagged on the File.
        page.evaluate("load = window.__fakeLoad")
        page.locator('.aiClipCard').nth(2).locator('.aiClipActions .primary').click()
        page.wait_for_function("window.__loaded && window.__loaded.sourceId === '" + SOURCE['id'] + "'", timeout=5000)
        assert page.evaluate("window.__loaded.label").endswith('clip 3')
        page.wait_for_function("currentTopTab === 'media'", timeout=3000)
        assert page.evaluate("$('msg').textContent").startswith('Clip 3 is on the timeline')
        # 8. Settings reset keeps the source and clips.
        page.evaluate("tab('aiClips'); document.getElementById('aiClipCount').value = 25; document.getElementById('aiClipModel').value = 'large'")
        page.click('#reset_aiClips')
        assert page.evaluate("document.getElementById('aiClipCount').value") == '10' and page.evaluate("document.getElementById('aiClipModel').value") == 'small'
        assert page.evaluate("document.querySelectorAll('.aiClipCard').length") == 4
        # 8b. History: a finished analysis is remembered, the row is collapsed, click shows/hides its clips.
        page.evaluate("window.__sources = [{id: '" + SOURCE['id'] + "', title: 'Fake long video', duration: 120.5, bytes: 5e6, url: null, dimensions: None, started: 1}]; window.__analyses = {}; window.__analyses['" + SOURCE['id'] + "'] = {id: 'd' * 32, result: window.__RESULT}")
        page.wait_for_function("document.querySelectorAll('.aiHistoryRow').length === 1", timeout=5000)
        row = page.locator('.aiHistoryRow').first
        assert '4 clips' in row.locator('.aiHistoryText').inner_text()
        assert row.get_attribute('class').find('open') < 0 and row.locator('.aiHistoryClips').count() == 0
        row.locator('.aiHistoryToggle').click()
        page.wait_for_function("document.querySelectorAll('.aiHistoryClips .aiClipCard').length === 4", timeout=5000)
        assert row.locator('.aiHistoryToggle').get_attribute('aria-expanded') == 'true'
        assert row.locator('.aiHistoryClips input[type=checkbox]').count() == 0       # no batch ticks in history
        row.locator('.aiHistoryToggle').click(); page.wait_for_function("document.querySelectorAll('.aiHistoryClips').length === 0", timeout=5000)
        # 8c. Delete history: decline keeps it, confirm clears it.
        page.evaluate("window.__answer = false; window.confirm = (m) => { window.__confirms.push(m); return window.__answer; }")
        page.click('#aiClipClearHistory'); page.wait_for_timeout(200)
        assert page.locator('.aiHistoryRow').count() == 1 and any('Delete history' in m for m in page.evaluate('window.__confirms'))
        page.evaluate("window.__answer = true"); page.click('#aiClipClearHistory')
        page.wait_for_function("document.querySelector('.aiHistory').hidden && document.querySelectorAll('.aiHistoryRow').length === 0", timeout=5000)
        assert page.locator('#aiClipList .aiClipCard').count() == 0 and 'History deleted' in page.locator('#aiClipStatus').inner_text()
        # 9. Cancel calls the cancel route.
        page.evaluate("window.__jobState = 'running'")
        page.click('#aiClipAnalyse'); page.wait_for_function("!document.getElementById('aiClipCancel').hidden", timeout=3000)
        page.click('#aiClipCancel'); page.wait_for_function("window.__calls.includes('/api/longform/cancel')", timeout=3000)
        page.wait_for_function("document.getElementById('aiClipCancel').hidden", timeout=5000)
        # 10. Phone: full tool page with 42px targets.
        if viewport['width'] <= 760:
            page.evaluate("document.getElementById('phonePicker').value = 'aiClips'; document.getElementById('phonePicker').dispatchEvent(new Event('change'))")
            page.wait_for_function("document.querySelector('main').classList.contains('toolsOpen')")
            for sel in ['#aiClipImport', '#aiClipAnalyse', '#aiClipRemove', '.aiClipActions .primary', '#aiClips .kickChips button']:
                assert page.locator(sel).first.bounding_box()['height'] >= 42, (sel, page.locator(sel).first.bounding_box())
            assert page.evaluate("getComputedStyle(document.querySelector('.aiClipBody')).gridTemplateColumns.split(' ').length") == 1
            assert not page.evaluate("document.documentElement.scrollWidth > innerWidth")
        assert not errors, errors
        page.close(); print('AI Clips UI passed:', viewport, flush=True)
    b.close()
