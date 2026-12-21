"""Real-browser watermark regression (v33); no mocked app scripts or network.

Run with an existing Playwright installation and Chromium/Chrome. Serves the
actual PC editor on loopback port 8766, never port 8765.
"""
import json, math, os, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from local_server import Handler, DIST

class TestServer(ThreadingHTTPServer):
    allow_reuse_address = False

fixture = json.loads(Path(__file__).with_name('watermark-presets.fixture.json').read_text(encoding='utf-8'))

def check_box(page):
    page.wait_for_function('watermark.box && watermark.asset')
    box = page.evaluate('watermark.box')
    for key, value in {'w':135, 'h':39, 'cx':540, 'cy':1522.56}.items():
        assert math.isclose(box[key], value, abs_tol=0.01), (key, box)

def check(page, viewport):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto('http://127.0.0.1:8766/', wait_until='load')
    page.wait_for_function('window.nstudioWatermark && watermark.asset && window.syncWatermarkUI')
    assert page.evaluate('pages.watermark[0]') == 'Watermark'
    assert page.evaluate('topTabs.find(t => t[0] === "text")[2].includes("watermark")')
    assert json.loads(page.evaluate('JSON.stringify(watermark.PRESETS, null, 1)')) == fixture
    if viewport['width'] <= 760:
        page.locator('#phonePicker').select_option('watermark')
    else:
        page.locator('#toptab_text').click()
        page.locator('#tab_watermark').click()
    panel = page.locator('#watermark')
    toggle = panel.locator('#wmEnabled')
    text = panel.locator('#wmText')
    v3 = panel.locator('.wmChip[data-preset="n1r0ntv-v3"]')
    expect(panel).to_be_visible()
    expect(toggle).not_to_be_checked()
    expect(v3).to_have_class('wmChip active')
    expect(panel.locator('#wmPreset')).to_have_value('n1r0ntv-v3')
    assert page.evaluate('watermark.save()') is None
    assert page.evaluate('projectSnapshot().watermark') is None
    toggle.check()
    check_box(page)
    text.fill('CUSTOM TEST')
    assert page.evaluate('watermark.state.style.text') == 'CUSTOM TEST'
    assert page.evaluate('watermark.state.style.asset') is None
    saved = page.evaluate('watermark.save()')
    assert saved['enabled'] and saved['style']['text'] == 'CUSTOM TEST'
    assert page.evaluate('projectSnapshot().watermark') == saved
    panel.locator('.wmChip[data-preset="clean"]').click()
    expect(panel.locator('#wmPreset')).to_have_value('clean')
    assert page.evaluate('watermark.state.style.blend') == 'normal'
    # Restore the actual serialized state and exercise the existing UI sync.
    page.evaluate('async v => { await watermark.restore(v); syncWatermarkUI(); draw(); }', saved)
    expect(text).to_have_value('CUSTOM TEST')
    expect(toggle).to_be_checked()
    assert page.evaluate('watermark.save()') == saved
    panel.locator('#wmRestoreV3').click()
    expect(v3).to_have_class('wmChip active')
    expect(text).to_have_value('N1R0NTV')
    check_box(page)
    toggle.uncheck()
    assert page.evaluate('watermark.save()') is None
    # Legacy project data may have no watermark field at all. Exercise the
    # actual project-restore hook rather than passing an artificial null field.
    toggle.check()
    page.evaluate('''async () => {
        window.__openingProject = {};
        try { await restoreTimelineMedia(null); }
        finally { window.__openingProject = null; }
    }''')
    expect(toggle).not_to_be_checked()
    assert page.evaluate('watermark.save()') is None
    assert not errors, errors
    print('Watermark registration, default, geometry, editing, preset, save and restore passed:', viewport, flush=True)

if __name__ == '__main__':
    with TestServer(('127.0.0.1', 8766), partial(Handler, directory=str(DIST))) as server:
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            with sync_playwright() as p:
                options = {'headless':True}
                if os.environ.get('CHROMIUM'):
                    options['executable_path'] = os.environ['CHROMIUM']
                elif sys.platform == 'win32':
                    options['channel'] = 'chrome'
                browser = p.chromium.launch(**options)
                try:
                    for viewport in [{'width':1440, 'height':900}, {'width':393, 'height':852}]:
                        page = browser.new_page(viewport=viewport)
                        try: check(page, viewport)
                        finally: page.close()
                finally:
                    browser.close()
        finally:
            server.shutdown()
            worker.join()
