# Paralel çalışma notu

Bu tur `evrim/ofis-swiss` dalında, dört paralel ajan ve tek orkestratörle yazıldı; arayüz
Swiss'ten koyu cam (glassmorphism) yönüne çevrildi.

## Dosya sahipliği

| Kim | Yalnız yazdığı |
|---|---|
| Orkestratör | `src/api/*`, `src/styles/*`, `src/App.tsx`, `src/components/layout/*`, `src/views/WorkspaceView.tsx`, `src/components/common/*`, `DESIGN.md` |
| Ajan 1 | `src/components/office/OfficeFloor.tsx` |
| Ajan 2 | `src/components/chat/ChatPanel.tsx` |
| Ajan 3 | `src/views/NewProjectView.tsx` |
| Ajan 4 | `src/components/settings/ProjectSettings.tsx` |

Ortak dosyalar (tipler, istemci, stil, kabuk) önce bitti ve donduruldu; ajanlar bunlara
dokunmadı. Böylece çakışma olmadı, birleştirme ve rötuş tek elden yapıldı.

## Doğrulama

```powershell
cd ofis
npm.cmd run typecheck
npm.cmd run build
cd src-tauri; cargo build
```

Tarayıcıda Lighthouse: erişilebilirlik 100, en iyi uygulamalar 100, konsol hatası yok.
Üretim önizlemesi (`vite preview`) ayrı portta açılıp akışlar denendi: proje seçme, mesaj yazma,
yeni proje sihirbazı (5 adım), ayarlar paneli, beklemedeki projeye cevap verince çalışmaya dönme,
biten projede geniş özet sohbeti.

## Sunucusuz sürüm

İlk release denemesi `ERR_CONNECTION_REFUSED` verdi: `tauri` bağımlılığında `custom-protocol`
kapalı olduğu için exe `devUrl`'i (localhost:1420) açıyordu. Özellik açıldı; arayüz artık exe'nin
içinde (`build.frontendDist` = `../dist`) ve uygulama sunucusuz, portsuz açılıyor. Kullanıcıya
verilen kopya `%LOCALAPPDATA%\Ofis\Ofis.exe`, masaüstünde `Ofis` kısayolu.
