"""Preview and consent tests. Both share and clipboard are local mocks."""
import os
import re
from http.server import ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from e2e import SCOPE, Static

MOCK = """
window.attempts = [];
window.handoffs = [];
window.cancelShare = true;
window.copies = [];
window.writes = [];
Object.defineProperty(navigator,'share',{value:SUPPORT ? async data=>{
  const payload = JSON.parse(JSON.stringify(data));
  window.attempts.push({keys:Object.keys(data),payload});
  if(window.cancelShare)throw new DOMException('Cancelled','AbortError');
  window.handoffs.push(payload);
}:undefined});
Object.defineProperty(navigator,'canShare',{value:SUPPORT ? data=>typeof data.text==='string':undefined});
Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copies.push(text)}});
for(const [target,key] of [[Storage.prototype,'setItem'],[IDBObjectStore.prototype,'put'],[IDBObjectStore.prototype,'add']]){
  const original=target[key];
  target[key]=function(...args){
    window.writes.push(JSON.stringify(args));
    return original.apply(this,args);
  };
}
"""


def exercise(browser, server, supported):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True,
                              has_touch=True, locale="ja-JP")
    ctx.set_default_timeout(6000)
    ctx.add_init_script(MOCK.replace("SUPPORT", str(supported).lower()))
    url = f"http://127.0.0.1:{server.server_port}{SCOPE}"
    errors = []
    ctx.on("request", lambda req: errors.append(req.url)
           if req.method != "GET" or not req.url.startswith(url) else None)
    page = ctx.new_page()
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.goto(url)
    expect(page.locator("#offline")).to_have_text("オフライン対応")
    dialog = page.locator("#dialog")
    preview = dialog.locator("[data-profile-preview]")
    name = dialog.locator("[name=displayName]")
    account = dialog.locator("[name=handle]")
    send = dialog.locator("[data-profile-send]")
    sample_name = "試験用の配信者"
    sample_handle = "preview_only_74"

    def current():
        return preview.evaluate("e=>e.value ?? e.textContent")

    def check_private():
        stored = page.evaluate("""()=>JSON.stringify([
            window.writes,localStorage,sessionStorage,document.cookie,location.href
        ])""")
        assert sample_name not in stored and sample_handle not in stored
        assert not errors and not server.denied, (errors, server.denied)

    def attempts():
        return page.evaluate("window.attempts")

    def blank():
        expect(preview).to_be_visible()
        expect(name).to_have_value("")
        expect(account).to_have_value("")
        assert not name.evaluate("e=>e.required") and not account.evaluate("e=>e.required")
        value = current()
        assert "Pococha" in value
        assert not any(s in value for s in (sample_name, sample_handle, "http://", "https://",
                                             "undefined", "null", "配信者名", "アカウント名"))
        return value

    page.locator('[data-app="1"]').tap()
    assert not attempts()
    expect(page.locator('[name=profileName]')).to_be_visible()
    expect(page.locator('[name=profileAccount]')).to_be_visible()
    page.locator('.profile-start').tap()
    assert not attempts()
    expect(page.locator('[data-creator]')).to_be_visible()
    expect(page.locator('#share')).to_be_visible()
    page.locator('[data-creator]').tap()
    for w in (320, 390, 768, 1280):
        page.set_viewport_size({"width": w, "height": 568 if w == 320 else 844})
        assert page.evaluate("""()=>{
            const d=document.querySelector('#dialog');
            return document.documentElement.scrollWidth<=innerWidth && d.scrollWidth<=d.clientWidth+1
        }"""), w
    page.set_viewport_size({"width":390, "height":844})
    plain = blank()
    assert not attempts() and not page.evaluate("window.copies")
    if supported:
        send.tap()
        expect(dialog).to_contain_text("キャンセル")
        assert len(attempts()) == 1 and not page.evaluate("window.handoffs")
    copy = dialog.locator('[data-profile-copy]')
    copy.tap()
    assert page.evaluate("window.copies") == [plain]
    page.locator('#close').tap()
    page.locator('[data-edit-profile]').tap()
    page.locator('[name=profileName]').fill(sample_name)
    page.locator('[name=profileAccount]').fill(sample_handle)
    page.locator('.profile-start').tap()
    expect(page.locator('#firstapp')).to_contain_text(sample_name)
    expect(page.locator('#firstapp')).to_contain_text(sample_handle)
    assert not page.evaluate("window.handoffs")
    assert sample_name not in page.url and sample_handle not in page.url
    page.locator('#nav [data-go=manage]').tap()
    expect(page.locator('[data-creator]')).to_have_count(0)
    page.locator('#nav [data-go=dash]').tap()
    page.locator('[data-creator]').tap()
    expect(name).to_have_value(sample_name)
    expect(account).to_have_value(sample_handle)
    assert sample_name in current() and sample_handle in current()
    if supported:
        page.evaluate("window.cancelShare=false")
        send.tap()
        assert page.evaluate("window.handoffs") == [{"text": current()}]
    else:
        dialog.locator('[data-profile-copy]').tap()
        assert page.evaluate("window.copies")[-1] == current()
    page.locator('#close').tap()
    page.reload()
    expect(page.locator('#firstapp')).to_contain_text(sample_name)
    expect(page.locator('#firstapp')).to_contain_text(sample_handle)
    page.locator('[data-clear-profile]').tap()
    expect(page.locator('#firstapp')).not_to_contain_text(sample_name)
    assert sample_name not in page.evaluate("JSON.stringify(localStorage)")
    assert sample_handle not in page.evaluate("JSON.stringify(localStorage)")
    assert not errors and not server.denied, (errors, server.denied)
    ctx.close()
    print("PASS", browser.browser_type.name,
          "top setup, local profile, explicit share, cancellation, data-page removal" if supported else "creator clipboard fallback")


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), Static) as server, sync_playwright() as pw:
        server.requests, server.denied = [], []
        Thread(target=server.serve_forever, daemon=True).start()
        for engine, path in [(pw.chromium, os.getenv("CHROMIUM_PATH")), (pw.webkit, pw.webkit.executable_path)]:
            browser = engine.launch(executable_path=path)
            try:
                for supported in (True, False):
                    exercise(browser, server, supported)
            finally:
                browser.close()
        server.shutdown()
