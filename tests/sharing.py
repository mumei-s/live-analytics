"""Native handoff contract. Fake the OS share sheet so tests never send a message."""
import os
from threading import Thread
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
from e2e import SCOPE,Static

def exercise(browser,server):
    ctx=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,locale='ja-JP')
    ctx.set_default_timeout(6000)
    ctx.add_init_script("""
    window.sent=[];
    Object.defineProperty(navigator,'share',{value:async data=>{
      if(window.cancelShare)throw new DOMException('Cancelled','AbortError');
      if(data.files){
        const f=data.files[0];
        sent.push({keys:Object.keys(data),type:f.type,name:f.name,size:f.size})
      }else sent.push(data)
    }});
    Object.defineProperty(navigator,'canShare',{value:data=>data.files.length===1});
    """)
    page=ctx.new_page()
    origin='http://127.0.0.1:'+str(server.server_port)+SCOPE
    errors=[]
    ctx.on('request',lambda r:errors.append(r.url) if r.method!='GET' or not r.url.startswith(origin) else None)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(origin)
    expect(page.locator('#offline')).to_have_text('オフライン対応')
    def tap(selector):
        page.locator(selector).tap()
    def sent():
        return page.evaluate("window.sent")
    tap('[data-app="2"]')
    assert not sent()
    tap('#share')
    assert not sent()
    tap('[data-send]')
    assert sent()==[{'url':'https://mumei-s.github.io/live-analytics/'}]
    tap('[data-share-mode=notice]')
    page.locator('input[name=headline]').fill('パーティーへのお誘い')
    page.locator('input[name=scheduled]').fill('2027-02-03T21:00')
    expect(page.locator('[data-file]')).to_be_visible()
    assert len(sent())==1
    text=page.locator('.share-text').inner_text()
    assert '17LIVE' in text and '21:00' in text
    tap('[data-send]')
    assert sent()[-1]=={'text':text}
    tap('[data-file]')
    uploaded=sent()[-1]
    assert uploaded['keys']==['files'] and uploaded['type']=='image/png' and uploaded['size']>1000
    page.evaluate("window.cancelShare=true")
    tap('[data-send]')
    expect(page.locator('#dialog [role=status]')).to_contain_text('キャンセル')
    assert len(sent())==3
    page.evaluate("window.cancelShare=false")
    for w in (320,350,360,375,390,520,760,768,820,1024,1280):
        page.set_viewport_size({'width':w,'height':660})
        assert page.evaluate("""()=>{
          const d=document.querySelector('dialog');
          return document.documentElement.scrollWidth<=innerWidth &&
            d.scrollWidth<=d.clientWidth+1 && document.querySelector('#share').getBoundingClientRect().right<=innerWidth
        }"""),w
    tap('[data-share-mode=link]')
    tap('[data-send]')
    assert sent()[-1]==sent()[0]
    tap('#close')
    tap('#nav [data-go=new]')
    page.locator('[name=unique]').fill('0')
    page.locator('[name=memo]').fill('本番のメモ')
    page.locator('[name=title]').fill('テスト用タイトル')
    page.locator('[data-save]').first.tap()
    page.wait_for_selector('.history')
    tap('#nav [data-go=dash]')
    tap('#share')
    tap('[data-share-mode=recap]')
    expect(page.locator('.share-text')).to_contain_text('17LIVE')
    tap('.include-app input')
    tap('[data-send]')
    report=sent()[-1]['text']
    assert '0人' in report and '未入力' in report and '1回' in report
    assert not any(x in report for x in ['本番のメモ','17LIVE','テスト用タイトル','パーティー'])
    assert not errors and not server.denied,(errors,server.denied)
    ctx.close()
    print('PASS',browser.browser_type.name,'explicit text/file sharing, link isolation, cancellation, recap, layout')

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),Static) as server,sync_playwright() as pw:
        server.requests,server.denied=[],[]
        Thread(target=server.serve_forever,daemon=True).start()
        for engine,path in [(pw.chromium,os.getenv('CHROMIUM_PATH')),(pw.webkit,pw.webkit.executable_path)]:
            browser=engine.launch(executable_path=path)
            try:
                exercise(browser,server)
            finally:
                browser.close()
        server.shutdown()
