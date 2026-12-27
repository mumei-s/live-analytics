"""End-to-end test of the deployable app at a local project path.
Requires Python Playwright and Chromium. Set CHROMIUM_PATH for a custom binary.
Run with python tests/e2e.py. All recordings and downloads use a fresh profile.
"""
import csv
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import mimetypes
import os
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SCOPE = '/live-analytics/'
TYPES = {'.css', '.js', '.html', '.webmanifest', '.svg', '.png', '.jpg', '.webp'}
JST = timezone(timedelta(hours=9))


class Static(BaseHTTPRequestHandler):
    """Serve only deployable static assets. Log bytes on the wire, not cache hits."""
    def do_GET(self):
        url = urlsplit(self.path)
        path = url.path.removeprefix(SCOPE) or 'index.html'
        file = ROOT / path
        if (not url.path.startswith(SCOPE) or '/' in path or file.suffix not in TYPES
                or not file.is_file() or url.query):
            self.server.denied.append(self.path)
            self.send_error(404)
            return
        data = file.read_bytes()
        kind = mimetypes.guess_type(path)[0] or 'application/octet-stream'
        self.server.requests.append((self.path, len(data)))
        self.send_response(200)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'public, max-age=600')
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


def record(page, values, logs=()):
    page.locator('#nav [data-go="new"]').click()
    page.locator('.advanced summary').click()
    for name, value in values.items():
        page.locator(f'.entry [name="{name}"]').fill(str(value))
    for log in logs:
        page.locator('[data-open-log]').click()
        for name, value in log.items():
            page.locator(f'.entry [name="log{name}"]').fill(str(value))
        page.locator('[data-apply-log]').click()
        expect(page.locator('[data-log-form]')).to_be_hidden()
    page.locator('[data-save]').first.click()
    expect(page.locator('.history')).to_be_visible()


def totals(page, count, logs):
    expect(page.locator('.mg-totals strong')).to_have_text([str(count), str(logs)])


def erase(page, *answers):
    seen = []

    def respond(dialog):
        index = len(seen)
        seen.append(dialog.message)
        if index < len(answers) and answers[index]:
            dialog.accept()
        else:
            dialog.dismiss()

    page.on('dialog', respond)
    try:
        page.locator('[data-act=erase]').click()
    finally:
        page.remove_listener('dialog', respond)
    assert len(seen) == len(answers), seen
    assert all(f'{i+1}/2' in value for i, value in enumerate(seen)), seen


def download(page, key):
    with page.expect_download() as event:
        page.locator(f'[data-act={key}]').click()
    return event.value.path().read_bytes()


