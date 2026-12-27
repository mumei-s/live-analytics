"""Stress the visible charts and theme changes with real, local-only interactions."""
from datetime import datetime, timedelta
from http.server import ThreadingHTTPServer
import math
import os
import re
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from e2e import JST, SCOPE, Static, record


def layout(page, width):
    page.set_viewport_size({'width': width, 'height': 844})
    # The chart's ResizeObserver schedules a second frame to update the SVG.
    page.evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))')
    for selector in ('html', '#trend', '#mix'):
        item = page.locator(selector)
        expect(item).to_be_visible()
        overflow = item.evaluate("""el => {
            const r = el.getBoundingClientRect();
            return Math.max(el.scrollWidth-el.clientWidth, -r.left, r.right-innerWidth)
        }""")
        assert overflow <= 1, (width, selector, overflow)
        if selector != 'html':
            assert not re.search(r'NaN|Infinity|undefined', item.inner_text()), selector


def check_motion(page):
    """Exercise both the OS preference and the persistent in-app override."""
    root = page.locator('html')
    select = page.locator('#dialog select[data-motion-select]')
    trend = page.locator('#trend')

    def choose(old, new):
        page.locator('#theme').tap()
        expect(select).to_have_value(old)
        select.select_option(new)
        page.locator('#close').tap()

    def check(enabled):
        expect(root).to_have_attribute('data-motion', 'on' if enabled else 'off')
        trend.evaluate("el=>el.scrollIntoView({block:'center'})")
        expect(trend).to_be_in_viewport()
        expect(page.locator('#trend.in-light')).to_have_count(1 if enabled else 0)
        animation = re.compile(r'^(?!none$).+') if enabled else 'none'
        expect(trend.locator('.gem-run').first).to_have_css('animation-name', animation)
        trend.locator('select').select_option('comments')
        expect(trend.locator('.gem-glass').first).to_have_css('animation-name', animation)
        expect(trend.locator('.gem-flare').first).to_have_css('animation-name', animation)
        trend.locator('select').select_option('unique')
        for host, element in (('#mix', '.flare'), ('.cover', '.stream')):
            target = page.locator(host)
            target.evaluate("el=>el.scrollIntoView({block:'center'})")
            expect(target.locator(element).first).to_have_css('animation-name', animation)

    page.emulate_media(reduced_motion='reduce')
    check(False)
    page.emulate_media(reduced_motion='no-preference')
    check(True)
    choose('auto', 'off')
    check(False)
    page.reload()
    expect(root).to_have_attribute('data-motion', 'off')
    page.locator('#demo').tap()
    check(False)
    choose('off', 'on')
    check(True)
    page.locator('footer').evaluate("el=>el.scrollIntoView({block:'end'})")
    expect(trend).not_to_be_in_viewport()
    expect(page.locator('#trend.in-light')).to_have_count(0)
    choose('on', 'auto')
    page.emulate_media(reduced_motion='reduce')
    check(False)
    page.emulate_media(reduced_motion='no-preference')
    check(True)


def disc_sample(mix):
    """Check the reflective top, front wall and open centre independently."""
    expect(mix.locator('.mix-wheel.finished')).to_be_visible()
    image = mix.locator('canvas').evaluate('''c => {
        const d=c.getContext('2d');
        const pixel=(x,y)=>Array.from(d.getImageData(x,y,1,1).data);
        return {size:[c.width,c.height], top:[184,212,240,275].map(y=>pixel(544,y)),
                wall:pixel(330,485), centre:pixel(330,247)};
    }''')
    assert image['size'] == [660, 564], image
    assert all(pixel[-1] == 255 for pixel in image['top']), image
    assert len(set(tuple(pixel) for pixel in image['top'])) > 1, image
    assert image['wall'][-1] >= 250, image
    assert image['centre'][-1] < 128, image
    return image['top']


def check_angles(mix, expected):
    # The SVG paths carry the original angular proportions before projection.
    lengths = mix.locator('svg [data-sector]').evaluate_all(
        'paths => paths.map(p => p.getTotalLength())')
    assert len(lengths) == len(expected) and sum(lengths) > 0, lengths
    for length, fraction in zip(lengths, expected):
        assert length > 0 and abs(length / sum(lengths) - fraction) < .001, (expected, lengths)


def tap_six_sectors(page, mix):
    # Use real touches on both the far and near half of the ellipse, in a
    # non-sequential order. Dispatching SVG events would bypass hit testing.
    wheel = mix.locator('canvas')
    for index in (3, 0, 2, 5, 1, 4):
        wheel.evaluate("el=>el.scrollIntoView({block:'center'})")
        box = wheel.bounding_box()
        angle = math.radians(-60 + index * 60)
        x = 330 + 300 * .74 * math.cos(angle)
        y = 247 + 210 * .74 * math.sin(angle)
        page.touchscreen.tap(box['x'] + x * box['width'] / 660,
                             box['y'] + y * box['height'] / 564)
        expect(mix.locator(f'[data-slice="{index}"]')).to_have_attribute('aria-pressed', 'true')


