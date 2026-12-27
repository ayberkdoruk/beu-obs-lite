"""Semester changes and exam results, with no network calls to the real OBS."""
import functools
import http.server
import os
import threading
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright, expect
from test_beu import ROOT, HOME, FEED


def course(code, title, exams, average="", letter="", status=""):
    rows = "".join(f'<tr class="ex-i"><td>{name}</td><td>{grade}</td><td></td><td>{mean}</td></tr>'
                   for name, grade, mean in exams)
    return f"""<div class="ex-gc"><div><span id="{code}_lblDersKod">{code}</span>(1) - {title} |
    <span id="{code}_lblCardOrt">Ort</span><span>{average}</span>
    <span id="{code}_lblCardNot">Not</span><span>{letter}</span>
    <span id="{code}_lblCardDurum">Durum</span><span>{status}</span></div><table>{rows}</table></div>"""


def grades(term):
    options = "".join(f'<option value="{key}" {"selected" if term == key else ""}>2030 {name}</option>'
                      for key, name in [("1", "Güz"), ("2", "Bahar")])
    header = f'<select id="cmbDonemler">{options}</select>'
    if term == "2":
        return header + """<table id="grd_not_listesi"><tr><td>1</td><td>FIZ102</td><td>Fizik II</td>
        <td></td><td>Vize: 55 Final: 77</td><td>68</td><td>CC</td>
        <td><a id="btnIstatistik" href="__doPostBack('fixture')"></a></td></tr></table>"""
    return header + "".join([
        course("MAT101", "Matematik I", [("Ara Sınav (%40)", "0", "64,5"), ("Final", "Girilmedi", "")]),
        course("BLM103", "Programlama Temelleri", [("Uygulama Sınavı", "95", "72,8"),
               ("Yarıyıl Sonu Sınavı", "82", "67"), ("Vize", "74", "58,2")], "83", "BA", "Geçti"),
        course("ING101", "İngilizce I", [], "--", "--"),
        course("FIZ101", "Fizik I", [("Vize 1", "60", ""), ("Vize 2", "80", ""),
               ("Final", "Girmedi", ""), ("Bütünleme", "75", "60")], "73", "BB", "Geçti"),
    ])


def run():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    calls = []
    pages = {
        "index.aspx": HOME + '<span id="lblAktifDonem">2030 Güz</span>',
        "overview.aspx": """<span id="lblAGNO">3,18</span><span id="lblProgAd">Bilgisayar Mühendisliği</span>
        <span id="lblFakAd">Mühendislik Fakültesi</span><span id="lblKayitTarih">01.09.2030</span>""",
        "ogr_genel_bilgiler.aspx": '<input id="txtOgrenciSinif" value="01.09.2030 / 1">',
        "home": FEED,
    }

    def intercept(route):
        req = route.request
        name = urlsplit(req.url).path.split("/")[-1]
        body = pages.get(name, "")
        if name == "not_listesi_op.aspx":
            calls.append(req.method)
            if len(calls) == 3:
                return route.fulfill(status=502, body="offline")
            data = parse_qs(req.post_data or "")
            body = grades(data.get("cmbDonemler", ["1"])[0])
        route.fulfill(body=body, content_type="text/html; charset=utf-8")

    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page()
        page.set_default_timeout(5000)
        page.add_init_script("sessionStorage.setItem('obs_authenticated','1')")
        page.route("**/{oibs,__site}/**", intercept)
        page.goto(f"http://127.0.0.1:{server.server_port}/")
        expect(page.locator("#overview-class")).to_have_text("1. sınıf")
        assert not calls

        def layout(view):
            for width in (320, 390, 768, 1024, 1280):
                page.set_viewport_size({"width": width, "height": 820})
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
                if os.getenv("BEUN_PREVIEW") and width in (390, 1280):
                    page.screenshot(path=ROOT / "dev-tools" / f"{view}-{width}.png", full_page=True)

        layout("home")
        page.click('[data-category="grades"]')
        cards = page.locator(".grade-card")
        expect(cards).to_have_count(4)
        expect(cards.nth(0).locator(".exam-score")).to_have_text(["0", "-"])
        expect(cards.nth(0).locator(".exam-average")).to_have_text(["Sınıf ort. 64,5", "Sınıf ort. -"])
        expect(cards.nth(1).locator(".exam-label")).to_have_text(["Vize", "Final", "Uygulama"])
        expect(cards.nth(1).locator(".exam-score")).to_have_text(["74", "82", "95"])
        expect(cards.nth(1).locator(".course-average")).to_have_text("83")
        expect(cards.nth(2).locator(".exam-score")).to_have_text(["-", "-"])
        expect(cards.nth(2).locator(".course-average")).to_have_text("-")
        expect(cards.nth(3).locator(".exam-label")).to_have_text(["Vize 1", "Vize 2", "Final", "Bütünleme"])
        expect(cards.nth(3).locator(".exam-score")).to_have_text(["60", "80", "Girmedi", "75"])
        layout("grades")
        page.click("[data-lang=en]")
        expect(cards.nth(1).locator(".exam-label")).to_have_text(["Midterm", "Final", "Practical"])
        page.select_option("#semester-select", "2")
        expect(cards).to_have_count(1)
        expect(cards.locator(".exam-score")).to_have_text(["55", "77"])
        assert calls == ["GET", "POST"], calls
        page.select_option("#semester-select", "1")
        expect(page.locator("#status-banner")).to_contain_text("502")
        expect(page.locator("#semester-select")).to_have_value("2")
        expect(cards.locator(".exam-score")).to_have_text(["55", "77"])
        browser.close()
    server.shutdown()
    print("PASS grade cards, missing and multiple exams, semester requests and responsive layouts")


if __name__ == "__main__":
    run()
