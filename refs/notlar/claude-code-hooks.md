# R24 İnceleme Notu: `claude-code-hooks`

- **Kaynak:** `refs/yenirefs/claude-code-hooks` (317 dosya; Node.js CJS kancalar, Claude Code + Codex çift host)
- **Lisans:** `MIT` (`LICENSE:1-3`, Copyright (c) 2026 Karan Bansal) — **Kod + Desen (atıfla)**
- **Akıllı Ofis Rolü:** Tek kancanın Claude Code ve Codex'te aynı politikayı uygulaması (`host.js`), fail-closed guard hatası, alt-ajan spawn bütçesi, "fake green" test koruması ve soğuk prompt-cache maliyet uyarısı. `core/hooks/` ve `yetenekler/` doğrulama kapısı için doğrudan referans.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `plugins/block-dangerous-commands/lib/host.js` | 300 | Host adaptörü; Codex `apply_patch` metnini Codex'in kendi parser'ıyla satır-satır ayrıştırıp `Write/Edit/Bash` çağrılarına çevirir; okunamayan yamayı reddeder | **kullan (MIT)** |
| `plugins/block-dangerous-commands/lib/dispatch.js` | 108 | 7 korumayı tek `GUARDS` tablosunda birleştiren guard-pack; her giriş kendi araç filtresi/kaçış kapısı/emoji sözlüğü | **kullan (MIT)** |
| `plugins/subagent-spawn-cap/subagent-spawn-cap.js` | 255 | Oturum başına append-only JSONL defteriyle spawn bütçesi: sor 20, adım 10, sert tavan 60; 7 gün prune | **kullan (MIT)** |
| `plugins/protect-tests/protect-tests.js` | 772 | Testleri silme/yeniden adlandırma/skip etme yoluyla "sahte yeşil" engeli; `critical/high/strict` kademeleri | **kullan (MIT)** |
| `plugins/cache-tax/cache-tax.js` | 452 | 5dk/1sa prompt-cache TTL'i ve soğuk dönüş maliyetini (`BIG_TOKENS=50000`) uyarı/opsiyonel blok | **kullan (MIT)** |
| `plugins/session-logger/session-logger.js` | 334 | SessionStart/PostToolUse/SessionEnd markdown günlüğü; async + süreçler-arası kilit + gizli maskeleme | **kullan (MIT)** |

*(Bu turda yalnız yukarıdaki dosyalar açıldı; kalan 16 eklenti ve testler kapsam dışı.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Codex `apply_patch` parser eşliği (`host.js:1-167,262-300`):**
   - `parsePatch(text)` `*** Begin Patch` / `*** Add File:` / `*** Update File:` / `*** Delete File:` / `*** Move to:` / `@@` / `*** End of File` / `*** End Patch` gramerini Codex'in Rust parser'ıyla aynı satır-uzayında okur; Rust `str::trim`/`str::lines` farkları `WS`, `rustLines()` ile taklit edilir (`host.js:35-49`).
   - `false` dönen her patch `{ unreadable: true }` olur; `UNREADABLE_REASON` ile bloklanır (`host.js:288-290`). `callsForOps()` ekle→`Write`, değiştir→`Edit`, sil→`Write('')`+`rm`, taşı→`mv`+`Write` üretir.
   - Düz `apply_patch` çağrısı yalnız literal/quoted heredoc ise okunur; `RUNS_APPLY_PATCH`, `literalMention()` ve `patchBlocks()` shell yorumlamasını taklit etmeden kabul eder (`host.js:169-260`).
2. **Çift host çıkış sözleşmesi (`host.js:294-300`):**
   - Codex: blok = exit 2 + stderr'de boş olmayan gerekçe; izin = exit 0 + boş stdout. `codexAnswer(reason)` boş gerekçeyi izin sayar.
   - Claude Code: `hookSpecificOutput.permissionDecision` JSON'u (aşağıdaki guard hatası deseni).
3. **Fail-closed guard hatası (`dispatch.js:5-8`; `subagent-spawn-cap.js:199-210`):**
   - Guard istisna atarsa çağrı **reddedilir**; `HOOK_FAIL_OPEN=true` ancak o zaman geçirir. Gerekçe `[guard-error] <ad> could not check this call (...) so it is blocked`.
4. **Spawn bütçesi defteri (`subagent-spawn-cap.js:45-197`):**
   - `SPAWN_CAP_ASK=20`, `SPAWN_CAP_ASK_STEP=10`, `SPAWN_CAP_DENY=60`; `deny < ask` ise `deny = ask`'a clamp edilir.
   - Oturum başına `~/.claude/subagent-spawn-cap/<session_id>.jsonl`; `count = satır sayısı + 1`, reddedilen çağrı kaydedilmez. `shouldAsk(count,t) = count >= ask && (count-ask) % step == 0`.
   - `Agent` ve eski `Task` araçları sayılır; iç içe spawn'lar da aynı `session_id` altında sayılır. `PRUNE_AFTER_MS=7 gün`, `PRUNE_EVERY_MS=1 gün`.
   - Ask gerekçesi defter yolunu söyler, deny gerekçesi söylemez (model defteri silip bütçeyi aşmasın).
5. **"Fake green" test koruması (`protect-tests.js:1-140`):**
   - `TEST_PATH` çok dilli test yolu deseni; `SAFETY_LEVEL` `critical/high/strict`, geçersizde `high`.
   - `DELETE_VERB` (`rm/unlink/shred/trash/git rm`), `RENAME_VERB` (`mv`), `DISABLED_DEST` (`.bak/.old/.skip/...`) ve `TEST_DEFINITION` (Rust `#[test]`, Java/Kotlin `@Test`, C# `[Fact]`, Python `def test_`) ile silme/yeniden adlandırma/skip tespiti.
   - `dropsTestSuite()` komutu `; & && ||` parçalarına ayırır; `find -delete`, `xargs rm`, `mv` hedefi `/tmp`/`/dev/null` gibi durumları yakalar.
6. **Soğuk cache maliyeti (`cache-tax.js:1-120`):**
   - `TTL_SEC = {'5m':300,'1h':3600}`, `BIG_TOKENS = CACHE_TAX_BIG || 50000`, `TAIL_BYTES = 4MB`, `TAIL_BYTES`'lık transcript kuyruğu.
   - Cache süresi geçmiş ve bağlam büyükse dolar tutarıyla uyarır; `CACHE_TAX_BLOCK=1` ise bir kez reddeder. Fiyatlar `prices.json`'dan, `CACHE_TAX_PRICES` ile override.
7. **Oturum günlüğü dayanıklılığı (`session-logger.js:1-80`):**
   - `PostToolUse` `"async": true` ile bloklamaz; paralel araç çağrıları aynı nota yazarken `withLock` süreçler-arası kilit kullanır.
   - Bash komutu 200 karaktere kırpılır (`CC_SESSION_BASH_TRUNCATE`) ve `redactSecrets()` ile `--password/--token`, Bearer, `ghp_`, `sk-`, `AKIA` gibi desenler maskelenir; dosya **içeriği** değil yalnız yolu loglanır.

## 3. Hasat Kimlikleri
- `R24-001`..`R24-008` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-038` (`host-hook-parity`), `BA-039` (`spawn-budget-ledger`)
