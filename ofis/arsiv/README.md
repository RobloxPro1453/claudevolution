# Arşiv — silinmedi, buraya taşındı

Kural: gereksiz görülen şey silinmez; tarihi ve **nedeniyle** buraya konur.
Geri dönüş: `checkpoint-20261209-temizlik` tag'inden ya da klasörü geri taşıyarak.

## 2026-12-09 — `2026-12-09-tauri-cam-prototip/`

**Neden arşivlendi:** Tauri + React koyu-cam prototipi (`src/`, `src-tauri/`, `app.css`
1.719 satır, `mockClient.ts` sahte verisi, 52 ikon, sihirbaz, masa metaforu).
Sahip tasarımı "AI slop" diye reddetti (`DESIGN.md` üst bölüm); yeni yön OpenCode
fork + upstream tasarımı bozmadan giydirme (`BUYUK_RESIM.md` §2.1). Prototip taban
değil, ders/referans arşividir. İçindekiler:

- `src/`, `src-tauri/`, `index.html`, `package.json`, `package-lock.json`,
  `vite.config.ts`, `tsconfig*.json`, `.gitignore` — kodun tamamı (git rename ile taşındı,
  tarihçe korunur)
- `README-prototip.md` — prototipin kendi README'si (eski akış anlatımı)
- `_uretilmisler/dist`, `_uretilmisler/node_modules` — üretilmiş çıktılar (git'e girmez,
  fiziksel olarak buraya taşındı, silinmedi)

## Arşiv dışı kalanlar (nedeni)

- `benchmark/`, `manus-skill-research/`, `yetenekler/` — zaten `.gitignore`'lu yerel
  araştırma klasörleri, repoya hiç girmediler; taşımak yerelde çalışan hiçbir şeyi
  düzeltmez, o yüzden yerlerinde duruyorlar.
- `refs/notlar/` (tracked) — paketin araştırma kaydıdır, geçerli referanstır.
- `ofis/DESIGN.md`, `ofis/PARALEL.md` — reddin gerekçesi ve paralel çalışma dersi
  tarihsel kayıttır; üst bölümleri kanonik referans, o yüzden kökte kaldı.
- Kök `PROMAX_*.md`, `ENTRY_POINT.md` vb. — zaten gitignore'lu yerel devir notları.
