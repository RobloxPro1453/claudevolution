# bench/history — ölçüm arşivi (B9)

Ölçüm koşularının **tarihli, eklemeli** arşivi. `bench/baseline.json` tek güncel
kayıttır ve yalnız evolve ile hareket eder; bu arşiv onu **ezmez**, her koşunun
ham sonucunu tarihli bir dosyada saklar.

## Biçim

- Her koşu bir dosya: `bench/history/<YYYY-MM-DD>.json`, aynı tarihte ikinci
  koşu `<tarih>-2.json`, üçüncü `<tarih>-3.json` diye gider. Dosyalar özel
  (`wx`) oluşturulur: var olan girdi hiçbir yolla ezilmez.
- `index.jsonl` arşiv sırasıyla bir satır kazanır: `{file, date, version, source}`.
- Girdi şeması (1):

  ```json
  {
    "schema": 1,
    "date": "2026-12-10",
    "version": "1.0.40",
    "source": "bench/baseline.json",
    "label": null,
    "conditions": {},
    "result": { "version": "…", "date": "…", "A": {…}, "B": {…}, "sizes": {…} }
  }
  ```

  `result`, `baseline.json` / `results/*.json` ile aynı ham biçimdir;
  `conditions` koşumu yapanın kaydettiği ölçüm koşullarıdır (eski kayıtlarda
  yoksa boş nesne kalır — uydurulmaz). `source`, yükün geldiği yerdir.

## Arşivleme

```js
import { append, readAll, verify } from "./history.js";

append(root, result, { date: "2026-12-10", conditions: { gitRef: "…", not: "…" } });
const all = readAll(root);   // en eski → en yeni; bozuk dosya adıyla hata verir
const check = verify(root);  // { ok, count, problems } — atmadan raporlar
```

Tarih/sürüm/koşullar çağırandan gelir; modül saat ya da ortam okumaz, aynı
girdi aynı girdiyi üretir.

## Tohum kayıtlar

Bu klasördeki ilk üç girdi mevcut kayıtlardan arşivlendi (ham yük bire bir):

| Dosya | Kaynak | Sürüm |
|---|---|---|
| `2026-11-12.json` | `bench/results/2026-11-12.json` | 0.1.0 |
| `2026-11-12-2.json` | `bench/results/2026-11-12-2.json` | 1.0.0 |
| `2026-12-10.json` | `bench/baseline.json` | 1.0.40 |

Kurallar: eklemeli yaz, dosyayı silme/düzeltme; yanlış kayıt yeni girdiyle
(yeni tarih ya da aynı tarihte sonraki sıra) düzeltilir.
