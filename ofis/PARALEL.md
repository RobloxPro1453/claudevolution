# Paralel çalışma notu

Bu turda arayüz `evrim/ofis-swiss` dalında, dört paralel ajan ve tek orkestratörle yazıldı.

## Dosya sahipliği

| Kim | Yalnız yazdığı |
|---|---|
| Orkestratör | `src/api/*`, `src/styles/*`, `src/App.tsx`, `src/components/**`, `src/config/**`, `src/views/TodayView.tsx`, `DESIGN.md` |
| Ajan 1 | `src/views/BriefView.tsx` |
| Ajan 2 | `src/views/TaskView.tsx` |
| Ajan 3 | `src/views/FleetView.tsx` |
| Ajan 4 | `src/views/SettingsView.tsx` |

Ortak dosyalar önce bitti ve donduruldu; ajanlar `app.css`'e, tiplere ve istemciye dokunmadı.
Böylece çakışma olmadı, birleştirme tek elden yapıldı.

## Doğrulama

```powershell
cd ofis
npm.cmd run typecheck
npm.cmd run build
cd src-tauri; cargo build
```

Ayrıca uygulama tarayıcıda açılıp Lighthouse ile denetlendi: erişilebilirlik 100, en iyi
uygulamalar 100, konsol hatası yok. Renk/gölge/yarıçap denetimi: yalnız beş renk, sıfır gölge,
sıfır gradyan, sıfır yuvarlama.
