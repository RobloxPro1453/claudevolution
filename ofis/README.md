# `ofis/` — Akıllı Ofis masaüstü arayüzü

Tauri v2 + React 19 + TypeScript + Vite. Arayüz Swiss çapasıyla sıfırdan yazıldı; kurallar ve
sınıf envanteri `DESIGN.md`'de. Veri şimdilik `src/api/mockClient.ts` içinde duruyor; gerçek motor
`src/api/client.ts` arkasına bağlanacak, görünümler değişmeyecek.

## Beş durak

| # | Ekran | İşi |
|---|---|---|
| 01 | Bugün | Ne oluyor, hangi karar insanı bekliyor. Onaylama buradan tek tıkla. |
| 02 | Brief | Üç soruda kullanım kurgusu, sonra kapsam kilidi. |
| 03 | Görev | Diff, kontroller, notlar; onayla / reddet. |
| 04 | Filo | Motor durumu, beş saatlik ve haftalık kota, günlük sınır. |
| 05 | Ayarlar | Kota politikası, bildirim, kayıt, toplu duraklatma. |

## Çalıştırma (Windows PowerShell)

```powershell
cd ofis
npm.cmd install
npm.cmd run dev          # yalnız arayüz, http://localhost:1420
npm.cmd run build        # tsc --noEmit + vite build
cd src-tauri
cargo build              # Rust kabuğu (pencere) derlemesi
```

Masaüstü penceresiyle açmak için `npm.cmd run tauri dev`. Paket üretmeden önce
`src-tauri/icons/` altına simge eklenip `tauri.conf.json` > `bundle.icon` doldurulmalı.

## Yapı

- `src/api/types.ts` — veri sözleşmesi (`Snapshot`, `Task`, `BriefState`, `OfficeApi`).
- `src/api/client.ts` — tek giriş noktası; bugün `mockClient`, yarın gerçek istemci.
- `src/components/common/` — `Sheet` (sol dizgi sütunu), `PageHead`, `ToastHost`.
- `src/components/layout/AppShell.tsx` — marka, üst çubuk, sol menü.
- `src/styles/tokens.css` — renk/ölçü değişkenleri; `app.css` — tek stil dosyası.
- `src/views/` — beş ekran, her biri `ViewProps` alır.

## Notlar

- Uygulama adı iki yerde aynı olmalı: `src/config/app.ts` > `APP_NAME` ve
  `src-tauri/tauri.conf.json` > `productName` / `windows[0].title`.
- `?v=fleet` gibi sorgu parametresi ekranı doğrudan açar (bildirimden gelmek için).
- `src-tauri/Cargo.toml` içinde `crate-type` bilerek `["staticlib", "rlib"]`: `cdylib` Windows
  gnullvm hedefinde PE/COFF DLL'in 65.535 sembol sınırını aşıyordu (`ld.lld: too many exported
  symbols`). Masaüstü için DLL gerekmiyor.
- `src-tauri/target/`, `src-tauri/gen/` ve `dist/` üretilen klasörlerdir; sürüm kontrolüne girmez.
- `capabilities/default.json` yalnız `core:default` iznini verir; yeni eklenti izni bilinçli eklenir.
- Her tıklanabilir öğe gerçek bir durum değiştirir; ölü düğme yok.
