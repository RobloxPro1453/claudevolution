# R02 — `bottleneck-master` İnceleme Notu

- **Depo:** `SGrondin/bottleneck` `v2.19.5` (`refs/bottleneck-master`)
- **Lisans:** **MIT** (`LICENSE:1-20`, Copyright © 2014 Simon Grondin) — algoritma ve kod doğrudan uyarlanabilir (MIT atıf yorumu korunarak).
- **Kapsam:** **100 / 100 dosya** (18 `src/*.coffee`, 22 `src/redis/*.lua`, 16 `test/`, 20 `lib/`, 4 `scripts/`, 20 kök dosya).
- **Özet Mimari:** Sıfır bağımlılıklı görev zamanlayıcı ve hız sınırlayıcı. Çekirdek parçalar: öncelik kuyrukları (`Queues`), durum makinesi (`States` + `Job`), yerel ve Redis veri deposu (`LocalDatastore` + atomik Lua betikleri `process_tick.lua` / `register.lua`), anahtar bazlı dinamik sınırlayıcı (`Group`) ve çift tetikli toplulayıcı (`Batcher`).

---

## Bulgular

### R02-001 — Tembel Yakalamalı Rezervuar + Atomik Dosya Kilidi (`process_tick` + `register`)
- **Kaynak:** `src/LocalDatastore.coffee:16-39,77-96,107-116`, `src/redis/process_tick.lua:3-13,49-100,105-128`, `src/redis/register.lua:18-47`
- **Ne yapıyor:**
  - `computeCapacity = min(maxConcurrent - running, reservoir)` (ikisinden biri yoksa diğeri).
  - `conditionsCheck(weight): capacity == null || weight <= capacity`.
  - Pencere yenileme: `now >= lastReservoirRefresh + reservoirRefreshInterval` → `reservoir = reservoirRefreshAmount`.
  - Fazı koruyan yakalamalı artış: `num_intervals = Math.floor((now - lastReservoirIncrease) / reservoirIncreaseInterval)`; `incr = Math.min(reservoirIncreaseAmount * num_intervals, reservoirIncreaseMaximum - reservoir)`; `lastReservoirIncrease += num_intervals * reservoirIncreaseInterval`.
  - Süresi dolmuş kiralama süpürmesi (`process_tick.lua:49-100`) her erişimde tembel çalışır; arka plan daemon gerekmez.
  - `minTime` aralığı: `wait = Math.max(nextRequest - now, 0); nextRequest = now + wait + minTime`.
- **Neden gerekli (`claudevolution` eksiği):**
  1. `core/delegate/slots.js:170-205` (`checkReservoir`) `.evrim/slots/reservoir-<kind>.json` üzerinde **kilitsiz oku-değiştir-yaz** yapıyor (`withFileLock` kullanmıyor) — paralel şeritler yarış durumuna girip çift tüketim yapabilir.
  2. `checkReservoir` yalnız sabit `weight=1` kayan pencere destekliyor; token/maliyet ağırlığı, `minTime` aralığı ve token-bucket dolumu yok.
  3. `core/autonomy/gates.js` ve `guard.js` yalnızca reaktif yüzde denetliyor; aynı dakikada başlayan paralel şeritler için atomik `reserve → settle` kota ayrımı yok.
- **Nasıl uyarlanır:**
  - Hedef: `core/delegate/slots.js`, `core/autonomy/gates.js`, `core/autonomy/guard.js` (tüm 4 platform: Claude, Antigravity, Codex, OpenCode).
  - `checkReservoir` içine `core/lib/filelock.js:withFileLock` ekle; kilidi alınca önce `processTick(state, now)` (süresi dolmuş lease süpürme + faz koruyan rezervuar dolumu) çalıştır, sonra ağırlıklı düşüm yap.
  - `gates.js`/`guard.js` için `reserveQuota(estWeight)` / `settleQuota(estWeight, actualWeight)` ekle.
- **Efor:** `S` (`slots.js` kilit + tick) / `M` (`gates.js` reserve/settle).

### R02-002 — Öncelik Kuyruğu, Geri Basınç Stratejileri (`highWater`) ve Sürü Etkisi Önleme (`minTime`)
- **Kaynak:** `src/Bottleneck.coffee:1-2,17,23-39,220-244`, `src/LocalDatastore.coffee:52,98-100,120-131`, `src/Queues.coffee:6-26`, `src/Job.coffee:15-17`
- **Ne yapıyor:**
  - 10 öncelik seviyesi (`0..9`, varsayılan `5`).
  - Aşırı ağırlık koruması: `maxConcurrent != null && weight > maxConcurrent` ise anında ret (kalıcı kilitlenmeyi önler).
  - `highWater` tavanı dolduğunda 4 strateji: `LEAK (1)` (düşük öncelikli en eskiyi at), `OVERFLOW (2)` (yeni geleni at), `OVERFLOW_PRIORITY (4)` (kesinlikle daha düşük öncelikliyi at), `BLOCK (3)` (tüm kuyruğu boşalt ve `penalty = 15 * minTime || 5000` ms engelle).
