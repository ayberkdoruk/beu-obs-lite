"""Exercise BEUN markup in a fresh browser using fictional data and intercepted OBS routes."""
import functools
import http.server
import pathlib
import threading
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright, expect

ROOT = pathlib.Path(__file__).resolve().parents[1]
LOGIN = '<input id="txtParamT01"><input id="txtSecCode"><input name="__VIEWSTATE" value="fixture">'
HOME = """<span id="lblOgrenciAdSoyad">Örnek Öğrenci</span>
<iframe id="IFRAME1" src="/oibs/std/overview.aspx"></iframe>
<a href="/oibs/start.aspx?gkm=pdf">Transkript</a>
<a href="#" onclick="openPage('/oibs/start.aspx?gkm=fixture')">Sınav Takvimi</a>"""
TERM = '<select id="cmbDonemler"><option selected value="fall">Güz</option></select>'
GRADE = TERM + """
<div class="ex-gc"><div><span id="rptNotListesi_ctl00_lblDersKod">TST101</span>(2) - Örnek Ders
<span>|</span><span id="x_lblCardOrt">Ort</span>: <span>82</span>
<span id="x_lblCardNot">Not</span>: <span>BA</span>
<span id="x_lblCardDurum">Durum</span>: <span>Geçti</span></div>
<table><tr class="ex-i"><td>Vize</td><td>80</td><td>01.01.2030</td><td>65.2</td><td></td></tr></table></div>"""
EXAMS = TERM + """
<select id="cmbSinavTipi"><option value="0">Hepsi</option><option value="1">Final</option></select>
<div class="exam-group-container"><span class="exam-course-code">TST101 (2) - Örnek Ders</span>
<table><tr><th></th><th>Sınav Adı</th><th>Tarihi</th><th>Derslik</th></tr>
<tr class="exam-group-item"><td></td><td>Final</td><td>01.01.2030 10:00</td><td>Salon A</td></tr></table></div>"""
REPEATER = """<div class="rpt-panel"><div class="rpt-row-header"><div>Ders Kodu</div><div>Durum</div></div>
<div class="rpt-row"><div>TST101</div><div>Yoklama Girişi Yapılmamış</div></div></div>"""
FEED = """<a href="/tr/news/example"><h3>Kampüs haberi</h3></a>
<a href="/tr/news/example"><h3>Tekrar</h3></a>
<a href="https://example.invalid/tr/news/example"><h3>Yabancı</h3></a>
<a href="/tr/announcements/example"><span>03</span><span>Mar</span><p>Örnek duyuru</p></a>"""
PIVOT = """<div class="tt-pivot-frame"><table id="grdPivot" class="myGridClass">
<thead><tr><th>Saat</th><th>Pazartesi</th></tr></thead>
<tbody><tr><td>09:00-09:50</td><td>Örnek Çizelge</td></tr></tbody></table></div>"""
PAGES = {
    "login.aspx": LOGIN,
    "index.aspx": HOME,
    "overview.aspx": '<span id="lblAGNO">3,01</span><span id="lblProgAd">Örnek Program</span>',
    "not_listesi_op.aspx": GRADE,
    "ders_yoklama_durum.aspx": REPEATER,
    "staj_bilgileri.aspx": REPEATER.replace("Yoklama Girişi Yapılmamış", "Staj kaydı"),
    "std_time_table.aspx": TERM + PIVOT,
    "std_time_table_dep.aspx": TERM + PIVOT,
    "ogr_danisman.aspx": '<span id="lblAdSoyad">Örnek Danışman</span>',
    "ogr_alinan_dersler.aspx": TERM + '<div id="coursesContainer"><div class="course-card-item">'
                               '<div class="course-name">Örnek Ders</div></div></div>',
    "st_akademik_takvim.aspx": '<table id="grd"><thead><tr><th>Takvim Adı</th></tr></thead>'
                               '<tbody><tr><td>Dönem Başlangıcı</td></tr></tbody></table>',
    "start.aspx": EXAMS,
    "sinav_takvimi.aspx": EXAMS,
    "home": FEED,
}


