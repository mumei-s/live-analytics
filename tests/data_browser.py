"""Standalone storage/transfer checks. Run with Python Playwright and Chromium.
Use CHROMIUM=/path/to/chrome if Playwright's installed browser is unavailable.
The temporary local page serves only the standalone data module and tests.
"""
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
HARNESS = """<!doctype html><html lang="ja"><meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<link rel="stylesheet" href="manage.css"><style>*{box-sizing:border-box}</style>
<main style="padding:16px" id="main"></main>
<script type="module">
import * as data from './data.js';
import {manage} from './manage.js';
window.db=data;
let {rows,revision}=await data.load();
function render(){
  window.rows=rows;
  window.rev=revision;
  manage(document.querySelector('#main'),{rows,commit:async (next,options)=>{
    revision=await data.save(next,revision,options);
    rows=next;
    render();
  }});
}
render();
</script></html>"""

CSV = '''開始,終了,種別,新規,コメント,額,単位,履歴
2026/01/10 19:00,2026/01/10 21:00,談話,,0,15,円,"[{""id"":""x"",""sec"":20,""follows"":5}]"
2026/01/11 19:00,2026/01/11 21:00,<svg/onload=alert(1)>,5,2,200,pt,[]
2026/01/10 19:00,2026/01/10 21:00,重複,2,0,0,円,[]
2026/01/10 19:00,2026/01/10 22:00,エラー,-2,2,20,,[]
'''


class IsolatedPage(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/":
            data, kind = HARNESS.encode(), "text/html"
        elif self.path in ("/data.js", "/manage.js", "/metrics.js", "/manage.css"):
            data = (ROOT / self.path[1:]).read_bytes()
            kind = "text/css" if self.path.endswith(".css") else "text/javascript"
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", kind + "; charset=UTF-8")
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


def exercise(context, url):
    page = context.new_page()
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda x: errors.append(str(x)))
    page.goto(url)
    page.wait_for_selector(".manage")

    def check_widths(label):
        for w in (320, 390, 1024):
            page.set_viewport_size({"width": w, "height": 808})
            width = page.evaluate("document.documentElement.scrollWidth")
            assert width <= w, (label, w, width)
        page.set_viewport_size({"width": 320, "height": 645})

    def rows():
        return page.evaluate("window.rows")

    def click(key):
        page.locator(f"[data-act={key}]").click()

    def upload(kind, content):
        mime = "application/json" if kind == "json" else "text/csv"
        page.locator(f"[data-kind={kind}]").set_input_files(
            {"name": "data." + kind, "mimeType": mime, "buffer": content.encode()}
        )

    def download(key):
        with page.expect_download() as dl:
            click(key)
        return dl.value.path().read_text(encoding="utf-8")

    def erase(answers):
        def handler(dialog):
            flag = answers.pop(0)
            dialog.accept() if flag else dialog.dismiss()
            if not answers:
                page.remove_listener("dialog", handler)
        page.on("dialog", handler)
        click("erase")
        assert not answers

    check_widths("empty")
    assert rows() == []
    check = page.locator("[data-test=csv-preview]")
    commit = page.locator("[data-test=import-commit]")
    upload("csv", CSV)
    columns = ["start", "end", "kind", "fresh", "comments", "amount", "unit", "logs"]
    for i, key in enumerate(columns):
        page.locator(".mg-map select").nth(i).select_option(key)
    check.click()
    text = page.locator(".mg-preview").inner_text()
    assert all(s in text for s in ["新規 2件", "空欄あり 1件", "同時刻 1件", "エラー 1件", "円・pt"])
    page.locator("details.mg-item").nth(1).locator("summary").click()
    page.wait_for_selector(".mg-record")
    assert page.locator(".mg-record svg").count() == 0
    check_widths("csv")
    assert commit.is_disabled()
    page.locator(".mg-tick input").last.check()
    commit.click()
    page.wait_for_function("window.rows.length===2")
    original = rows()
    assert original[0]["comments"] == 0 and original[0]["fresh"] is None
    assert original[0]["logs"][0]["follows"] == 5
    backup = download("backup")
    assert json.loads(backup)["rows"] == original
    upload("csv", download("detail"))
    check.click()
    page.wait_for_selector(".mg-preview h4")
    assert "重複 2件" in page.locator(".mg-preview").inner_text()
    click("cancel")
    assert rows() == original
    for choices in ([False], [True, False]):
        erase(choices)
        assert rows() == original
    erase([True, True])
    page.wait_for_function("window.rows.length===0")
    upload("json", backup[:300])
    page.wait_for_selector(".mg-failed")
    assert rows() == []
    upload("json", backup)
    page.wait_for_selector(".mg-preview h4")
    check_widths("json")
    click("cancel")
    assert rows() == []
    upload("json", backup)
    page.wait_for_selector(".mg-preview h4")
    commit.click()
    page.wait_for_function("window.rows.length===2")
    assert rows() == original
    page.reload()
    page.wait_for_selector(".manage")
    assert sorted(rows(), key=lambda row: row["start"]) == original
    print("OK · CSV検証・JSON出力・全消去とキャンセル・破損拒否・復元・再読込・モバイル幅")

    # An actual second connection must see the new revision before writing.
    other = context.new_page()
    other.goto(url)
    other.wait_for_selector(".manage")
    page.evaluate('db.save([...rows, {id:"c",start:"2026-12-30T07:00"}],rev)')
    stale = other.evaluate('db.save([],rev).then(()=>"NG",e=>e.message)')
    assert "別の画面" in stale
    page.reload()
    page.wait_for_selector(".manage")
    prior = rows()
    assert len(prior) == 3
    print("OK · 旧版からの別タブ上書きを拒否")

    # Fail after individual deletion requests have been staged in IndexedDB.
    page.evaluate("""() => {
      const before=IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put=function (...args) {
        if(this.name==="meta") throw new DOMException('forced','QuotaExceededError');
        return before.apply(this,args);
      };
    }""")
    erase([True, True])
    page.wait_for_selector(".mg-failed")
    assert "容量" in page.locator(".mg-feedback").inner_text()
    page.reload()
    page.wait_for_selector(".manage")
    assert rows() == prior
    assert not errors, errors
    print("OK · 容量不足を模擬した一括ロールバック")


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), IsolatedPage) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
                try:
                    exercise(browser.new_context(), "http://127.0.0.1:" + str(server.server_port))
                finally:
                    browser.close()
        finally:
            server.shutdown()