- **Neden gerekli:** `core/delegate/slots.js:77-127` sınırsız `.ticket` birikimine açık (`highWater` yok), `minTime` yok (boşalan iki slot aynı milisaniyede ağır derleme başlatır), `weight` yok. `core/delegate/lanes.js:355-390` (`batch`) tüm şeritleri araliksız aynı anda fırlatıyor.
- **Nasıl uyarlanır:** `core/delegate/slots.js`'ye isteğe bağlı `highWater`, `strategy` (`OVERFLOW` / `OVERFLOW_PRIORITY` / `LEAK`), `weight` ve `<kind>.meta.json` üzerinden `minTime` aralığı ekle; `lanes.js:batch` içine yapılandırılabilir şerit başlatma aralığı koy.
- **Efor:** `S`.

### R02-003 — Katı İş Yaşam Döngüsü, Slot Tutan Yeniden Deneme ve Zarif Durdurma (`stop --drain`)
- **Kaynak:** `src/States.coffee:1-43`, `src/Job.coffee:29-96`, `src/Bottleneck.coffee:71,190-218`
- **Ne yapıyor:**
  - Katı durum geçişleri: `RECEIVED (0) → QUEUED (1) → RUNNING (2) → EXECUTING (3) → DONE (4)` + `_assertStatus`.
  - `clearGlobalState()` tek-atımlık koruma: zaman aşımı ile normal tamamlanma yarışını önler; `failed` işleyicisi `retryAfter` (ms) dönerse iş `EXECUTING` durumunda kalarak **slotunu bırakmadan** yeniden denenir.
  - `stop({ dropWaitingJobs: false })` bekleyenleri değil yeni girişleri kapatır, eldeki işi bitirip zarifçe kapanır; çift `stop()` çağrısını reddeder.
- **Neden gerekli:** `core/delegate/lanes.js:22-23,215-231` kara tahta durumlarında geçiş doğrulaması yok; `lanes.js:454-463` (`stop`) yalnızca sert `taskkill /F` yapıyor (yarım kalmış worktree bırakma riski); `core/delegate/verify.js:327-388` (`reviewWithLenses`) geçici JSON/429 hatalarında yeniden denemiyor.
- **Nasıl uyarlanır:** `core/delegate/lanes.js`'ye geçerli durum geçiş tablosu + `--drain` bayrağı (`stop-after-current`) ekle; `verify.js:reviewWithLenses` içine slotu bırakmadan kısa backoff yeniden deneme koy.
- **Efor:** `S`.

### R02-004 — `Group`: Sağlayıcı/Model Bazlı Paylaşımlı Soğuma ve Rezervuar (Tembel TTL)
- **Kaynak:** `src/Group.coffee:7-80`, `src/LocalDatastore.coffee:73-75`
- **Ne yapıyor:** Her anahtar (`key(k)`) için ayrı sınırlayıcı; varsayılan `timeout = 300_000` ms (5 dk), `timeout/2` temizleme aralığı (`.unref()` ile süreç çıkışını bloklamaz), `(nextRequest + timeout) < now` olunca anahtarı düşürür.
- **Neden gerekli:** `core/delegate/choose.js:72-86` yalnızca tek küresel `api-handoff.json` (401/402 için 12 saat) tutuyor; `core/delegate/agent.js:518-585` `health.dead` kümesi bellek içi ve tek çağrılık. Paralel şeritler aynı 429 yiyen `${provider}/${model}` ikilisine tekrar tekrar vuruyor.
- **Nasıl uyarlanır:** `core/delegate/slots.js` içine `${provider}__${model}` anahtarlı `.evrim/slots/reservoir-<key>.json` (unblockTime + tembel TTL temizliği) ekle; `agent.js:chat()` 429 aldığında `retryAfterMs`'yi bu dosyaya yazsın, tüm şeritler çağrı öncesi kontrol etsin.
- **Efor:** `M`.

### R02-005 — `Batcher`: Çift Tetikli (`maxSize` VEYA `maxTime`) Toplulayıcı
- **Kaynak:** `src/Batcher.coffee:4-39`
- **Ne yapıyor:** 39 satırlık yapı: ilk eleman eklenince `maxTime` sayacı başlar, `maxSize` dolunca veya süre bitince tek seferde boşaltır ve tüm bekleyen çağrıları aynı promise ile çözer.
- **Neden gerekli:** `core/autonomy/notify.js` ve uzun koşan şeritlerde `spend.jsonl`/Telegram bildirimleri olay başına tek tek yazılıyor/gönderiliyor; gerektiğinde toplu özetleme için doğrudan kullanılabilir (timer `.unref()` + çıkışta `flush()` ile).
- **Efor:** `S` (düşük öncelik).

---

## Dosya Bazında Karar Tablosu (100 / 100 Dosya)

