# a-metrics raporu (`evrim/km1-km2`)

## Değişen dosyalar

- `core/metrics/blocks.js`
  - `buildBlock` artık `firstEntryTime` (bloğun ilk kaydının `tsMs`) taşıyor; `startTime` UTC saat başı olarak kaldı (blok kimliği/pencereyi bozmamak için). `buildGapBlock` `firstEntryTime: null`.
  - `computeBurnRate` paydası `firstEntryTime` → son kayıt (`actualEndTime`) ya da blok aktifse şimdiki zaman. :50'de başlayan 10 dk'lık aktivite artık saat başına bölünmüyor (~12x düşük ölçüm kapandı). `firstEntryTime` yoksa `startTime`'a düşer (eski kayıtlarla uyumlu).
- `core/metrics/usage.js`
  - `codexEvents`: `total_token_usage` varsa yalnız önceki kayda göre **gerçek artış** sayılıyor; artış yoksa `last_token_usage` eklenmiyor (retry çift sayımı kapandı). `total` hiç yoksa `last` kullanılıyor. Toplam düşerse delta 0 kabul edilip sonraki artışlar sayılıyor.
  - Antigravity: yeni `antigravityRoots(env)` — `ANTIGRAVITY_DATA_DIR` (virgül/noktalı virgül) + 6. varsayılan kök `~/.config/antigravity`. Yeni `antigravityStep(blob)` — `steps` tablosu, usage alan 9; zaman alan 1/8 (yuvalama sürüme göre değişebildiği için `doğrulanamadı`, yoksa konuşma günü). `antigravityUsage` iki tabloyu okur, `response`/`message` kimlikleriyle çapraz tekilleştirir, sonuçta `steps` sayısı döner. `antigravityGeneration` sonucuna `key` eklendi.
  - OpenCode: yeni `opencodeDataDir`, `opencodeDbPath`, `opencodeEvents`, `opencodeUsage`. Yol `$XDG_DATA_HOME/opencode` ya da `~/.local/share/opencode` (Windows'ta da aynı; `packages/util/test/global-roots.test.ts` ile doğrulandı), DB `OPENCODE_DB` ya da `opencode.db` / ilk `opencode-*.db`. SQLite `session_message` (`type IN ('assistant','compaction')`, tamamlanmamış compaction atlanır) `data` JSON'u `tokens {input,output,reasoning,cache{read,write}}` + `time {created,completed}` ile okunur (`packages/schema/src/{token-usage,session-message}.ts`, `core/src/session/sql.ts`). DB hiç kayıt vermezse eski `storage/message/**/*.json` yedeği okunur (çift sayım olmasın diye yalnız o durumda).
- `core/delegate/slots.js`
  - `checkReservoir` tüm oku-hesapla-yaz bölümünü `core/lib/filelock.js` `withFileLock` ile kilitliyor (`opts.lockTimeoutMs` isteğe bağlı). Dönüş sözleşmesi aynı: `allowed`, `remaining`, `used`, `limit`, `windowMs`, `resetAt`, `retryAfterMs`.
- `core/autonomy/guard.js`
  - `SHELL_METACHAR` (noktalı virgül, `&&`, `||`, `|`, ters tırnak, `$`, `<>`, `(){}`, satır sonu) ve `isSafeShell(command)` eklendi: önce komut tek/ zincirsiz/ikamesiz olmalı, sonra ön sözcük `git|cv|.evrim/cv|echo|cat|ls|pwd` olabilir. `SAFE_SHELL` (ön sözcük regex'i) dışa açık kaldı; `verdict` artık `isSafeShell` kullanıyor.
- `tests/km1-metrics-guard.test.js` (yeni)
  - 10 test: burn-rate :50 senaryosu, Codex çift sayım, OpenCode JSONL + SQLite + JSON yedeği + yol türetme, Antigravity 6. kök + `steps` + tekilleştirme, reservoir kilit beklemesi + 8 süreçli limit yarışı, SAFE_SHELL atlatma/kabul.

## Test sonuçları

- Yeni test: **10/10 geçti** (0.8 sn).
- Elle doğrulanan mevcut beklentiler: `upgrade.test.js` burn-rate senaryosu (3000/30 = 100) ve `m6.test.js` Codex örneği (`100/10, 150/20, 40/5`) aynı sonucu veriyor.

## Arayüz sözleşmeleri (ana ajan için)

- `blocks.js`: bloklarda yeni alan `firstEntryTime`; `computeBurnRate(block, nowMs)` imzası aynı.
- `usage.js` yeni export'lar: `antigravityRoots(env)`, `antigravityStep(blob)`, `opencodeDataDir(env)`, `opencodeDbPath(env)`, `opencodeEvents(text)`, `opencodeUsage({ db, dataDir, openDb, env })`. `antigravityUsage` sonucu artık `steps` alanı da taşır (geriye uyumlu).
- `guard.js` yeni export: `SHELL_METACHAR`, `isSafeShell(command)`.
- `opencodeUsage` sonucu: `{ platform:"opencode", files, skipped, db, why, byDay }`; `byDay[gün] = { input, cached, output, reasoning, calls }` (Codex/Antigravity ile aynı biçim).

## Bilinen eksikler / doğrulanamadı

- **`core/cli/usage.js` benim dosyam değil:** `cv usage` çıktısına OpenCode satırını eklemek için ana ajanın `opencodeUsage()` çağrısını ve ekran satırını eklemesi gerekiyor. `sumDays(lastDays(...))` ile doğrudan kullanılabilir.
- OpenCode'da `session_v2` oturum toplamı yedeği, fork sınırı (`fork_boundary`) kırpması ve `providerID: claude-agent` ile Claude çapraz tekilleştirmesi uygulanmadı — `doğrulanamadı` (ccusage notu R01-005'te var, yerel şema alanları bu turda doğrulanmadı). DB yoksa JSON yedeği devreye giriyor.
- Antigravity `steps` zamanının protobuf yuvalaması (alan 1/8) sürüme göre değişiyor; düz varint ve `{4:{1:sn}}` biçimleri denendi, kalan durumlarda konuşma günü kullanılıyor — `doğrulanamadı`.
- Antigravity `retry_info` ayna kopyasının düşürülmesi uygulanmadı; yalnız `response`/`message` kimlikleriyle tekilleştirme var. Alan 6 sağlayıcı **enum** olduğu için (3=Vertex, 24=Gemini, 30=Evergreen) kimlik anahtarı olarak kullanılmadı (yanlış toplu tekilleştirmeyi önlemek için).
- Codex'te toplam **düşerse** (oturum sıfırlanması) kayıp ilk toplam sayılmıyor; 0 delta kabul edilip sonraki artışlardan devam ediliyor. Gerçek sıfırlanma anındaki taban miktar ölçülmüyor.
- Gerçek OpenCode/Antigravity veritabanlarıyla uçtan uca koşu yapılmadı (ağ yok; makinede bu dosyalar yok). Kanıt: şema alanlarının kaynak koddan doğrulanması + sahte DB/JSON fixture'ları.
