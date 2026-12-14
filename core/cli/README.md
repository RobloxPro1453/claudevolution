# core/cli: komut uygulamaları

`bin/cv.js` tek yönlendiricidir: `COMMANDS` tablosundaki 31 komut adından `core/cli/<ad>.js` içindeki
`run(args, ctx)` fonksiyonunu dinamik olarak çağırır. Yeni komut = tabloya bir satır + bu klasöre bir dosya;
ikisi de `architecture.test.js` ile birebir denetlenir.

| Grup | Komutlar |
|---|---|
| Kurulum/sürüm | `setup`, `init`, `kip`, `adopt`, `update` |
| Durum/tanı | `doctor`, `status`, `usage`, `gate`, `guard`, `lock`, `recover` |
| Otonom çevrim | `cycle`, `round`, `tune` |
| İş yürütme | `delegate`, `council`, `intent`, `stack`, `check`, `probe`, `ref` |
| Evrim/ölçüm | `evolve`, `bench`, `distill`, `lesson`, `statement` |
| Bildirim | `watch`, `telegram` |
| Beceri | `skills`, `select` |

Komut olmayan üç dosya da burada yaşar ama `bin/cv.js` tablosunda yoktur:

- `migrate.js` — `cv update`'in sürümlü göç/yedek/geri-alma kütüphanesi (dosya bazlı plan + manifest).
- `prereq.js` — `cv doctor --install-deps` önkoşul kurulum yardımcısı.
- `_project.js` — proje kökü gerektiren komutların ortak girişi (config doğrulamalı yükleme).

Ortak kurallar: iş mantığı bu klasörde yazılmaz, alan modüllerine (`core/<alan>/`) delege edilir;
komut dosyaları yalnız argüman ayrıştırır, çıktıyı basar ve çıkış kodunu döndürür.