| Dosya / Grup | Sayı | Karar | Gerekçe |
|---|---:|---|---|
| `src/Bottleneck.coffee` | 1 | `kullan` | Öncelik (`0..9`), 4 geri basınç stratejisi, zarif `stop()`, `.unref()` yaşam döngüsü. |
| `src/LocalDatastore.coffee` | 1 | `kullan` | `computeCapacity`, `conditionsCheck`, `minTime`, `penalty`, rezervuar yenileme/artış. |
| `src/Group.coffee` | 1 | `kullan` | Anahtar bazlı dinamik sınırlayıcı + tembel TTL temizliği (sağlayıcı/model 429 paylaşımı). |
| `src/redis/process_tick.lua` | 1 | `kullan` | Faz koruyan tembel yakalamalı rezervuar matematiği + süresi dolmuş lease süpürmesi (`filelock.js`'ye birebir). |
| `src/Job.coffee` | 1 | `desen` | `_assertStatus`, `clearGlobalState()` tek-atım koruması, slot tutan yeniden deneme. |
| `src/States.coffee` | 1 | `desen` | O(1) durum indeksi ve sayaçlar (şerit kara tahtası için). |
| `src/Batcher.coffee` | 1 | `desen` | 39 satırlık `maxSize`/`maxTime` toplulayıcı. |
| `src/Queues.coffee` | 1 | `desen` | Çoklu öncelik FIFO kovaları + `shiftLastFrom` düşürme mantığı. |
| `src/Sync.coffee` | 1 | `desen` | 28 satırlık süreç içi asenkron mutex kuyruğu. |
| `src/redis/register.lua`, `submit.lua`, `free.lua`, `conditions_check.lua` | 4 | `desen` | Atomik kontrol-ve-düşüm, aşırı ağırlık reddi, tek temizleme yolu (`free → process_tick`). |
| `test/general.js`, `priority.js`, `retries.js`, `states.js`, `stop.js`, `group.js`, `batcher.js`, `spawn/increaseKeepAlive.js`, `spawn/refreshKeepAlive.js` | 9 | `test` | `highWater=0/1`, overweight, 4 strateji, slot tutan retry, `stop` drain/drop, TTL, `.unref()` test senaryoları. |
| `src/DLList.coffee`, `Events.coffee`, `BottleneckError.coffee`, `parser.coffee`, `index.coffee`, `es5.coffee` | 6 | `atla` | Node yerleşikleriyle gereksiz (`Events.coffee:31,35`'te literal string hatası da var). |
| `src/RedisDatastore.coffee`, `RedisConnection.coffee`, `IORedisConnection.coffee`, `Scripts.coffee` + kalan 18 `src/redis/*.lua` | 22 | `atla` | Redis/küme altyapısı; yerel sıfır bağımlılıklı CLI kapsamı dışında. |
| `test/DLList.js`, `promises.js`, `context.js`, `bottleneck.js`, `cluster.js`, `ioredis.js`, `node_redis.js` | 7 | `atla` | Mocha koşum ve Redis/ES5 testleri. |
| `lib/*` (20 derlenmiş dosya) | 20 | `atla` | `src/*.coffee` ve `src/redis/*.lua`'dan otomatik derlenmiş çıktılar. |
| `scripts/*` (4 dosya) | 4 | `atla` | CoffeeScript/Rollup/Lua derleme ve sürüm betikleri. |
| Kök dosyalar (`LICENSE`, `package.json`, `README.md` + 17 yapılandırma/paketleme dosyası) | 20 | `atla` | Lisans/sürüm doğrulandı; Babel/Rollup/Bower/TS paketleme kalıpları. |

---

## En İyi 3 Alım
1. **`core/delegate/slots.js:checkReservoir` yarış hatasını `withFileLock` + `process_tick.lua` tembel yakalamalı rezervuar matematiğiyle kapatmak** (`R02-001`).
2. **Paralel şeritler arası paylaşımlı `${provider}/${model}` 429 soğuma/rezervuar anahtarları (`Group` deseni)** (`R02-004`).
3. **`slots.js`'ye `minTime` aralığı + `highWater`/`OVERFLOW_PRIORITY` geri basıncı ve `lanes.js`'ye `--drain` zarif durdurma** (`R02-002`, `R02-003`).

## Alınmayacaklar
- `bottleneck` npm paketinin kendisi (sıfır bağımlılık ilkesine aykırı, eski CoffeeScript/ES5).
- Redis / ioredis / node_redis / küme pub-sub / istemci kara listesi kodları.
- `Events.coffee` (hatalı `"name" != "error"` kontrolü) ve `DLList.coffee`.
- Durumsuz CLI komutlarında `setInterval` kalp atışı (her zaman `withFileLock` içinde tembel `processTick(now)`).

## Projenin Hangi Eksiğini Kapatır
- `core/delegate/slots.js` eşzamanlılık yarış koşulu, sürü etkisi (thundering herd) ve sınırsız bilet birikimi.
- `core/autonomy/gates.js` / `guard.js` paralel şeritlerde aynı anda kota tavanını aşma riski (reserve/settle).
- `core/delegate/agent.js` / `choose.js` şeritler arası 429 soğuma bilgisinin paylaşılmaması.
- `core/delegate/lanes.js` sert PID öldürme yerine zarif durdurma ve kara tahta durum geçiş doğrulaması.
