# `ofis/` — ürün belgeleri ve fork planı

> **Önce oku: [`BUYUK_RESIM.md`](BUYUK_RESIM.md)** — kanonik karar defteri ve faz planı.
> Bu klasörde uygulama kodu yok (09.12.2026 temizliği): eski Tauri cam prototipi
> [`arsiv/2026-12-09-tauri-cam-prototip/`](arsiv/README.md) altında, silinmeden durur.

## Bu klasörde ne var?

| Dosya | Nedir |
|---|---|
| `BUYUK_RESIM.md` | Tek kanonik karar defteri + faz planı (önce oku) |
| `HARNESS.md` | Fork adayı araştırması (OpenCode kararı + v2 düzeltmesi) |
| `SENARYO.md` | Ahmet/Raf kullanım hâlleri (döngü anlatımı düzeltildi) |
| `DESIGN.md` | Reddedilen cam tasarımın tarihi (üst bölüm bağlayıcı kayıt) |
| `PARALEL.md` | Paralel ajan çalışma dersi (tarihsel) |
| `arsiv/` | Arşivlenen prototip + gerekçesi |

## Yön

Uygulama sıfırdan yazılmaz: **OpenCode fork** edilir (pin v2.4.6 önerisi), tasarımı
bozulmadan giydirilir, önce arayüz biter, çekirdek en sonda oturur.
Fork'un kodu bu repoya girmez (ayrı konumda durur); burası karar ve planın evidir.

Geri dönüş noktası: lokal tag `checkpoint-20261209-temizlik`.
