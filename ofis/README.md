# `ofis/` — Ofis masaüstü arayüzü

Tauri v2 + React 19 + TypeScript + Vite. Koyu cam (glassmorphism) arayüz; kurallar ve sınıf
envanteri `DESIGN.md`'de. Veri şimdilik `src/api/mockClient.ts` içinde; gerçek motor
`src/api/client.ts` arkasına bağlanacak, ekranlar değişmeyecek.

## Akış

1. **Açılış.** Sol panelde projeler (durum noktası, yüzde, çalışıyor/seni bekliyor) ve kota.
2. **Proje seç.** Çalışma alanı açılır: üstte proje adı, yol, durum ve yüzde; ortada ofis katı
   (masalarda ajanlar, ne yaptıkları ve ilerleme); sağda Başmimar sohbeti.
3. **Yeni proje.** Beş adım: ad ve klasör → kim kullanacak → ilk sürümde ne görünsün → hangi
   motor → isteğe bağlı not. "Projeyi başlat" projeyi açar, ajanlar işe başlar.
4. **Çalışırken yön verme.** Sağdaki yazma yerinden not bırakılır, dosya/ekran görüntüsü
   eklenebilir. Mirza notu plana katar; iş durmaz.
5. **Bittiğinde.** Ofis katı kapanır; aynı yer geniş sohbete dönüşür. Mirza ne olduğunu özetler,
   kullanıcı yazarak devam eder (uzun projelerde sonraki tur).
6. **Ayarlar.** Sağ üstteki dişli: otonomi, varsayılan motor, kota politikası, bildirimler.

## Çalıştırma (Windows PowerShell)

```powershell
cd ofis
npm.cmd install
npm.cmd run dev          # yalnız arayüz, http://localhost:1420
npm.cmd run build        # tsc --noEmit + vite build
cd src-tauri
cargo build              # Rust kabuğu (pencere)
```

Masaüstü penceresi: `npm.cmd run tauri dev`. Paket üretmeden önce `src-tauri/icons/` altına
simge eklenip `tauri.conf.json` > `bundle.icon` doldurulmalı.

Derin bağlantı: `?p=yordam` projeyi açar, `?open=new` yeni proje sihirbazını, `?open=settings`
proje ayarlarını açar (bildirimden gelmek için).

## Yapı

- `src/api/types.ts` — veri sözleşmesi (`State`, `Project`, `Agent`, `ChatMessage`, `OfficeApi`).
- `src/api/client.ts` — tek giriş noktası; bugün `mockClient`, yarın gerçek istemci.
- `src/components/layout/AppShell.tsx` — sol panel (projeler, kota).
- `src/components/office/OfficeFloor.tsx` — ofis katı, masa kartları, günlük.
- `src/components/chat/ChatPanel.tsx` — Başmimar sohbeti, ek dosya, geniş özet görünümü.
- `src/components/settings/ProjectSettings.tsx` — sağdan açılan proje ayarları.
- `src/views/NewProjectView.tsx` — beş adımlı yeni proje sihirbazı.
- `src/views/WorkspaceView.tsx` — üst çubuk + sahne (ofis / sohbet / özet).
- `src/styles/tokens.css` + `app.css` — cam yüzeyler, gradyan vurgu, hareket.

## Notlar

- Uygulama adı iki yerde aynı: `index.html` > `title` ve `src-tauri/tauri.conf.json` >
  `productName` / `windows[0].title`.
- `src-tauri/Cargo.toml` içinde `crate-type` bilerek `["staticlib", "rlib"]`: `cdylib` Windows
  gnullvm hedefinde PE/COFF DLL'in 65.535 sembol sınırını aşıyordu (`ld.lld: too many exported
  symbols`). Masaüstünde DLL gerekmiyor.
- `dist/`, `src-tauri/target/`, `src-tauri/gen/` üretilen klasörlerdir.
- Her tıklanabilir öğe gerçek durum değiştirir; ölü düğme yok.
