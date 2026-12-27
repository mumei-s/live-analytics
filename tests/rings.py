"""Composition chart regression tests in Chromium and mobile WebKit.

Run python3 tests/rings.py with Python Playwright and both engines installed.
CHROMIUM_PATH and WEBKIT_PATH may select custom executables. All records are
synthetic, with a new browser profile and a loopback-only server per engine.
"""
from datetime import datetime, timedelta
from http.server import ThreadingHTTPServer
import os
import re
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from e2e import JST, SCOPE, Static, record


def widths(page, selector='#mix'):
    """Check the document and local component; a clipped container also fails."""
    for width, height in ((320, 568), (390, 844)):
        page.set_viewport_size({'width': width, 'height': height})
        page.evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))')
        overflow = page.locator(selector).evaluate("""el => {
            const r = el.getBoundingClientRect();
            return Math.max(document.documentElement.scrollWidth - innerWidth,
                            el.scrollWidth - el.clientWidth, -r.left, r.right - innerWidth);
        }""")
        assert overflow <= 1, (selector, width, overflow)


def save_chart(page):
    page.locator('#mix [data-ring-save-open]').tap()
    card = page.locator('#dialog [data-ring-card]')
    canvas = card.locator('canvas')
    expect(canvas).to_be_visible()
    assert canvas.evaluate('c=>[c.width,c.height]') == [1200, 630]
    # The audience card should contain only the aggregated pair, never session titles.
    alt = canvas.get_attribute('aria-label') or ''
    assert '60%' in alt and '40%' in alt and '検証用' not in alt, alt
    widths(page, '#dialog')
    save = card.locator('[data-ring-save]')
    expect(save).to_be_visible()
    with page.expect_download() as event:
        save.tap()
    download = event.value
    png = download.path().read_bytes()
    assert png.startswith(b'\x89PNG\r\n\x1a\n') and png[12:16] == b'IHDR'
    assert (int.from_bytes(png[16:20], 'big'), int.from_bytes(png[20:24], 'big')) == (1200, 630)
    page.locator('#close').tap()
    expect(page.locator('#dialog')).to_be_hidden()


