# core/fleet — saf filo çekirdeği

Ağ yok, CLI yok, saat okuma yok (gerekli yerde enjekte edilir). Buradaki beş modül
ikinci dalganın (`master-brain.js`, `project-manager.js`) alt katmanıdır: karar,
projeksiyon, kabul, kota ve kayıt ayrı ayrı test edilebilir kalsın diye saf tuttular.

| Dosya | Tek işi | Dışa açılanlar |
|---|---|---|
| `band-decision.js` | Dört sinyalli Başmimar skoru, %85 devri | `WEIGHTS`, `HANDOFF_THRESHOLD`, `scoreEngine`, `quotaUsedPctOf`, `chooseMaster` |
| `forecast.js` | 5s/7g kullanım projeksiyonu | `WINDOWS`, `FIVE_HOUR_MS`, `WEEK_MS`, `projectUsage` |
| `admission-gate.js` | Sınırlı FIFO kabul kapısı | `AdmissionGate`, `DEFAULT_MAX_CONCURRENT`, `DEFAULT_MAX_QUEUED`, `DEFAULT_QUEUE_TIMEOUT_MS` |
| `quota-pool.js` | 429 dört sınıf, fırtına-rampası, iki kova, atomik durum | `classify429`, `stormRamp`, `remaining`, `consume`, `resetIfDue`, `loadState`, `saveState`, `updateState`, `KINDS` |
| `plugins.js` | Bellek içi motor/adaptör defteri | `PluginRegistry`, `registerPlugin`, `getPlugin`, `listPlugins`, `unregister`, `clearPlugins` |

## Başmimar skoru (`band-decision.js`)

Dört sinyal 0-100'dür; ağırlıklar sabittir ve toplamları 1'dir:

| Sinyal | Ağırlık | Anlam |
|---|---:|---|
| `intelligence` | 0.45 | modelin zekâsı — en yüksek ağırlık |
| `efficiency` | 0.30 | geçmiş verim (token/başarı) |
| `quotaHealth` | 0.15 | kotanın sağlığı |
| `warmContext` | 0.10 | sıcak bağlam / önbellek |

`scoreEngine(signals, {weights})` 0-100 döner; eksik/NaN/negatif sinyal 0, 100 üstü
100 sayılır, ağırlıklar toplam ağırlığa bölünerek normalize edilir. `chooseMaster`
skoru azalan, eşitlikte kimliği artan sırada dizer (deterministik). Kota kullanımı
`quotaUsedPct`, `usedPct`, `quota.usedPct` ya da `quota.utilization` alanlarından
okunur. **`HANDOFF_THRESHOLD = 85`**: kullanımı bu eşiğe ulaşan motor (`>= 85`)
yeni iş almaz; sıradaki uygun motor seçilir ve `handoff: true` döner. Uygun motor
yoksa en iyi motor yine seçilir (`reason: "all-exhausted"`) — kilitlenme olmaz.

## Projeksiyon (`forecast.js`)

`projectUsage({usedPct, elapsedMs, windowMs})` şimdiye kadarki hızı pencere sonuna
taşır: `projectedPct`, `minutesLeft` (tükenmeye kalan dakika, tükenmeyecekse
`null`), `willExceed`, `confidence` (gözlenen pencere oranı, 0-1) ve `reason`.
`windowMs <= 0`, negatif `elapsedMs`, NaN ya da eksik alan güvenli boş sonuç verir;
sıfır/negatif pencereye asla bölünmez. `elapsedMs > windowMs` bayat okumadır:
kalan süre negatife düşmez, güven 1 olur.

## Kabul kapısı (`admission-gate.js`)

`maxConcurrent` izin, `maxQueued` bekleyen, `queueTimeoutMs` üst sınır. `enqueue`
`Promise<boolean>` döner: `true` izin, `false` kuyruk dolu / zaman aşımı / iptal /
`drain`. Sıra yüksek `priority` (0-9, varsayılan 9) sonra FIFO (`at`) sonra artan
kimliktir. `release()` izni en uygun bekleyene devreder (aktif sayısı değişmez),
yoksa sayacı düşürür. `drain()` bekleyenleri `false` ile boşaltır, aktifleri korur;
`snapshot()` `{active, queued, maxConcurrent, maxQueued, capacity, waiters, stats}`
verir. `clock` seçeneğiyle sahte saat/zamanlayıcı enjekte edilebilir.

## Kota havuzu (`quota-pool.js`)

Kova `{used, limit, resetsAt}`: `used`/`limit` aynı birimde, `resetsAt` ms epoch.
`consume`/`remaining`/`resetIfDue` saftır; yeni kova döndürür. `limit <= 0` ise
`remaining()` `null` (bilinmiyor), `0` değil.

`classify429({status, headers, body})` dört sınıftan birini **metin** olarak döner:
`quota_exhausted` (5h/7d/7d_oi `rejected`, Codex %100, kota gövdesi),
`rate_limit` (`retry-after` / hız başlığı / gövde), `retryable` (başlıksız 429 ve
5xx; tek güvenli deneme), `hard_error` (`x-should-retry: false`, 400/401/403/422,
istek/model hatası). `stormRamp(attempt, {seed})` 1 sn taban, 2× büyüme, 60 sn tavan,
±%20 jitter; aynı `seed + attempt` aynı milisaniyeyi verir (testler deterministik).

Durum `<root>/.evrim/fleet.state.json` dosyasındadır: `{version: 1, five, week,
updatedAt}`. `saveState` atomik yazar (geçici dosya + `rename`), `updateState`
`core/lib/filelock.js` `withFileLock` ile oku-değiştir-yaz yapar; bozuk dosya boş
duruma düşer. Testler `tests/fleet-pure.test.js` içinde, ağsız ve sahte saatle koşar.
