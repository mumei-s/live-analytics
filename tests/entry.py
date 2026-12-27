"""Chromium による記録・履歴テスト。Playwright の実行環境で python tests/entry.py。
CHROMIUM_PATH を指定した場合はその実行ファイルを使用。外部接続や本番データは不要。
"""
import os
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PAGE = """<!doctype html><html lang="ja"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/style.css">
<link rel="stylesheet" href="/entry.css">
<link rel="stylesheet" href="/manage.css">
<main class="shell"><div id="mount"></div></main>
<script type="module">
import {editor,historyList} from './entry.js';
import {load,save} from './data.js';
const mount = document.getElementById('mount');
const db = await load();
window.rows = db.rows;
const commit = async next => {
  if (window.fail) throw Error('テスト用の保存失敗');
  db.revision = await save(next,db.revision);
  window.rows = next;
};
function go(view,id){
  const rows = window.rows;
  const opts = {rows,row:rows.find(r=>r.id===id),commit,go};
  if (view==='history') historyList(mount,opts);
  else editor(mount,opts);
}
go('history');
</script></html>"""


def serve(route):
    url = urlparse(route.request.url)
    name = url.path[1:]
    if url.hostname != 'localhost':
        route.abort()
    elif not name:
        route.fulfill(content_type='text/html', body=PAGE)
    elif name in ['entry.js', 'profile.js', 'ui.js', 'entry.css', 'manage.css', 'style.css', 'data.js', 'metrics.js']:
        mime = 'text/css' if name.endswith('.css') else 'text/javascript'
        route.fulfill(content_type=mime, body=(ROOT / name).read_text(encoding='utf-8'))
    else:
        route.abort()


def run(page):
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.route('**/*', serve)
    page.goto('http://localhost/')

    def field(name, value):
        page.locator('[name=' + name + ']').fill(str(value))

    def click(key):
        page.locator('[data-' + key + ']').first.click()

    def check_width():
        for width in (320, 390, 620, 720, 850, 1120, 1366):
            page.set_viewport_size({'width': width, 'height': 760})
            assert page.evaluate('document.documentElement.scrollWidth === innerWidth'), width
        page.set_viewport_size({'width': 320, 'height': 760})

    # 空の状態から必須項目のみで保存し、再読込。
    click('create')
    field('start', '2026-12-27T23:30')
    click('save')
    page.locator('[data-edit]').wait_for()
    page.reload()
    click('edit')
    assert page.evaluate("window.rows[0].views === null && window.rows[0].end === ''")
    values = dict(end='2026-12-28T00:30', app='アプリ', kind='初見歓迎', source='公式集計',
                  title='長いタイトル'+'a'*125, views='０', peak=11, avg='8.2', unique=100,
                  follows=10, unit='円', amount=1200, memo='<img src=x onerror=alert(1)>')
    for key, value in values.items():
        field(key, value)
    assert page.locator('[data-duration]').inner_text() == '01:00:00'

    # 同時刻の2ログ。公式集計と増分は独立。
    click('open-log')
    field('logCC', 10)
    field('logSec', '1:20')
    field('logEvent', '企画開始')
    field('logAmount', 79)
    check_width()
    click('apply-log')
    click('open-log')
    field('logFollows', 3)
    field('logSec', 80)
    click('apply-log')
    field('follows', '-5')
    click('save')
    assert page.locator('[data-row-error]').is_visible()
    field('follows', 10)
    click('save')
    page.locator('summary').click()
    record, = page.evaluate('window.rows')
    assert [log['sec'] for log in record['logs']] == [80, 80]
    assert record['views'] == 0 and record['gifts'] is None
    assert record['amount'] == 1200 and record['follows'] == 10
    assert page.locator('img').count() == 0
    check_width()

    # 終了日時の範囲、削除、失敗後も入力を維持したまま再保存。
    click('edit')
    click('edit-log')
    field('logSec', 3601)
    click('apply-log')
    assert page.locator('[data-log-error]').is_visible()
    field('logSec', 3600)
    click('apply-log')
    page.once('dialog', lambda d: d.accept())
    click('delete-log')
    page.evaluate('window.fail=true')
    click('save')
    assert page.locator('[data-row-error]').is_visible()
    assert page.evaluate('window.rows[0].logs.length === 2')
    page.evaluate('window.fail=false')
    click('stay')
    page.wait_for_function('window.rows[0].logs.length === 1')
    page.reload()
    page.locator('[data-edit]').wait_for()
    assert page.evaluate('window.rows[0].logs[0].sec === 3600')

    # 設定だけを再利用。重複と削除をキャンセルして件数を確認。
    click('create')
    click('reuse')
    assert page.locator('[name=app]').input_value() == 'アプリ'
    assert page.locator('[name=unique]').input_value() == ''
    field('start', '2026-12-27T23:30')
    page.once('dialog', lambda d: d.dismiss())
    click('save')
    assert page.evaluate('window.rows.length === 1')
    field('start', '2026-12-28T12:00')
    click('save')
    page.wait_for_function('window.rows.length === 2')
    search = page.locator('.history input')
    search.fill('長いタイトル')
    assert page.locator('[data-edit]').count() == 1
    search.fill('')
    page.once('dialog', lambda d: d.dismiss())
    click('delete')
    assert page.evaluate('window.rows.length === 2')
    page.once('dialog', lambda d: d.accept())
    click('delete')
    page.wait_for_function('window.rows.length === 1')
    page.reload()
    page.locator('[data-edit]').wait_for()
    assert page.evaluate('window.rows.length === 1 && window.rows[0].amount === 1200')
    assert not errors, errors


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
        page = browser.new_page(viewport={'width': 320, 'height': 760}, locale='ja-JP',
                                timezone_id='America/Los_Angeles')
        run(page)
        print('PASS: 記録・履歴・IndexedDB 再読込・7画面幅')
        browser.close()
