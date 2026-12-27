"""Exercise a real service-worker upgrade with a second tab and an unsaved draft.

Run with Python Playwright and Chromium. Optional environment variables:
PREVIOUS_APP selects an existing old release directory. Otherwise the first
commit containing sw.js is archived locally. CHROMIUM_PATH selects Chromium.
"""
from contextlib import contextmanager
from datetime import datetime, timedelta
from http.server import ThreadingHTTPServer
import io
import os
from pathlib import Path
import re
import subprocess
import tarfile
import tempfile
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

import e2e

CURRENT = e2e.ROOT
SAVED = '更新前に保存した配信'
DRAFT = '編集中の配信・未保存'
SERVICE = 'Pococha'


@contextmanager
def previous_release():
    if 'PREVIOUS_APP' in os.environ:
        directory = os.environ['PREVIOUS_APP']
        if not directory or not (Path(directory) / 'sw.js').is_file():
            raise ValueError('PREVIOUS_APP must name an old release directory containing sw.js')
        yield Path(directory).resolve()
        return

    commits = subprocess.check_output(
        ['git', 'log', '--reverse', '--format=%H', '--', 'sw.js'],
        cwd=CURRENT, text=True,
    ).splitlines()
    if not commits or not re.fullmatch(r'(?:[0-9a-f]{40}|[0-9a-f]{64})', commits[0]):
        raise RuntimeError('Full release history or PREVIOUS_APP is required')
    archive = subprocess.check_output(['git', 'archive', '--format=tar', commits[0]], cwd=CURRENT)
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        # Only copy regular, flat web assets. No symlinks or archive-owned paths.
        with tarfile.open(fileobj=io.BytesIO(archive), mode='r:') as source:
            for item in source:
                if (not item.isfile() or not re.fullmatch(r'[A-Za-z0-9_-][A-Za-z0-9_.-]*', item.name)
                        or Path(item.name).suffix not in e2e.TYPES):
                    continue
                with source.extractfile(item) as data, (root / item.name).open('xb') as target:
                    target.write(data.read())
        if not all((root / name).is_file() for name in ('index.html', 'sw.js', 'profile.js')):
            raise RuntimeError('The first release is unavailable. Set PREVIOUS_APP explicitly.')
        yield root


class UpgradeStatic(e2e.Static):
    def do_GET(self):
        # A versioned update URL still refers to the same file on a static host.
        self.path = urlsplit(self.path).path
        super().do_GET()


def ready(page, url):
    expect(page.locator('#offline')).to_contain_text('オフライン対応', timeout=20000)
    page.wait_for_function('!!navigator.serviceWorker.controller')
    assert page.evaluate('navigator.serviceWorker.ready.then(r => r.scope)') == url
    return set(page.evaluate('caches.keys()'))


def check_release(page, url):
    keys = ready(page, url)
    expect(page.locator('#share')).to_be_visible()
    expect(page.locator('#share')).to_contain_text('共有')
    expect(page.locator('.kpi strong')).to_have_text(['1回', '—', '100人', '10人'])
    expect(page.locator('#trend .pointinfo')).to_contain_text(SAVED)
    page.locator('#theme').click()
    choices = page.locator('#dialog button[data-theme]')
    expect(choices).to_have_count(16)
    colors = ('pink','rose','gold','silver','blue','mint','purple','red')
    assert set(choices.evaluate_all('els => els.map(e => e.dataset.theme)')) == {
        f'{base}-{accent}' for base in ('black','white') for accent in colors
    }
    expect(page.locator('#dialog [data-theme=black-blue]')).to_have_attribute('aria-pressed', 'true')
    page.locator('#close').click()
    expect(page.locator('html')).to_have_attribute('data-theme','black-blue')
    assert page.evaluate("localStorage.getItem('live-analytics:theme')") == 'black-blue'
    page.locator('#nav [data-go=manage]').click()
    expect(page.locator('#servicepref')).to_contain_text(SERVICE)
    page.locator('#nav [data-go=history]').click()
    expect(page.locator('[data-edit]')).to_have_count(1)
    expect(page.locator('.history')).to_contain_text(SAVED)
    expect(page.locator('.history')).to_contain_text(SERVICE)
    return keys


def exercise(context, server, old_root):
    url = f'http://127.0.0.1:{server.server_port}{e2e.SCOPE}'
    errors = []
    context.on('page', lambda page: page.on('pageerror', lambda err: errors.append(str(err))))
    context.on('request', lambda req: errors.append('Unexpected request')
               if req.method != 'GET' or not req.url.startswith(url) else None)
    context.set_default_timeout(15000)

    e2e.ROOT = old_root
    old = context.new_page()
    old.goto(url)
    before = ready(old, url)
    assert before, 'Old release was not cached'
    old.evaluate("localStorage.setItem('live-analytics:theme', 'ocean')")
    old.locator('[data-app="1"]').click()
    old.locator('#nav [data-go=new]').click()
    expect(old.locator('.entry [name=app]')).to_have_value(SERVICE)
    yesterday = datetime.now(e2e.JST).date() - timedelta(days=1)
    for key, value in {'start': f'{yesterday}T20:00', 'title': SAVED,
                       'unique': '100', 'follows': '10'}.items():
        old.locator(f'.entry [name={key}]').fill(value)
    old.locator('[data-save]').first.click()
    expect(old.locator('.history')).to_contain_text(SAVED)
    old.locator('#nav [data-go=new]').click()
    draft = old.locator('.entry [name=title]')
    draft.fill(DRAFT)
    draft_node = draft.element_handle()
    old.on('framenavigated', lambda f: errors.append('Draft tab navigated') if f == old.main_frame else None)

    # Leave the old controlled document open. Only the update page may navigate.
    e2e.ROOT = CURRENT
    new = context.new_page()
    new.goto(url + 'update.html', wait_until='commit')
    new.wait_for_url(url, wait_until='domcontentloaded', timeout=30000)
    after = check_release(new, url)
    assert after and before.isdisjoint(after), 'The old app cache was not replaced'
    new.goto(url + 'update.html#bars', wait_until='commit')
    expect(new.locator('.demoalert')).to_be_visible(timeout=18000)
    expect(new.locator('#trend [data-bar]').first).to_be_visible()
    expect(new.locator('#mix .mix-wheel.finished')).to_be_visible()
    assert new.url == url
    new.reload()
    assert check_release(new, url) == after
    old.bring_to_front()
    expect(draft).to_have_value(DRAFT)
    assert draft_node.evaluate('field => field.isConnected'), 'Draft form was recreated'
    assert not errors and not server.denied, (errors, server.denied)
    print('PASS: automatic upgrade, 16 themes, legacy palette migration, saved record, preferred service and live draft')

    new.close()
    old.close()
    server.shutdown()
    server.server_close()
    context.set_offline(True)
    offline = context.new_page()
    assert server.socket.fileno() == -1 and not offline.evaluate('navigator.onLine')
    response = offline.goto(url)
    assert response.ok and response.from_service_worker
    assert check_release(offline, url) == after
    assert not errors and not server.denied, (errors, server.denied)
    print('PASS: new release and saved data reopened offline with the server stopped')


if __name__ == '__main__':
    with previous_release() as old_root, ThreadingHTTPServer(('127.0.0.1', 0), UpgradeStatic) as server:
        server.requests, server.denied = [], []
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
                try:
                    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, locale='ja-JP',
                                              is_mobile=True, has_touch=True, timezone_id='Asia/Tokyo')
                    exercise(ctx, server, old_root)
                finally:
                    browser.close()
        finally:
            e2e.ROOT = CURRENT
            if server.socket.fileno() != -1:
                server.shutdown()
