# Ignore stale responses when the user changes modules.
import sys; sys.stdout.reconfigure(encoding='utf-8')
import time, threading, functools, http.server
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{srv.server_port}/"
HOME = '<span id="lblOgrenciAdSoyad">Test Kisi</span>'
ATT = '<select id="cmbDonemler"><option value="1" selected>D1</option><option value="2">D2</option></select><table id="grd"><tr><th>Ders Kodu</th><th>Ders</th></tr><tr><td>C1</td><td>YOKLAMA</td></tr></table>'
CAL = '<table id="grdT"><tr><th>Takvim Adı</th></tr><tr><td>TAKVIM-ICERIK</td></tr></table>'
delay = {}
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    def page_for():
        ctx = b.new_context(); pg = ctx.new_page(); pg.set_default_timeout(5000); pg.set_default_navigation_timeout(20000)
        held = []
        def handle(route):
            path = urlparse(route.request.url).path
            h = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"*","Access-Control-Expose-Headers":"*","Content-Type":"text/html; charset=utf-8"}
            if route.request.method == "OPTIONS": return route.fulfill(status=204, headers=h)
            code, body = 200, "<p></p>"
            if path.endswith("index.aspx"): body = HOME
            elif path.endswith("ders_yoklama_durum.aspx"): body = ATT
            elif path.endswith("akademik_takvim.aspx"): body = CAL
            h["X-OBS-Final-Url"] = path
            if path in delay: held.append((route, h, body)); return
            route.fulfill(status=code, headers=h, body=body)
        pg.route("**/{oibs,__site}/**", handle)
        pg.add_init_script("sessionStorage.setItem('obs_authenticated','1')")
        pg.goto(BASE); pg.wait_for_selector(".student-card")
        return pg, held
    res = []
    def check(n, ok, info=""): res.append(ok); print("PASS" if ok else "FAIL", n, info)
    opencat = lambda pg, k: pg.evaluate("k=>document.querySelector(`.category-card[data-category=${k}]`).click()", k)
    txt = lambda pg, s: pg.evaluate("s=>document.querySelector(s).innerText", s)
    vis = lambda pg, s: pg.evaluate("s=>!document.querySelector(s).classList.contains('hidden')", s)

    pg, held = page_for(); pg.wait_for_timeout(500)
    opencat(pg, "calendar"); pg.wait_for_function("document.querySelector('#module-content').innerText.includes('TAKVIM')")
    A = "/oibs/std/ders_yoklama_durum.aspx"; delay[A] = 1
    opencat(pg, "attendance"); pg.wait_for_timeout(300)
    check("2a old content gone while new page loads", "TAKVIM" not in txt(pg, "#module-content") and vis(pg, "#module-loading"))
    pg.click("[data-lang=en]"); pg.wait_for_timeout(100)
    check("2b language switch does not bring old content back", "TAKVIM" not in txt(pg, "#module-content")); pg.click("[data-lang=tr]")
    # leave the pending page, open another slow one, then let the old one finish
    C = "/oibs/std/st_akademik_takvim.aspx"; delay[C] = 1
    opencat(pg, "calendar"); pg.wait_for_timeout(200)
    r, h, body = held.pop(0); r.fulfill(status=200, headers=h, body=body); pg.wait_for_timeout(300)
    check("2c stale response keeps new page loading", vis(pg, "#module-loading") and "YOKLAMA" not in txt(pg, "#module-content"))
    r, h, body = held.pop(0); r.fulfill(status=200, headers=h, body=body); pg.wait_for_timeout(300)
    check("2d new content shown, loading closed", "TAKVIM" in txt(pg, "#module-content") and not vis(pg, "#module-loading"))
    delay.clear(); opencat(pg, "attendance"); pg.wait_for_timeout(300); delay[A] = 1
    pg.select_option("#semester-select", "2"); pg.wait_for_timeout(200)
    check("2e term change keeps dimmed content", "YOKLAMA" in txt(pg, "#module-content"))
    b.close()
print(sum(res), "/", len(res)); sys.exit(0 if all(res) else 1)
