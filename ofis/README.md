# `ofis/` — Akıllı Ofis masaüstü iskeleti

Tauri v2 + React 19 + TypeScript + Vite + Tailwind v4 tabanlı tasarım denemesi. Arayüz şimdilik `src/api/mockClient.ts` üzerinden bellek içi sahte veriyle çalışır; gerçek `core/` motoru sonradan `src/api/` içinden bağlanır.

## Çalıştırma (Windows PowerShell)

```powershell
cd ofis
npm.cmd install
npm.cmd run dev          # yalnız arayüz, http://localhost:1420
cd src-tauri
cargo check              # Rust kabuğunu derlemeden denetle
cd ..
npm.cmd run tauri dev    # masaüstü penceresiyle çalıştır
```

Üretim derlemesi için önce arayüzü derleyin, sonra paketleyin:

```powershell
npm.cmd run build
npm.cmd run tauri build
```

## Notlar

- Uygulama adı tek yerden gelir: `src/config/app.ts` içindeki `APP_NAME`. Pencere başlığı ve `src-tauri/tauri.conf.json` içindeki `productName` / `title` aynı değeri taşımalıdır.
- `src/api/client.ts` tek giriş noktasıdır; şu an `mockClient` dışa aktarılır. Gerçek uç bağlandığında yalnız bu dosya değişir, görünümler dokunulmaz.
- Rust komutu `ping` örnek olarak durur (`invoke("ping")` → `"pong"`); başka komut eklenecekse `src-tauri/src/lib.rs` içindeki `generate_handler!` listesine yazılır.
- `capabilities/default.json` yalnız `core:default` iznini verir; yeni eklenti izinleri bilinçli olarak eklenir.
- `src-tauri/target/` ve `src-tauri/gen/` üretilen klasörlerdir, sürüm kontrolüne girmez (`ofis/.gitignore`).
- `bundle.icon` boştur; Windows kurulum paketi (NSIS) üretmeden önce `src-tauri/icons/` altına simgeler eklenip `bundle.icon` doldurulmalıdır.

## Tasarım kırmızı çizgileri

- Yalnız `src/styles/tokens.css` değişkenleri ve `src/styles/app.css` sınıfları kullanılır; yeni global CSS dosyası açılmaz.
- Neon/gradyan, zifiri siyah, `hover:scale`, `shadow-*`, bölüm bölüm `fade-slide-up`, ALL-CAPS etiket, `A · B · C` meta dizimi ve buton sonunda `→` yasaktır.
- Tüm metinler sade Türkçe cümle düzenindedir (sentence case).
- Her tıklanabilir öğe gerçek bir state değiştirmelidir; ölü buton yok.
- Her ekran/panel `loading`, `empty`, `error`, `busy` durumlarını `StateGate` ile ele alır.
- Sayılar `tabular` / `mono` sınıfıyla hizalanır.
