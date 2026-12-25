# BEUN OBS Lite

**Türkçe** · [English](README.en.md)

Zonguldak Bülent Ecevit Üniversitesi öğrencileri için bağımsız OBS arayüzü. [Berke’nin SAMÜ OBS Lite projesinden](https://github.com/berkevnl/samu-obs-lite) uyarlanmıştır. Üniversitenin resmî uygulaması değildir.

## Çalıştırma

[Node.js 22 veya 24](https://nodejs.org/) kurulu bir bilgisayarda terminalden çalıştırın.

```sh
git clone https://github.com/ayberkdoruk/beu-obs-lite.git
cd beu-obs-lite
node server.mjs
```

Windows’ta proje klasöründeki **Baslat.cmd** dosyasına çift tıklayarak da sunucuyu başlatabilirsiniz. Ek paket veya Cloudflare hesabı gerekmez.

1. [Yerel uygulamayı açın](http://127.0.0.1:8799/). Sunucu penceresini açık bırakın.
2. Öğrenci numaranız, OBS şifreniz ve görseldeki işlemin sonucuyla giriş yapın. Görsel eskidiyse yenileme düğmesini kullanın.
3. Bitirdiğinizde **Çıkış Yap** düğmesine basın. Sunucuyu durdurmak için terminalde Ctrl+C kullanın.

Resmî OBS sekmesindeki oturum aktarılmaz. e-Devlet girişi, şifre sıfırlama, ders kaydı ve resmî işlemler için [BEUN OBS](https://obs.beun.edu.tr/oibs/std/login.aspx) adresini kullanın. GitHub Pages gibi yalnızca dosya sunan bir hizmet tek başına yeterli değildir.

## Ekranlar

- Öğrenci özeti, AGNO, dönem ve kayıt bilgileri
- Not listesi, açıklanan sınıf ortalamaları, alınan dersler ve devamsızlık
- Kişisel ve bölüm ders programları, akademik takvim ve OBS sınav takvimi
- Danışman, staj bilgileri ve OBS’nin sunduğu transkript PDF’i
- [Üniversite ana sayfasındaki](https://beun.edu.tr/) haber ve duyurular
- Türkçe ve İngilizce arayüz, açık ve koyu tema

OBS’nin açıklamadığı tarih, not veya derslik bilgileri eksik kalabilir. Önemli tarihleri ve notları resmî sistemden doğrulayın. OBS sayfa düzeni değiştiğinde bazı alanlar okunamayabilir.

## Veri akışı

![Yerel sunucu ve OBS arasındaki veri akışı](docs/architecture.svg)

Tarayıcı, giriş formunu kendi bilgisayarınızdaki Node.js sunucusuna gönderir. Sunucu formu HTTPS üzerinden yalnızca obs.beun.edu.tr adresine iletir. Giriş bilgilerini veya yanıt gövdelerini dosyaya yazmaz. Yerel sunucu yalnızca 127.0.0.1 üzerinde dinler. Ağınıza veya internete açmayın.

Oturum çerezleri sekmenin sessionStorage alanında tutulur. Çıkış bu yerel oturumu temizler. Tema ve dil tercihleri çerezlerde kalır. Haberler için beun.edu.tr ana sayfası OBS çerezi olmadan istenir. Haber görselleri üniversitenin içerik sunucularından yüklenir.

## Geliştirme

- `app.js` oturumu, menüyü ve ekranları yönetir. `parser.js` OBS sayfalarını ayrıştırır.
- `server.mjs` arayüzü sunar ve istekleri `worker/src/index.js` üzerinden iletir. Yerel kullanımda uzak bir Worker çalışmaz.
- `utilities.css` derlenmiş Tailwind stilleridir. Sınıflar değişirse proje kökünde `npx tailwindcss@3.4.17 -c tailwind.config.cjs -o utilities.css --minify` çalıştırın.
- `node --test tests/proxy.test.mjs` ile ileticiyi test edin. Arayüz testleri için Python, Playwright ve Chrome gerekir. `tests/test_*.py` dosyalarını ayrı ayrı çalıştırın. Ek bölüm programı senaryoları için `python tests/test_ui.py department` kullanın.

Hata bildirirken kişisel ekran görüntüsü, ham HTML, oturum çerezleri veya oturuma özel bağlantıları paylaşmayın. Örneklerde temsili veriler kullanın.

[MIT lisansı](LICENSE) · [Tailwind CSS lisansı](docs/Tailwind-LICENSE.txt)
