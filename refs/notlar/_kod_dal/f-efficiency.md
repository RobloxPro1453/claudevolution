# f-efficiency — Verim Laboratuvarı (`core/evolve/efficiency-lab.js`)

**Durum: tamam.** Yalnız kendi dosyaları yazıldı; git komutu çalıştırılmadı.

## Değişen dosyalar
- `core/evolve/efficiency-lab.js` (yeni, 397 satır; yalnız `node:fs`, `node:path`, `node:process`)
- `tests/efficiency-lab.test.js` (yeni, 19 test)

## Test sonucu
`node -e "import('./tests/efficiency-lab.test.js').then(...)"` → **19/19 geçti (0.0 sn)**. Ağ yok, model çağrısı yok, npm bağımlılığı yok.

## Dışa verilen sözleşmeler

### ASI ham iz yansıtması
- `reflectTraces(traces: any[]) → { count, summaries, raw }`
  - `summaries[i] = { index, goal, actions: string[], errors: string[], outcome, metrics }`
  - `goal`: `goal`/`hedef` alanından kırpılmış metin.
  - `actions`: adım metni ya da `{action|tool|name|type|kind}` adı; en fazla 500.
  - `errors`: `errors` + eylem nesnesindeki `error`/`failed`; **tekilleştirilir**, en fazla 500.
  - `outcome`: açık `outcome` metni; yoksa `errors` varsa `"failed"`, değilse `"ok"` (başarı iddiası ölçü değil).
  - `metrics`: yalnız sonlu sayılar; boolean → 1/0; NaN/Infinity/metin atılır.
  - `raw`: girdi dizisinin sığ kopyası (ham izler aynen saklanır). Dizi değilse hata.

### Hibrit çok amaçlı Pareto
- `paretoFront(candidates, objectives, { hardFloor } = {}) → aday[]` (yalnız domine edilmeyenler; girdi sırası korunur).
- `paretoReport(candidates, objectives, { hardFloor } = {}) → { front, dominated: [{candidate,index,by:number[]}], belowFloor, unmeasured }`.
- `dominates(aValues, bValues, objectives) → boolean` (aynı sıradaki hedef değer dizileri).
- `objectives`: `["passRate", { key:"invTokens", direction:"min" }]` / `{key, dir}` / `{key, minimize:true}`. Varsayılan yön `max`.
- Aday ölçüsü: `candidate.metrics[key]`, yoksa düz `candidate[key]`.
- **`hardFloor`:** `{ passRate: 0.8 }` gibi. Maximization hedefinde alt sınır, **minimization hedefinde üst sınır** (bütçe) olarak uygulanır; tabanı doğrulanamayan (ölçüsü eksik) aday da elenir.
- Ölçülemeyen aday (eksik/NaN hedef) sınıra **giremez** ve `unmeasured`'da raporlanır; domine etmez.

### 3-yönlü bileşen birleştirme
- `mergeThreeWayComponents(base, left, right, { onConflict = "left" } = {}) → { merged, conflicts, clean }`
  - Bileşen = ad → metin (string). `base/left/right` nesne.
  - Kural: `left === right` → o; `left === base` → sağ; `right === base` → sol; ikisi de değiştiyse çakışma.
  - Çakışma çözümü deterministik: biri diğerini **içeriyorsa** kapsayan (uzun) kazanır; yoksa `onConflict` (`left` varsayılan, `right`, `both`, `throw`).
  - `both` seçilirse `<<<<<<< left ... ======= ... >>>>>>> right` bloğu yazılır (hiçbir metin düşmez).
  - `conflicts[i] = { component, base, left, right, chosen }`; `clean = conflicts.length === 0`.
  - Bir tarafta silinen ve diğerinde değişmeyen bileşen sonuçtan çıkar; tek tarafta eklenen girer.

### CompositeStopper
- `shouldStop(history, opts) → { stop, reason, detail }`; `reason: "maxRounds" | "patience" | "budget" | null`.
- `new CompositeStopper(opts).shouldStop(history)` aynı sonucu verir.
- `opts: { maxRounds=Infinity, patience=3, minDelta=0, budget=Infinity, score?, cost? }`.
  - `history`: sayı dizisi ya da `[{ score|value|metrics.combinedScore, cost|usd }]` tur kayıtları.
  - Varsayılan skor: `score`/`value`/`metrics.combinedScore`/`metrics.combined_score`/`metrics.score`; gerekirse `opts.score(entry)`.
  - Varsayılan maliyet: `cost`/`usd`/`metrics.cost`; gerekirse `opts.cost(entry)`.
  - Sıra: `maxRounds` → `budget` (toplam maliyet ≥ bütçe) → `patience` (en iyi skordan `minDelta`'lık ilerleme olmayan ardışık tur ≥ patience). `patience <= 0` doygunluk kontrolünü kapatır.
  - `detail`: `{ rounds, stale, best, spent, seen }` (duruma göre alt küme).

### Atomik arşiv
- `saveRound(root, round, { overwrite = false } = {}) → { file, round: n }`
  - Dosya: `<root>/.evrim/lab/round-<n>.json`; `n` `round`/`n`/`tur` alanından ya da pozitif tam sayıdan.
  - **tmp + fsync + rename** (Windows EPERM/EACCES/EBUSY için geri çekilmeli yeniden deneme); geçici dosya kalmaz.
  - Aynı tur varsa `overwrite` olmadan hata (sıfır silme); geçersiz `n` hata.
- `loadHistory(root) → { rounds: object[], problems: [{file, name, error}] }`
  - Yalnız `round-<n>.json`; numara sırasıyla. Bozuk JSON / dizi / okunamayan dosya `problems`'a yazılır (sessizce yutulmaz). Dosya adı numarası ile iç `round` uyuşmazsa problem + dosya adı numarası esas.
  - Arşiv yoksa `{ rounds: [], problems: [] }`.
- `latestRound(root) → object | null` (en yüksek geçerli tur; bozuk dosyalar `loadHistory` ile görülür).
- `labDir(root)`, `labFile(root, n)`, `LAB_SUBDIR = ".evrim/lab"`.

### bench/ dokunulmazlığı
- Yazım yolu `assertOutsideBench` ile denetlenir: hedef `bench/` altına düşerse hata. `saveRound` yalnız `.evrim/lab/` yazar.
- Test: `bench/chaos/senaryo.json` içeriği ve ağacı, tüm fonksiyonlar çalıştıktan sonra birebir aynı.

## Notlar / bilinen eksikler
- **`doğrulanamadı`:** tam paket testi (`tests/run.js`) çalıştırılmadı (protokol gereği yalnız kendi testi). Mimari testlerin satır/bağımlılık kuralları elle doğrulandı (397 satır, yalnız `node:`).
- `shouldStop` tur kayıtlarında varsayılan olarak `combinedScore` arar; laboratuvar turları farklı bir skor alanı kullanacaksa `opts.score` verilmeli (aksi halde `seen = 0`, patience tetiklenmez).
- Pareto sınırı GEPA'daki frekans-ağırlıklı seçiciyi ve MAP-Elites ada arşivini içermez (KM2 madde 6 kapsamı dışı; istenirse ayrı adım).
- `reflectTraces` kasıtlı olarak LLM/çağrı yapmaz; "yansıtma" deterministik özettir, model yorumu değil.
