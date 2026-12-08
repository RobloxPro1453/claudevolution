# R50 İnceleme Notu: `node-rate-limiter-flexible`

- **Kaynak:** `refs/yenirefs/node-rate-limiter-flexible` (111 dosya)
- **Lisans:** `ISC` (`LICENSE.md:1-7`, Copyright 2019 Roman Voloboev) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/fleet/` için motor-bağımsız, sıfır çalışma-zamanı-bağımlılıklı hız sınırlama çekirdeği: bellek deposu, atomik Redis Lua sayacı, sınırlı FIFO kuyruk, sigorta/zaman aşımı/izin listesi sarmalayıcıları ve anlık görüntü (dump/restore) desteği.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `lib/RateLimiterAbstract.js` | 141 | `points`/`duration`/`blockDuration`/`execEvenly` doğrulaması, `msDuration`, anahtar öneki | **kullan (ISC)** |
| `lib/RateLimiterMemory.js` | 199 | Süreç-içi sayaç, ilk aşımda blok, `execEvenly` gecikmesi, `dump()`/`restore()` | **kullan (ISC)** |
| `lib/RateLimiterStoreAbstract.js` | 438 | Depo tabanlı limitör iskeleti, `blockOnConsumed`, `inMemoryBlockOnConsumed/Duration`, saniye yuvarlama | **kullan (ISC)** |
| `lib/component/MemoryStorage/MemoryStorage.js` | 142 | `Map` + `setTimeout(...).unref()`, `incrby`, `_restoreRecord` | **kullan (ISC)** |
| `lib/component/BlockedKeys/BlockedKeys.js` | 67 | `key -> expire` bellekte blok haritası, 999 kayıtta süpürme | **kullan (ISC)** |
| `lib/RateLimiterQueue.js` | 166 | `MAX_QUEUE_SIZE`, FIFO token kuyruğu, `expiresUnixAt` süpürmesi, red sonrası yeniden kuyruklama | **kullan (ISC)** |
| `lib/BurstyRateLimiter.js` | 78 | Ana limitör reddedince patlama limitörüne düşme, `min(msBeforeNext)` birleştirme | **kullan (ISC)** |
| `lib/RateLimiterUnion.js` | 51 | Birden çok limitörü paralel tüketme; herhangi biri reddederse `keyPrefix` haritalı red | **kullan (ISC)** |
| `lib/RateLimiterInsuredAbstract.js` | 113 | Depo hatasında `insuranceLimiter` ile aynı işlemi yedekleme | **kullan (ISC)** |
| `lib/RLWrapperTimeouts.js` | 86 | Her limitör çağrısını `timeoutMs` ile sınırlama | **kullan (ISC)** |
| `lib/RLWrapperBlackAndWhite.js` | 175 | Kara liste → red, beyaz liste → sınırsız izin, `runActionAnyway` | **kullan (ISC)** |
| `lib/RateLimiterRedis.js` | 214 | `set NX EX 0` + `incrby` + `pttl` Lua betiği, istemci hazırlık denetimi | **kullan (ISC)** |
| `lib/RateLimiterRes.js` + `lib/constants.js` | 64 + 21 | `remainingPoints/msBeforeNext/consumedPoints/isFirstInDuration`; 12 depo türü | **kullan (ISC)** |
| `lib/RateLimiter{Mongo,MySQL,Postgres,Dynamo,Memcache,SQLite,Prisma,Drizzle,Etcd,Valkey,Upstash,Cluster}.js` | — | Diğer depo arka uçları | **desen** (yalnız Redis + bellek uyarlandı) |
| `skills/rate-limiter-flexible/SKILL.md` | 81 | Paketin kendi kullanım becerisi; tetikleyici ve başlık örneği | **desen** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **İlk-aşımda blok + eşit aralıklı yürütme (`lib/RateLimiterMemory.js:18-46`):**
   - `consume(key, points=1)`: `consumedPoints > points` ise yalnız ilk aşımda (`consumedPoints <= points + pointsToConsume`) `blockDuration` kadar bloklar; `execEvenly` açıkken `delay = ceil(msBeforeNext / (remainingPoints + 2))`, taban `execEvenlyMinDelayMs`, gecikme `msBeforeNext`'ten düşülür.
   - Ofis'te 5s/7g penceresini tek noktadan "şimdi gönder / bekle" kararına çevirmek için; istemci tarafında ani 429 patlamasını yumuşatır.

2. **Depo limitörü + bellek-içi ikinci blok (`lib/RateLimiterStoreAbstract.js:50-182,231-247`):**
   - `blockOnConsumed` eşiği `_crossedBlockThreshold()` ile yalnız eşiği geçen çağrıda bloklanır; `inMemoryBlockOnConsumed` aşılırsa depoya gitmeden `BlockedKeys` üzerinden red.
   - `_getSecDuration()`: `0 < ms < 1000` → `1` saniye (0 "sonsuz" demek olduğu için sıfıra yuvarlama tehlikesi kapatılmış).
   - Dağıtık sayaç ile yerel hızlı red katmanını birleştirir; Redis gecikmesi artmadan kota freni uygulanır.

3. **Sınırlı FIFO token kuyruğu (`lib/RateLimiterQueue.js:72-165`):**
   - `MAX_QUEUE_SIZE = 4294967295`, `tokens > points` anında red; kuyruk dolunca `RateLimiterQueueError`.
   - Reddin `RateLimiterRes` olması hâlinde istek `unshift` ile başa döner ve `msBeforeNext` kadar `setTimeout(_processFIFO)` kurulur.
   - `expiresUnixAt` taşıyan istekler için tek bayraklı (`_hasExpiringRequests`) süpürme; süresi geçen istek `reject` edilir, bayrak asla temizlenmez (uçuştaki isteğin süpürmeden kaçmasını önler).
   - Ofis'in paralel motor kuyruğunda "sonsuz bekleme" yerine son teslim tarihli (deadline) kuyruk için doğrudan desen.

4. **Bileşik limitörler (`lib/BurstyRateLimiter.js:19-58`, `lib/RateLimiterUnion.js:17-50`):**
   - Bursty: ana limitör reddi `RateLimiterRes` ise patlama limitörü tüketilir; `remainingPoints` ana limitörden, `msBeforeNext = min(...)`, `consumedPoints` ana limitörden.
   - Union: tüm limitörler paralel tüketilir; herhangi biri reddederse yalnız reddedenlerin `keyPrefix` anahtarlı sonucu döner.
   - "Dakikalık patlama + saatlik kota" gibi iki pencerenin aynı anda uygulanması için.

5. **Sigorta, zaman aşımı ve izin listeleri (`lib/RateLimiterInsuredAbstract.js:26-55`, `lib/RLWrapperTimeouts.js:40-56`, `lib/RLWrapperBlackAndWhite.js:99-147`):**
   - `_handleError`: hata `RateLimiterRes` değilse ve `insuranceLimiter` varsa aynı işlem yedekte çalıştırılır.
   - `RLWrapperTimeouts`: `setTimeout(timeoutMs)` ile `Operation timed out`; başarılı/hatalı yolda `clearTimeout`.
   - Kara liste `msBeforeNext = Number.MAX_SAFE_INTEGER`, beyaz liste `remainingPoints = Number.MAX_SAFE_INTEGER`; `runActionAnyway` ile karar verilse de gerçek limitör çağrılır (yan etkiyi korur).

6. **Atomik Redis sayacı (`lib/RateLimiterRedis.js:4-12,51-83,106-176`):**
   - Lua: `set KEYS[1] 0 EX ARGV[2] NX` → `incrby` → `pttl`; `ttl == -1` ise `expire` ve `ttl = 1000 * duration`.
   - `_isRedisReady`: ioredis `status === 'ready'`, node-redis v3 `isReady()`, v4+ `isReady === true`, cluster slot istemcisi; `rejectIfRedisNotReady` kapalıysa doğrudan geçer.
   - Nokta-atomik sayaç+TTL; yarışta iki ayrı komutun sayaç/TTL'i ayrıştırmasını önler.

7. **Anlık görüntü dump/restore (`lib/RateLimiterMemory.js:107-195`, `MemoryStorage.js:108-141`):**
   - `dump()`: `{version: 1, dumpedAt, storage:[{key,value,expiresAt}]}`.
   - `restore()`: şema `version !== 1` ise `undefined`; her kayıt `invalid` / `expired` / `restored` olarak sınıflanır; `detailResponse` anahtar listelerini de verir.
   - Süreç yeniden başlarken bellek sayaçlarını kaybetmemek için; ofis `graceful restart` senaryosunda kullanılabilir.

## 3. Hasat Kimlikleri
- `R50-001`..`R50-010` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-085` (`kota-dostu-kuyruk` ← `lib/RateLimiterQueue.js:72-165`)