def exercise(context, url):
    errors = []

    def watch(request):
        if request.url.startswith(('blob:', 'data:')):
            return
        if request.method != 'GET' or not request.url.startswith(url) or request.post_data:
            errors.append((request.method, request.url))

    context.on('request', watch)
    page = context.new_page()
    page.on('websocket', lambda ws: errors.append(ws.url))
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url)
    expect(page.locator('#demo')).to_be_visible()
    title = page.locator('main').inner_text()
    expect(page.locator('html')).to_have_attribute('data-theme', 'white-pink')
    page.locator('#demo').tap()
    check_motion(page)
    mix = page.locator('#mix')
    initial_disc = disc_sample(mix)
    # Tap only the vertical walls, first outside at the front, then inside at the back.
    canvas = mix.locator('canvas')
    canvas.evaluate("el=>el.scrollIntoView({block:'center'})")
    box = canvas.bounding_box()
    for index, x, y in ((1, -50, 60.6), (0, 50, 60.6), (1, -15, -30.4), (0, 15, -30.4)):
        page.touchscreen.tap(box['x'] + (110 + x) * box['width'] / 220,
                             box['y'] + (94 + y) * box['height'] / 188)
        expect(mix.locator(f'[data-slice="{index}"]')).to_have_attribute('aria-pressed', 'true')
    photo = page.locator('#trend .stage-photo')
    expect(photo).to_have_attribute('href', './stage.webp')
    before = photo.element_handle()
    page.locator('#trend .plot').press('ArrowLeft')
    assert before.evaluate('img=>img.isConnected')
    group = mix.locator('[data-mix-group]')
    metric = mix.locator('[data-mix-key]')
    items = mix.locator('[data-slice]')
    sectors = mix.locator('[data-sector]')
    detail = mix.locator('[data-mix-info]')
    trend = page.locator('#trend select')
    for theme in ('white-pink', 'black-pink'):
        page.locator('#theme').tap()
        page.locator(f'#dialog button[data-theme="{theme}"]').tap()
        expect(page.locator('html')).to_have_attribute('data-theme', theme)
        for width in (1280, 390, 320):
            trend.select_option('unique')
            group.select_option('audience')
            layout(page, width)
            top = disc_sample(mix)
            if theme == 'black-pink':
                assert top != initial_disc
            items.filter(has_text='リピーター').tap()
            expect(detail).to_contain_text('リピーター')
            trend.select_option('comments')
            group.select_option('kind')
            metric.select_option('comments')
            expect(items).to_have_count(4)
            layout(page, width)
    page.locator('#toggle').tap()
    expect(page.locator('#demo')).to_be_visible()

    # Six categories with one extremely large value. All start outside today.
    day = datetime.now(JST).date()
    for i in range(6):
        when = day - timedelta(days=6-i)
        values = dict(start=f'{when}T18:00', end=f'{when}T19:00',
                      kind=f'企画{i+1}', unique=100, comments=500000 if not i else 6-i)
        if not i:
            values.update(fresh=100, repeat=0)
        if i < 5:
            values.update(gifts=4-i, follows=0)
        record(page, values)
    page.locator('#nav [data-go=dash]').tap()
    expect(page.locator('html')).to_have_attribute('data-theme', 'black-pink')
    group.select_option('audience')
    expect(sectors).to_have_count(1)
    check_angles(mix, [1])
    expect(items.filter(has_text='新規視聴者')).to_contain_text('100%')
    zero = re.compile(r'(?<![\d.])0\s*%')
    expect(items.filter(has_text='リピーター')).to_contain_text(zero)
    expect(mix).to_contain_text('有効 1/6配信')
    group.select_option('kind')
    metric.select_option('unique')
    expect(sectors).to_have_count(6)
    expect(items.filter(has_text='16.67%')).to_have_count(6)
    check_angles(mix, [1/6]*6)
    disc_sample(mix)
    tap_six_sectors(page, mix)
    metric.select_option('comments')
    expect(sectors).to_have_count(6)
    expect(items.filter(has_text='99.99%超')).to_have_count(1)
    expect(items.filter(has_text='0.01%未満')).to_have_count(5)
    for width in (320, 390, 1280):
        layout(page, width)
    # A sector too small for direct touch is still selectable via its label.
    items.filter(has_text='企画6').tap()
    expect(detail).to_contain_text('企画6')
    mix.locator('[data-mix-open]').tap()
    expect(page.locator('#dialog .dlist button')).to_have_count(1)
    expect(page.locator('#dialog .dlist')).to_contain_text('1 件')
    page.locator('#close').tap()
    metric.select_option('gifts')
    expect(sectors).to_have_count(4)
    check_angles(mix, [.4, .3, .2, .1])
    expect(items.filter(has_text='企画5')).to_contain_text(zero)
    expect(items.filter(has_text='企画6')).to_contain_text('未入力')
    metric.select_option('follows')
    expect(sectors).to_have_count(0)
    expect(mix).to_contain_text('合計 0 人')
    metric.select_option('received')
    expect(sectors).to_have_count(0)
    expect(mix).to_contain_text('分析不可')
    assert not errors, errors
    assert '配信ノート' not in title, 'The retired home heading is still present'


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), Static) as server, sync_playwright() as pw:
        server.requests, server.denied = [], []
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            for engine in (pw.chromium, pw.webkit):
                path = os.getenv(engine.name.upper() + '_PATH') or engine.executable_path
                browser = engine.launch(executable_path=path)
                try:
                    device = pw.devices['iPhone 13'] if engine.name == 'webkit' else {'has_touch': True}
                    context = browser.new_context(**device, locale='ja-JP', timezone_id='Asia/Tokyo',
                                                  service_workers='block')
                    context.set_default_timeout(8000)
                    exercise(context, f'http://127.0.0.1:{server.server_port}{SCOPE}')
                    assert not server.denied, server.denied
                    print('PASS', engine.name, 'motion settings, projection, touch, themes, mobile/desktop, 100%, tiny slices, zero and missing')
                finally:
                    browser.close()
        finally:
            server.shutdown()
