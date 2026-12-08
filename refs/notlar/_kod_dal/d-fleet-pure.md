# d-fleet-pure raporu (`evrim/km1-km2`)

## Değişen dosyalar

- `core/fleet/band-decision.js` (104 satır)
- `core/fleet/forecast.js` (71 satır)
- `core/fleet/admission-gate.js` (138 satır)
- `core/fleet/quota-pool.js` (212 satır)
- `core/fleet/plugins.js` (80 satır)
- `core/fleet/README.md` (yer tutucu değil; sabitler ve sözleşmeler belgeli)
- `tests/fleet-pure.test.js` (YENİ, 44 test)

Başka dosyaya dokunulmadı; git komutu çalıştırılmadı.

## Export sözleşmeleri

### `band-decision.js`
- `WEIGHTS = { intelligence: 0.45, efficiency: 0.30, quotaHealth: 0.15, warmContext: 0.10 }`
- `SIGNAL_KEYS`, `HANDOFF_THRESHOLD = 85`
- `scoreEngine(signals, {weights?}) -> number (0-100)`; eksik/NaN/negatif sinyal 0, >100 → 100; ağırlıklar toplam ağırlığa bölünür.
- `quotaUsedPctOf(engine) -> number|null` (`quotaUsedPct`, `usedPct`, `quota.usedPct`, `quota.utilization`).
- `chooseMaster(engines, {threshold?, weights?}) -> { master, score, engine, handoff, reason, threshold, ranked[] }`
  - Eşik dışlayıcı: `usedPct < 85` uygun. Eşitlikte kimlik artan (deterministik).
  - `reason`: `top | quota-handoff | all-exhausted | empty`. Uygun motor yoksa en iyi yine seçilir.

### `forecast.js`
- `MINUTE_MS`, `FIVE_HOUR_MS`, `WEEK_MS`, `WINDOWS = { five, "5h", week, "7d" }`
- `projectUsage({usedPct, elapsedMs, windowMs}) -> { projectedPct, minutesLeft, willExceed, confidence, reason }`
  - `minutesLeft` tükenmeye kalan dakika; tükenmeyecekse `null`.
  - Geçersiz girdide `{null, null, false, 0, "invalid"}`; `windowMs <= 0` bölme yok.
  - `reason`: `invalid | no-elapsed | idle | stale | exceeds | fits`.

### `admission-gate.js`
- `AdmissionGate` sınıfı; `DEFAULT_MAX_CONCURRENT=4`, `DEFAULT_MAX_QUEUED=64`, `DEFAULT_QUEUE_TIMEOUT_MS=5000`, `PRIORITY_MIN=0`, `PRIORITY_MAX=9`.
- `enqueue({priority?, timeoutMs?, signal?}) -> Promise<boolean>`
- `release() -> snapshot`, `drain() -> {cancelled, snapshot}`, `snapshot() -> {active, queued, maxConcurrent, maxQueued, capacity, waiters[], stats}`
- Sıra: priority (9 yüksek) → `at` FIFO → artan kimlik. `clock` seçeneğiyle sahte saat enjekte edilir.

### `quota-pool.js`
- `STATE_REL = ".evrim/fleet.state.json"`, `STATE_VERSION=1`, `WINDOW_MS`
- `KINDS = { RATE_LIMIT: "rate_limit", QUOTA_EXHAUSTED: "quota_exhausted", RETRYABLE: "retryable", HARD_ERROR: "hard_error" }`
- `RAMP_BASE_MS=1000`, `RAMP_FACTOR=2`, `RAMP_MAX_MS=60000`, `RAMP_JITTER=0.2`
- `classify429({status?, headers?, body?}) -> "rate_limit" | "quota_exhausted" | "retryable" | "hard_error"` (çıplak başlık nesnesi / gövde metni / durum kodu da kabul).
- `stormRamp(attempt, {seed?, baseMs?, factor?, maxMs?, jitter?}) -> ms`; aynı `seed+attempt` deterministik.
- `remaining(bucket) -> number|null` (limit<=0 → null), `consume(bucket, amount) -> bucket` (saf), `resetIfDue(bucket, now, windowMs?) -> bucket` (saf).
- `normalizeBucket/normalizeState`, `emptyState`, `stateFile`
- `loadState(root)`, `saveState(root, state)` (atomik), `updateState(root, fn)` (`withFileLock` oku-değiştir-yaz, `updatedAt` damgalar).

### `plugins.js`
- `PluginRegistry` sınıfı (`register/get/list/unregister/clear/size`)
- Paket geneli: `defaultRegistry`, `registerPlugin`, `getPlugin`, `listPlugins(kind?)`, `unregister`, `clearPlugins`
- `PLUGIN_ID_RE`, `MAX_ID_LENGTH=128`, `MAX_KIND_LENGTH=64`; çift kayıt/eksik alan hata, bilinmeyen kimlikte `get→null`, `unregister→false`.

## Testler ve sonuç

Komut: `node -e "import('./tests/fleet-pure.test.js')..."`

- **44/44 test geçti** (0.0 sn, ağ yok, sahte saat).
- Kapsam: negatif/NaN/uç değerler, %85 sınırı (84.99 vs 85), deterministik eşitlik, 429 dört sınıf, FIFO/priority/timeout/drain/abort, atomik state + kilit kalıntısı + bozuk dosya, plugin çift kayıt/eksik alan.
- `tests/architecture.test.js` ayrıca koşuldu: 4/4 geçti (sıfır bağımlılık, katman, 1000 satır freni).

## Bilinen eksikler / notlar

- `classify429` çıplak bir gövde nesnesini (`{error:{type}}`) başlık sanır; açık `{status, headers, body}` kullanılmalı. README'de belgelendi.
- `AdmissionGate` zamanlayıcıları `unref` etmez; kuyrukta bekleyen varken süreç açık kalır (gerçek üretimde bekleyen iş varken bu doğru, testte sahte saat kullanılıyor).
- `fleet-pure.test.js` `tests/run.js` listesine **eklenmedi** (ortak dosya, ana ajanın işi). Ana ajan isterse listedeki `pe` sonrasına `fleet-pure` eklemeli.
- `band-decision` kota alanları dışında (ör. `quotaHealth` sinyalinden türetme) kota okumaz; bilinçli olarak açık alanlar (`quotaUsedPct`, `usedPct`, `quota.*`) yeğlendi.
- İkinci dalga (`master-brain`, `project-manager`) bu modülleri doğrudan içe aktarabilir; `quota-pool` tek yazıcı için `updateState`, çok süreç için `withFileLock` sözleşmesini sunar.
