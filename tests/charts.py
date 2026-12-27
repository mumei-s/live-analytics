"""Regression checks for trend and scatter plots, including missing data."""
import os
from datetime import datetime, timedelta
from playwright.sync_api import sync_playwright,expect
from http.server import ThreadingHTTPServer
from threading import Thread
import e2e
with sync_playwright() as pw,ThreadingHTTPServer(('127.0.0.1',0),e2e.Static) as server:
    server.requests,server.denied=[],[]
    Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}'+e2e.SCOPE
    for engine,path in [(pw.chromium,os.environ.get('CHROMIUM_PATH') or pw.chromium.executable_path),(pw.webkit,pw.webkit.executable_path)]:
        browser=engine.launch(executable_path=path)
        context=browser.new_context(**pw.devices['iPhone 13'],locale='ja-JP',timezone_id='Asia/Tokyo',service_workers='block')
        page=context.new_page()
        page.set_default_timeout(8000);errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(url)
        expect(page.locator('html')).to_have_attribute('data-theme','white-pink')
        page.locator('#demo').tap()
        def testshot(selector,label):
            plot=page.locator(selector)
            plot.scroll_into_view_if_needed()
            page.evaluate('''new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(true))))''')
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            if os.environ.get('SHOTS'):
                plot.screenshot(scale='css',path=os.path.join(os.environ['SHOTS'],f'{engine.name}-{label}.png'))
        trend=page.locator('#trend .plot')
        for width in (320,390,800,1280):
            page.set_viewport_size({'width':width,'height':830})
            testshot('#trend','lines'+str(width))
            trend.press('Home')
            expect(trend).to_have_attribute('aria-valuenow','1')
            trend.press('ArrowRight')
            expect(trend).to_have_attribute('aria-valuenow','2')
            trend.press('End')
            expect(trend).to_have_attribute('aria-valuenow','19')
        page.set_viewport_size({'width':390,'height':830})
        page.locator('#trend select').select_option('follows')
        expect(page.locator('#trend rect')).to_have_count(19)
        page.locator('#trend rect').nth(9).tap()
        expect(trend).to_have_attribute('aria-valuenow','10')
        testshot('#trend','follow')
        page.locator('#theme').tap()
        page.locator('button[data-theme=black-pink]').tap()
        page.locator('#trend select').select_option('received')
        testshot('#trend','darkbars')
        page.locator('#trend select').select_option('unique')
        testshot('#trend','darklines')
        page.locator('.tabs button').nth(2).tap()
        page.locator('#scatter canvas').press('Home')
        expect(page.locator('#scatter canvas')).to_have_attribute('aria-valuenow','1')
        testshot('#scatter','scatter')
        page.locator('#theme').tap()
        page.locator('button[data-theme=white-pink]').tap()
        page.set_viewport_size({'width':320,'height':830})
        testshot('#scatter','lightscatter')
        page.locator('#toggle').tap()
        day=datetime.now(e2e.JST).date()
        for j,(a,b) in enumerate([(100,0),(None,2),(60,7)]):
            values=dict(start=f'{day-timedelta(days=4-j)}T09:00', end=f'{day-timedelta(days=4-j)}T10:00',
                        title=f'検証用の配信{j+1}',kind='企画',app='デモ',follows=b)
            if a is not None: values['unique']=a
            e2e.record(page,values)
            page.locator('#nav [data-go=dash]').click()
            expect(trend).to_be_visible()
            assert 'NaN' not in trend.inner_html()
            if j==0:
                expect(trend.locator('text').filter(has_text='09:00')).to_have_count(1)
                testshot('#trend','single')
                page.locator('#trend select').select_option('follows')
                expect(trend.locator('rect')).to_have_count(1)
                expect(page.locator('#trend .pointinfo')).to_contain_text('0 人')
                testshot('#trend','zerobar')
            elif j==1:
                expect(page.locator('#trend .pointinfo')).to_contain_text('未入力')
                expect(page.locator('#trend .chartlegend')).to_contain_text('有効 1/2')
        trend.press('ArrowLeft')
        expect(page.locator('#trend .pointinfo')).to_contain_text('未入力')
        expect(page.locator('#trend .chartlegend')).to_contain_text('有効 2/3')
        expect(trend.locator('path[stroke="var(--pink)"][stroke-linejoin="round"]')).to_have_count(0)
        expect(trend.locator('path[fill^="url"]')).to_have_count(0)
        expect(trend.locator('circle')).to_have_count(2)
        assert 'NaN' not in trend.inner_html()
        testshot('#trend','missing')
        trend.press('Home')
        expect(page.locator('#trend .pointinfo')).to_contain_text('100 人')
        testshot('#trend','missingstart')
        trend.press('End')
        expect(page.locator('#trend .pointinfo')).to_contain_text('60 人')
        page.locator('#trend select').select_option('follows')
        expect(trend.locator('rect')).to_have_count(3)
        box=trend.bounding_box()
        page.mouse.move(box['x']+box['width']*.8,box['y']+box['height']*.6)
        page.mouse.down()
        page.mouse.move(box['x']+10,box['y']+box['height']*.6,steps=5)
        page.mouse.up()
        expect(page.locator('#trend .pointinfo')).to_contain_text('0 人')
        assert not errors,errors
        assert not server.denied, server.denied
        print('PASS',engine.name,'trend, bars, scatter, gaps, keyboard and pointer selection')
        browser.close()
    server.shutdown()