def run():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    errors, posts, requests = [], [], []

    def intercept(route):
        req = route.request
        path = urlsplit(req.url).path
        name = path.split("/")[-1]
        headers = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*",
                   "Access-Control-Expose-Headers": "*", "X-OBS-Final-Url": path,
                   "X-OBS-Set-Cookie": "sample=test", "Content-Type": "text/html; charset=utf-8"}
        if req.method == "OPTIONS":
            return route.fulfill(status=204, headers=headers)
        requests.append(name)
        assert "x-obs-cookie" not in req.headers
        body = PAGES.get(name, "")
        if name == "start.aspx" and urlsplit(req.url).query == "gkm=pdf":
            headers["Content-Type"] = "application/pdf"
            body = "%PDF-1.4\n%%EOF"
        if name == "CaptchaImg.aspx":
            headers["Content-Type"] = "image/svg+xml"
            body = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"/>'
        if req.method == "POST":
            posts.append((name, parse_qs(req.post_data)))
            if name == "login.aspx":
                headers["X-OBS-Final-Url"] = "/oibs/std/index.aspx"
                body = HOME
        route.fulfill(status=200, headers=headers, body=body)

    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.route("**/{oibs,__site}/**", intercept)
        page.goto(f"http://127.0.0.1:{server.server_port}/")
        expect(page).to_have_title("BEUN OBS Lite")
        expect(page.locator("h1")).to_have_text("BEUN OBS Lite")
        expect(page.locator("#logout-btn")).to_be_hidden()
        page.fill("#username", "000000")
        page.fill("#password", "fictional")
        page.fill("#captcha-code", "0")
        page.click("#login-submit-btn")
        expect(page.locator("#overview-agno")).to_have_text("3,01")
        expect(page.locator("#password")).to_have_value("")
        expect(page.locator("#site-news-list a")).to_have_count(1)
        expect(page.locator("#site-announcements-list")).to_contain_text("Örnek duyuru")
        assert posts[0][1]["__VIEWSTATE"] == ["fixture"]
        expect(page.locator(".category-card")).to_have_count(10)
        assert "not_listesi_op.aspx" not in requests and "ogr_alinan_dersler.aspx" not in requests
        assert not page.evaluate("sessionStorage.getItem('obs_cookies')")
        assert not any(name.startswith("std_time_table") for name in requests)
        for category, outputs in [
            ("grades", ["Örnek Ders", "65.2", "BA", "Şube 2"]),
            ("attendance", ["Yoklama Girişi Yapılmamış"]),
            ("advisor", ["Örnek Danışman"]),
            ("enrolled", ["Örnek Ders"]),
            ("internship", ["Staj kaydı"]),
            ("calendar", ["Dönem Başlangıcı", "Takvim Adı"]),
            ("schedule", ["Örnek Çizelge", "09:00"]),
            ("departmentSchedule", ["Örnek Çizelge", "09:00"]),
            ("transcript", ["Belgeyi aç", "İndir"]),
            ("exams", ["Salon A", "01.01.2030", "TST101"]),
        ]:
            page.click(f'[data-category="{category}"]')
            for text in outputs:
                expect(page.locator("#module-content")).to_contain_text(text)
        assert requests.count("not_listesi_op.aspx") == 1
        assert len(posts) == 1
        page.select_option('[data-filter-name="cmbSinavTipi"]', "1")
        expect(page.locator("#module-loading")).to_be_hidden()
        assert posts[-1][0] == "sinav_takvimi.aspx"
        assert posts[-1][1]["cmbSinavTipi"] == ["1"] and posts[-1][1]["cmbDonemler"] == ["fall"]
        for width in (375, 1280):
            page.set_viewport_size({"width": width, "height": 800})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.set_viewport_size({"width": 390, "height": 800})
        page.click("#back-to-categories-btn")
        PAGES["std_time_table.aspx"] = TERM + PIVOT.replace("Örnek Çizelge", "")
        page.click('[data-category="schedule"]')
        expect(page.locator("#module-content")).to_contain_text("haftalık ders programı bulunamadı")
        expect(page.locator("#status-banner")).to_be_hidden()
        page.click("#logout-btn")
        expect(page.locator("#login-section")).to_be_visible()
        assert not page.evaluate("sessionStorage.getItem('obs_authenticated')")
        assert not errors, errors
        browser.close()
    server.shutdown()
    print("PASS BEUN sign-in, overview, feed, 10 modules, filters, layout and logout")


if __name__ == "__main__":
    run()
