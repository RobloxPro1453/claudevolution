# Kanıt görüntüleri (yerel, commitlenmez)

09.12.2026 beta CDP koşusu (`Ofis Beta.exe`, port 9222, Playwright connectOverCDP):

- `2026-12-09-beta/01-acilis.png` — Home: solda projeler, merkezde oturumlar (premium beyaz).
  Not: gerçek kullanıcı oturum başlıklarını içerir; bu yüzden PNG'ler gitignore'lu, yerelde kalır.
- `2026-12-09-beta/02-yeni-oturum.png` — ilk hâli: başlık + placeholder tekrarı ve "Build" seçici görünür.
- `2026-12-09-beta/03-yeni-oturum-temiz.png` — düzeltmeler sonrası: kutusuz başlık tek kez,
  boş composer, seçici yok. Sketch hissi budur.

Tekrar üretme: beta kanalıyla build+pack, exe'yi
`OPENCODE_DESKTOP_REMOTE_DEBUGGING_PORT=9222` + izole test köküyle başlat,
Playwright `chromium.connectOverCDP` ile bağlan, screenshot al, süreçleri yoldan kapat.