def exercise(context, server):
    url = f'http://127.0.0.1:{server.server_port}{SCOPE}'
    errors = []

    def watch(request):
        if request.url.startswith('blob:'):
            return
        if request.method != 'GET' or not request.url.startswith(url) or request.post_data:
            errors.append(('unexpected request', request.method, request.url))

    context.on('request', watch)
    context.set_default_timeout(10000)
    page = context.new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url)
    mix = page.locator('#mix')
    group = mix.locator('[data-mix-group]')
    key = mix.locator('[data-mix-key]')
    slices = mix.locator('[data-slice]:visible')
    sectors = mix.locator('svg [data-sector]')
    info = mix.locator('[data-mix-info]')

    def check_total(expected):
        element = mix.locator('[data-ring-total]')
        expect(element).to_be_visible()
        amount = element.inner_text().strip().replace(',', '')
        assert float(amount) == expected, (amount, expected)

    page.locator('#demo').tap()
    expect(page.locator('.demoalert')).to_be_visible()
    expect(mix).to_be_visible()
    expect(slices.first).to_be_visible()
    expect(mix.locator('[data-ring-save-open]')).to_be_hidden()
    widths(page)
    page.locator('#toggle').tap()
    expect(page.locator('#demo')).to_be_visible()

    today = datetime.now(JST).date()
    older = today - timedelta(days=10)
    recent = today - timedelta(days=1)
    record(page, dict(start=f'{older}T09:00', end=f'{older}T09:30', title='検証用の朝枠',
                      kind='雑談', app='配信B', follows=5, unique=50, fresh=30, amount=600, unit='pt'))
    record(page, dict(start=f'{recent}T20:00', end=f'{recent}T21:00', title='検証用の夜枠',
                      kind='参加型', app='配信A', follows=10, unique=100, fresh=60, repeat=40,
                      amount=1200, unit='円'))
    page.locator('#nav [data-go=dash]').tap()
    expect(page.locator('.tabs button').first).to_have_attribute('aria-pressed', 'true')
    group.select_option('audience')
    check_total(100)
    expect(slices).to_have_count(2)
    expect(sectors).to_have_count(2)
    # The actual SVG arc lengths should agree with the percentages on the buttons.
    lengths = sectors.evaluate_all('paths => paths.map(p => p.getTotalLength())')
    assert abs(lengths[0] / sum(lengths) - 0.60) < 0.001, lengths
    sectors.nth(1).dispatch_event('click')
    expect(info).to_contain_text('リピーター')
    expect(slices.nth(1)).to_have_attribute('aria-pressed', 'true')
    expect(mix).to_contain_text(re.compile(r'有効\s*1\s*/\s*2'))
    for label, value in [('新規', '60'), ('リピーター', '40')]:
        expect(slices.filter(has_text=label)).to_contain_text(re.compile(value+r'(?:\.0+)?\s*%'))
    widths(page)
    save_chart(page)

    group.select_option('kind')
    key.select_option('follows')
    check_total(15)
    expect(slices).to_have_count(2)
    slices.filter(has_text='参加型').tap()
    expect(info).to_contain_text('配信時間の割合との差')
    expect(info.locator('.mix-ratio b')).to_have_text(['66.67%', '66.67%'])
    first = info.inner_text()
    slices.filter(has_text='雑談').tap()
    expect(info).not_to_have_text(first)
    expect(slices.filter(has_text='雑談')).to_have_attribute('aria-pressed', 'true')
    mix.locator('[data-mix-open]').tap()
    details = page.locator('#dialog .dlist')
    expect(details).to_contain_text('検証用の朝枠')
    expect(details).not_to_contain_text('検証用の夜枠')
    widths(page, '#dialog')
    page.locator('#close').tap()

    page.locator('[data-period="7"]').tap()
    check_total(10)
    expect(slices).to_have_count(1)
    expect(sectors).to_have_count(1)
    expect(slices.first).to_contain_text('参加型')
    page.locator('[data-period="30"]').tap()
    check_total(15)
    expect(slices).to_have_count(2)
    for dimension, label in [('app', '配信A'), ('slot', '18〜20時台'),
                             ('weekday', '日月火水木金土'[int(recent.strftime('%w'))]+'曜日')]:
        group.select_option(dimension)
        expect(slices).to_have_count(2)
        expect(slices.filter(has_text=label)).to_have_count(1)
        check_total(15)
        widths(page)

    group.select_option('kind')
    key.select_option('hours')
    check_total(1.5)
    key.select_option('amount')
    unit = mix.locator('[data-mix-unit]')
    expect(unit).to_be_visible()
    expect(slices).to_have_count(0)
    expect(sectors).to_have_count(0)
    expect(mix.locator('[data-ring-total]')).to_be_hidden()
    widths(page)
    for symbol, total, name in [('円', 1200, '参加型'), ('pt', 600, '雑談')]:
        unit.select_option(symbol)
        check_total(total)
        expect(slices).to_have_count(1)
        expect(slices.first).to_contain_text(name)
        widths(page)
    assert not errors and not server.denied, (errors, server.denied)


if __name__ == '__main__':
    with sync_playwright() as pw:
        for engine in ('chromium', 'webkit'):
            runtime = getattr(pw, engine)
            executable = os.getenv(engine.upper() + '_PATH') or runtime.executable_path
            browser = runtime.launch(executable_path=executable)
            try:
                with ThreadingHTTPServer(('127.0.0.1', 0), Static) as server:
                    server.requests, server.denied = [], []
                    Thread(target=server.serve_forever, daemon=True).start()
                    try:
                        device = pw.devices['iPhone 13'] if engine == 'webkit' else {
                            'viewport': {'width': 390, 'height': 844}, 'is_mobile': True, 'has_touch': True}
                        ctx = browser.new_context(**device, accept_downloads=True, locale='ja-JP',
                                                  timezone_id='Asia/Tokyo')
                        exercise(ctx, server)
                        ctx.close()
                        print('PASS', engine, 'composition, periods, units, PNG, 320px/390px')
                    finally:
                        server.shutdown()
            finally:
                browser.close()