def exercise(server, context):
    origin = f'http://127.0.0.1:{server.server_port}'
    url = origin + SCOPE
    errors, unexpected, browser_requests, widths = [], [], [], []

    def watch(req):
        browser_requests.append(req.url)
        if not (req.url.startswith(url) and req.method == 'GET'
                and not req.post_data and not urlsplit(req.url).query):
            unexpected.append((req.method, req.url))

    def open_page(controlled=False, offline=False):
        p = context.new_page()
        if offline:
            # The active worker may supply its own network state after navigation.
            assert not p.evaluate('navigator.onLine')
            assert server.socket.fileno() == -1
        p.on('pageerror', lambda err: errors.append(str(err)))
        p.on('websocket', lambda socket: unexpected.append(('websocket', socket.url)))
        response = p.goto(url)
        assert response.ok and response.from_service_worker == controlled
        expect(p.locator('#offline')).to_have_text('オフライン対応')
        p.wait_for_function('!!navigator.serviceWorker.controller')
        assert p.evaluate('navigator.serviceWorker.getRegistration().then(r=>r.scope)') == url
        return p

    def nav(name):
        page.locator(f'#nav [data-go="{name}"]').click()

    def tab(index):
        page.locator('.tabs button').nth(index).click()

    def count(n):
        expect(page.locator('.rangebar b')).to_have_text(f'{n} 配信')

    def chart():
        count(2)
        expect(page.locator('#trend .plot svg')).to_be_visible()
        expect(page.locator('.kpi strong')).to_have_text(['2回', '1.5時間', '150人', '15人'])
        expect(page.locator('#trend .pointinfo')).to_contain_text('夜の参加型')

    def inspect_width(label):
        for width in (320, 390, 1280):
            page.set_viewport_size({'width': width, 'height': 830})
            page.evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))')
            extra = page.evaluate('document.documentElement.scrollWidth - innerWidth')
            if extra > 0:
                widths.append((label, width, extra))
        page.set_viewport_size({'width': 390, 'height': 830})

    def upload(data):
        page.locator('input[data-kind=json]').set_input_files(
            {'name': 'history.json', 'mimeType': 'application/json', 'buffer': data})

    context.on('request', watch)
    context.set_default_timeout(7000)
    page = open_page()
    expect(page.locator('#demo')).to_be_visible()
    page.wait_for_load_state('networkidle')
    initial = server.requests.copy()
    print('First load incl. SW, no compression:', len(initial), 'GET,',
          sum(size for _, size in initial), 'body bytes')
    print('Initial paths:', ', '.join(path.removeprefix(SCOPE) or './' for path, _ in initial))
    inspect_width('welcome')
    page.locator('[data-app="0"]').click()
    expect(page.locator('#firstapp')).to_contain_text('TikTok LIVE')
    page.locator('#share').click()
    public_url = 'https://mumei-s.github.io/live-analytics/'
    expect(page.locator('.share-text')).to_have_text(public_url)
    context.grant_permissions(['clipboard-read','clipboard-write'])
    page.locator('#dialog [data-copy]').click()
    expect(page.locator('#dialog [role=status]')).to_have_text('コピーしました')
    assert page.evaluate('navigator.clipboard.readText()') == public_url
    page.locator('#close').click()
    page.locator('[data-notice]').click()
    expect(page.locator('.share-text')).to_contain_text('TikTok LIVE')
    page.locator('.notice-fields [name=platform]').fill('')
    expect(page.locator('.share-text')).not_to_contain_text('TikTok LIVE')
    page.locator('#close').click()
    page.locator('[data-pick]').click()
    inspect_width('app chooser')
    page.locator('.customservice input').fill('自由な配信アプリ')
    page.locator('.customservice button').click()
    nav('new')
    expect(page.locator('.entry [name=app]')).to_have_value('自由な配信アプリ')
    nav('dash')
    page.locator('[data-pick]').click()
    page.locator('#dialog [data-app="3"]').click()
    nav('new')
    expect(page.locator('.entry [name=app]')).to_have_value('YouTube Live')
    expect(page.locator('[data-service-tip]')).to_contain_text('アーカイブ')
    nav('dash')
    page.locator('#demo').click()
    expect(page.locator('.demoalert')).to_be_visible()
    expect(page.locator('#trend .plot svg')).to_be_visible()
    inspect_width('demo')
    page.locator('#share').click()
    page.locator('[data-share-mode=recap]').click()
    expect(page.locator('.share-body')).to_contain_text('デモの架空データは共有できません')
    expect(page.locator('.share-body canvas')).to_have_count(0)
    page.locator('#close').click()
    tab(4)
    expect(page.locator('.rp-chart')).to_be_visible()
    expect(page.locator('[data-rp-edit]')).to_have_count(0)
    page.locator('#toggle').click()
    nav('manage')
    totals(page, 0, 0)
    nav('history')
    expect(page.locator('[data-edit]')).to_have_count(0)

    today = datetime.now(JST).date()
    recent, older = today - timedelta(days=1), today - timedelta(days=10)
    record(page, dict(start=f'{older}T09:00', end=f'{older}T09:30', title='朝の雑談',
                      app='配信B', kind='雑談', unique=50, follows=5, comments=0,
                      amount=600, unit='pt', gifts=1))
    record(page, dict(start=f'{recent}T23:30', end=f'{today}T00:30', title='夜の参加型',
                      app='配信A', kind='参加型', unique=100, follows=10, comments=30,
                      amount=1200, unit='円', gifts=2, received=300, fresh=60, repeat=40,
                      watchMinutes=320.5, avgSeconds=120, impressions=400, clicks=80,
                      retentionStart=8, retentionEnd=6, chatters=15, gifters=2),
           [dict(Sec='1:00', CC=20, Event='企画開始', Follows=3),
            dict(Sec=60, Event='初見対応', Gifts=1, Amount=500),
            dict(Sec=120, CC=29, Event='見せ場')])
    expect(page.locator('[data-edit]')).to_have_count(2)
    page.locator('[data-replay]').first.click()
    expect(page.locator('[data-rp-list]')).to_contain_text('見せ場')
    page.locator('[data-go=history]').last.click()
    expect(page.locator('[data-edit]')).to_have_count(2)
    page.close()

    # A separate document has to load the real records through IndexedDB.
    page = open_page(controlled=True)
    chart()
    inspect_width('overview')
    page.locator('[data-share-results]').click()
    expect(page.locator('[data-share-mode=recap]')).to_have_attribute('aria-pressed','true')
    text = page.locator('.share-text').inner_text()
    assert '150人' in text and '15人' in text and '配信A' not in text and 'YouTube Live' not in text
    page.locator('#close').click()
    page.locator('#trend select').select_option('follows')
    expect(page.locator('#trend rect')).to_have_count(2)
    page.locator('.chartpoint button').first.click()
    expect(page.locator('.pointinfo')).to_contain_text('朝の雑談')
    for period, n in [('7', 1), ('30', 2), ('90', 2), ('all', 2)]:
        page.locator(f'[data-period="{period}"]').click()
        count(n)
    page.locator('[data-period=custom]').click()
    for key in ('from', 'to'):
        page.locator(f'#dialog [name={key}]').fill(recent.isoformat())
    page.locator('#dialog button.primary').click()
    count(1)
    expect(page.locator('#trend .pointinfo')).to_contain_text('夜の参加型')
    page.locator('[data-period="30"]').click()
    page.locator('#filter').click()
    filters = dict(app='配信A', kind='参加型', weekday=recent.strftime('%w'), hour='23', unit='円')
    for key, value in filters.items():
        page.locator(f'#dialog [name={key}]').select_option(value)
    page.locator('#dialog button.primary').click()
    count(1)
    expect(page.locator('.kpi strong')).to_have_text(['1回', '1時間', '100人', '10人'])
    page.locator('#share').click()
    page.locator('[data-share-mode=recap]').click()
    text = page.locator('.share-text').inner_text()
    assert '100人' in text and '10人' in text and '配信A' in text
    assert all(s not in text for s in ('夜の参加型','1,200','1200','300円','参加型','見せ場'))
    page.locator('.include-app input').uncheck()
    expect(page.locator('.share-text')).not_to_contain_text('配信A')
    page.locator('#close').click()
    tab(1)
    expect(page.locator('button.hm-cell')).to_have_count(1)
    page.locator('button.hm-cell').click()
    expect(page.locator('.hm-sessions')).to_contain_text('夜の参加型')
    page.locator('#close').click()
    inspect_width('heat')
    page.locator('#filter').click()
    page.locator('#dialog form button[type=button]').click()
    count(2)
    page.locator('#heat select').select_option('giftRate')
    expect(page.locator('.hm-body')).to_contain_text('混在')
    tab(2)
    expect(page.locator('.kpi strong')).to_have_text(['60人', '40人', '10%', '10人/時'])
    expect(page.locator('canvas.scatter')).to_be_visible()
    expect(page.locator('.deeper')).to_contain_text('75%')
    expect(page.locator('.deeper')).to_contain_text('20%')
    expect(page.locator('.deeper')).to_contain_text('15%')
    expect(page.locator('.deeper')).to_contain_text('2%')
    page.locator('#trend select').select_option('retention')
    expect(page.locator('.pointinfo')).to_contain_text('75 %')
    inspect_width('acquisition')
    tab(3)
    expect(page.locator('.unitrow')).to_have_count(2)
    expect(page.locator('.money')).to_contain_text('1,200 円')
    expect(page.locator('.money')).to_contain_text('600 pt')
    inspect_width('income')
    tab(4)
    expect(page.locator('[data-rp-list]')).to_contain_text('初見対応')
    inspect_width('timeline')
    page.locator('#toggle').click()
    expect(page.locator('.demoalert')).to_be_visible()
    nav('manage')
    totals(page, 2, 3)

    backup = download(page, 'backup')
    source = json.loads(backup)
    assert source['count'] == 2
    assert sum(len(r['logs']) for r in source['rows']) == 3
    assert all(not r['id'].startswith('demo-') for r in source['rows'])
    summary = csv.DictReader(io.StringIO(download(page, 'summary').decode('utf-8-sig')))
    assert {r['ギフト単位']: r['ギフト額'] for r in summary} == {'円':'1200', 'pt':'600'}
    erase(page, False)
    totals(page, 2, 3)
    erase(page, True, False)
    totals(page, 2, 3)
    expect(page.locator('#servicepref')).to_contain_text('YouTube Live')
    erase(page, True, True)
    expect(page.locator('#servicepref')).not_to_contain_text('YouTube Live')
    totals(page, 0, 0)
    upload(backup)
    expect(page.locator('[data-test=import-commit]')).to_be_enabled()
    page.locator('[data-act=cancel]').click()
    totals(page, 0, 0)
    upload(backup)
    page.locator('[data-test=import-commit]').click()
    totals(page, 2, 3)
    assert json.loads(download(page, 'backup'))['rows'] == source['rows']
    upload(backup)
    expect(page.locator('[data-test=import-commit]')).to_be_disabled()
    page.locator('[data-act=cancel]').click()
    totals(page, 2, 3)
    page.locator('#theme').click()
    expect(page.locator('#dialog [data-theme]')).to_have_count(16)
    expect(page.locator('#dialog [data-theme=white-pink]')).to_have_attribute('aria-pressed', 'true')
    page.locator('#close').click()
    expect(page.locator('html')).to_have_attribute('data-theme', 'white-pink')
    page.locator('#theme').click()
    page.locator('#dialog [data-theme=black-rose]').click()
    expect(page.locator('html')).to_have_attribute('data-surface', 'black')
    expect(page.locator('meta[name=theme-color]')).to_have_attribute('content', '#15111b')
    page.locator('#help').click()
    expect(page.locator('.glossary')).to_be_visible()
    page.locator('#close').click()
    page.close()

    # Check idle traffic with both browser events and actual HTTP server hits.
    page = open_page(controlled=True)
    chart()
    expect(page.locator('html')).to_have_attribute('data-theme', 'black-rose')
    page.wait_for_load_state('networkidle')
    # Chromium can defer its worker update check until after page networkidle.
    page.wait_for_timeout(2000)
    before = len(browser_requests)
    before_http = len(server.requests)
    page.wait_for_timeout(4000)
    assert len(browser_requests) == before, browser_requests[before:]
    assert len(server.requests) == before_http, server.requests[before_http:]
    assert not server.denied, server.denied
    assert not unexpected, unexpected
    # Each of the two new tabs may cause a browser-managed SW update check.
    further = server.requests[len(initial):]
    print('Further network hits after initial load:', further)
    assert len(further) <= 2 and all(path == SCOPE + 'sw.js' for path, _ in further), further
    print('External requests, uploads, idle requests (4 s): 0')
    page.close()
    server.shutdown()
    server.server_close()
    context.set_offline(True)
    page = open_page(controlled=True, offline=True)
    # All photo assets must decode without a network after the first install.
    assert page.evaluate("""() => Promise.all(['studio.webp','console.webp','stage.webp','grooves.webp'].map(async name => {
        const img = new Image();
        img.src = './' + name;
        await img.decode();
        return img.naturalWidth > 0;
    }))""") == [True] * 4
    chart()
    # Open the public demo from another tab with real records present.
    preview = context.new_page()
    preview.goto(url + '#demo')
    expect(preview.locator('.demoalert')).to_be_visible()
    expect(preview.locator('.mix-wheel.finished')).to_be_visible()
    expect(preview.locator('#trend .stage-photo')).to_have_attribute('href','./stage.webp')
    assert preview.url == url
    preview.reload()
    expect(preview.locator('.demoalert')).to_have_count(0)
    expect(preview.locator('.kpi strong')).to_have_text(['2回', '1.5時間', '150人', '15人'])
    preview.close()
    nav('manage')
    totals(page, 2, 3)
    nav('history')
    expect(page.locator('[data-edit]')).to_have_count(2)
    page.locator('[data-replay]').first.click()
    expect(page.locator('[data-rp-list]')).to_contain_text('初見対応')
    assert not errors, errors
    assert not unexpected, unexpected
    assert not widths, widths
    print('PASS: dashboard, filters, demo isolation, JSON, CSV, delete/cancel, restart with server shut down')


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), Static) as local:
        local.requests, local.denied = [], []
        Thread(target=local.serve_forever, daemon=True).start()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
            context = browser.new_context(viewport={'width': 390, 'height': 830},
                                          locale='ja-JP', timezone_id='America/New_York')
            try:
                exercise(local, context)
            finally:
                browser.close()
