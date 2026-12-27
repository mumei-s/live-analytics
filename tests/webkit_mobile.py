"""Playwright WebKit with simulated iPhone / iPad settings. No physical device required."""
import json
import os
from datetime import datetime,timedelta
from http.server import ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright, expect
from e2e import SCOPE, Static, JST, erase, totals

def sizes(page, label):
    for w,h in [(320,568),(390,844),(844,390),(768,1024),(1024,768)]:
        page.set_viewport_size({"width":w,"height":h})
        page.evaluate('new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(true))))')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(label,w)
        if os.getenv("SHOTS") and w in (320,390,768):
            page.screenshot(scale='css',path=os.path.join(os.environ['SHOTS'],f"{label}-{w}.png"))
    page.set_viewport_size({"width":390,"height":844})

def do_export(page, which):
    page.locator('[data-act='+which+']').tap()
    sheet=page.locator('dialog.file-sheet')
    expect(sheet).to_be_visible()
    with page.expect_download(timeout=8000) as dl:
        sheet.locator('a').tap()
    content=dl.value.path().read_bytes()
    sheet.locator('button').tap()
    return content

def exercise(pw, browser, server, device):
    origin=f'http://127.0.0.1:{server.server_port}'
    url=origin+SCOPE
    ctx=browser.new_context(**pw.devices[device],locale="ja-JP",timezone_id="Asia/Tokyo")
    ctx.set_default_timeout(8000)
    requests,errors=[],[]
    ctx.on("request",lambda r:requests.append(r) if not (r.url.startswith(url) and r.method=='GET') and not r.url.startswith('blob:') else None)
    p=ctx.new_page()
    p.on("pageerror",lambda e:errors.append(str(e)))
    p.goto(url)
    p.wait_for_selector('#demo')
    print(device, p.evaluate('navigator.userAgent'),flush=True)
    expect(p.locator('html')).to_have_class('apple')
    expect(p.locator('[rel=apple-touch-icon]')).to_have_attribute('sizes','180x180')
    expect(p.locator('meta[name=apple-mobile-web-app-capable]')).to_have_attribute('content','yes')
    expect(p.locator('html')).to_have_attribute('data-theme','white-pink')
    sizes(p,"welcome")
    p.locator('#home').tap()
    expect(p.locator('dialog[open]')).to_contain_text('ウェブアプリとして開く')
    sizes(p,"install")
    p.locator('#close').tap()
    p.locator('[data-app="1"]').tap()
    p.locator('#theme').tap()
    expect(p.locator('.palette-grid button')).to_have_count(16)
    for surface in ('black','white'):
        expect(p.locator(f'.palette-column[data-surface={surface}] button')).to_have_count(8)
    sizes(p,'palettes')
    p.locator('.palette-grid [data-theme=white-purple]').tap()
    expect(p.locator('html')).to_have_attribute('data-surface','white')
    expect(p.locator('meta[name=theme-color]')).to_have_attribute('content','#faf9fb')
    p.locator('#share').tap()
    expect(p.locator('.share-text')).to_have_text('https://mumei-s.github.io/live-analytics/')
    p.locator('[data-share-mode=notice]').tap()
    p.locator('input[name=scheduled]').fill('2027-04-05T15:30')
    p.locator('input[name=headline]').fill('明日は質問コーナー！')
    expect(p.locator('.share-text')).to_contain_text('15:30')
    expect(p.locator('.share-text')).to_contain_text('Pococha')
    sizes(p,'notice')
    with p.expect_download() as dl:
        p.locator('[data-save-image]').tap()
    png=dl.value.path().read_bytes()
    assert png[1:4]==b'PNG' and int.from_bytes(png[16:20],'big')==1200 and int.from_bytes(png[20:24],'big')==630
    p.locator('#close').tap()
    p.locator('#demo').tap()
    p.locator('#filter').tap()
    sizes(p,'filters')
    p.locator('.filters button.primary').tap()
    p.locator('[data-period=custom]').tap()
    sizes(p,'dates')
    p.locator('.filters button.primary').tap()
    for i in range(5):
        p.locator('.tabs button').nth(i).tap()
        sizes(p,'dashboard'+str(i))
    p.locator('#toggle').tap()
    p.locator('#nav [data-go=new]').tap()
    expect(p.locator('[name=app]')).to_have_value('Pococha')
    sizes(p,"entry")
    start=datetime.now(JST)-timedelta(days=1)
    for name,val in {'start':start.strftime('%Y-%m-%dT20:00'),'end':start.strftime('%Y-%m-%dT20:30'),'title':'検証用','unique':'50','follows':'5'}.items():
        p.locator('[name='+name+']').fill(val)
    expect(p.locator('[data-duration]')).to_have_text('00:30:00')
    p.locator('[data-open-log]').tap()
    p.locator('[name=logSec]').fill('123')
    p.locator('[name=logCC]').fill('10')
    p.locator('[data-apply-log]').tap()
    p.locator('[data-save]').first.tap()
    p.wait_for_selector('.history')
    sizes(p,"history")
    p.reload()
    expect(p.locator('.kpi strong')).to_have_text(['1回','0.5時間','50人','5人'])
    p.locator('#nav [data-go=manage]').tap()
    sizes(p,"data")
    totals(p,1,1)
    backup=do_export(p,'backup')
    assert json.loads(backup)['rows'][0]['logs'][0]['cc']==10
    csv=do_export(p,'detail')
    assert '検証用' in csv.decode('utf-8-sig')
    erase(p,True,True)
    totals(p,0,0)
    p.locator('input[data-kind=json]').set_input_files({'name':'backup.json','mimeType':'application/json','buffer':backup})
    p.locator('[data-test=import-commit]').tap()
    totals(p,1,1)
    p.locator('input[data-kind=csv]').set_input_files({'name':'record.csv','mimeType':'text/csv','buffer':csv})
    sizes(p,'mapping')
    p.locator('[data-test=csv-preview]').tap()
    expect(p.locator('[data-test=import-commit]')).to_be_disabled()
    p.locator('[data-act=cancel]').tap()
    expect(p.locator('#offline')).to_have_text('オフライン対応',timeout=12000)
    print("Offline preparation confirmed",flush=True)
    assert not server.denied,server.denied
    p.close()
    server.shutdown()
    server.server_close()
    p=ctx.new_page()
    p.add_init_script("Object.defineProperty(navigator,'standalone',{value:true})")
    p.on("pageerror",lambda e:errors.append(str(e)))
    # Fresh navigation, no HTTP server and no cached response for this query.
    response=p.goto(url+'?offline-test')
    assert response.status==200
    assert p.evaluate('!!navigator.serviceWorker.controller')
    expect(p.locator('.kpi strong')).to_have_text(['1回','0.5時間','50人','5人'])
    expect(p.locator('#home')).to_be_hidden()
    expect(p.locator('html')).to_have_attribute('data-theme','white-purple')
    p.locator('#share').tap()
    p.locator('[data-share-mode=recap]').tap()
    expect(p.locator('.share-text')).to_contain_text('50人')
    expect(p.locator('[data-save-image]')).to_be_visible()
    assert not errors and not requests,(errors,requests)
    ctx.close()
    print("PASS",device,"entry, viewport, graphs, download, import, offline restart",flush=True)

if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.webkit.launch(executable_path=pw.webkit.executable_path)
        try:
            for device in ['iPhone 13','iPad Pro 11']:
                with ThreadingHTTPServer(('127.0.0.1',0),Static) as server:
                    server.requests,server.denied=[],[]
                    Thread(target=server.serve_forever,daemon=True).start()
                    exercise(pw,browser,server,device)
        finally:
            browser.close()
