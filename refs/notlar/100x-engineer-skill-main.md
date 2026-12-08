# R10 — `100x-engineer-skill-main` İnceleme Notu

- **Depo:** `Dead Internet Studios / 100x-engineer-skill` `v0.1.6` (`refs/100x-engineer-skill-main`)
- **Lisans:** **MIT** (`LICENSE:1-21`, Copyright © 2026 Dead Internet Studios; `NOTICE.md` / `UPSTREAM.md` `pstack` MIT + `vendor/unslop-text` MIT doğrulandı).
- **Kapsam:** **799 / 799 dosya** (`lib/` çekirdek modülleri, `skills/` 13 beceri + `property-checker.mjs` + `references/`, `standalone/prove-it/`, `verify/ledger.tsv`, `evals/`, `fuzz/`, `scripts/skill-lint.mjs` ve tüm eklenti manifestleri okundu; komut yapıştırıcıları, ikincil referanslar, 136 görsel, 19 çeviri ve `test/` dizin bazında değerlendirildi).
- **Özet Mimari:** Sıfır bağımlılıklı Node.js ile "biçimsel olarak doğrulanmış, üretime hazır kod" üretim hattı: gerçek fonksiyonlar üzerinde açık-durum model denetçisi, git-takipli doğrulama defteri (`ledger.tsv`), sıfır-bağımlılıklı JS/TS mutasyon testçisi, 17-bölümlü mekanik spec doğrulayıcı, HMAC mühürlü bitiş kapısı, 80-bit kriptografik prompt-enjeksiyon çiti ve 3-lensli düşmanca inceleme döngüsü.

---

## Bulgular

### R10-001 — Gerçek Fonksiyonlar Üzerinde Açık-Durum Model Denetçisi, Doğrulama Defteri (`ledger.tsv`) ve Sıfır-Bağımlılıklı Mutasyon Testçisi
- **Kaynak:** `skills/100x/assets/property-checker.mjs` (`ENGINE_VERSION=2`); `lib/{verify.mjs,mutate.mjs,mutate-all.mjs,engine-drift.mjs}`
- **Ne yapıyor:**
  - **Model denetçisi:** Projenin gerçek saf fonksiyonları üzerinde BFS (`MAX_STATES=200000`, `MAX_OFF_MODEL=2000`, `MAX_PINS=2000`): `inv:*`, `guard:*` (`refuses: throw|unchanged|either`), `post:*`, `pure` (girdi mutasyon tespiti), `deadlock`, `coverage`, **`values:*`** (0, negatif, kesir, min-altı, max-üstü zorunlu sınır testleri), **`pinned:*`** (`POOL=8` diğer model değeri + `±1` ile postcondition eksiksizlik kontrolü), **Tarjan SCC `live:*`** (sınırlı aramada asla karar vermez).
  - **Git-takipli doğrulama defteri (`verify/ledger.tsv`):** 12 sütunlu TSV; `covers_hash` (16-hex SHA-256) kod değişince satırı otomatik `stale` yapar; **kırmızı-kanıt (red-proof) şartı:** ekili bir kusurda başarısız olduğu kanıtlanmamış özellik `unproven` kalır ve bitişi bloklar! `exhaustive` iddiası çıktıda `^BOUNDED` varsa reddedilir.
  - **Sıfır bağımlılıklı mutasyon testçisi (`lib/mutate.mjs`):** 9 tek-düzenleme kusur operatörü (`compare, logic, arithmetic, boolean, number, condition, operand, throw, word`), `mulberry32` örnekleme (`max=300`), **`scoreWithoutTimeouts`** (zaman aşımları `--min` tabanını şişiremez!).
- **Neden gerekli:** "Kapalı kutu otonom fabrika"nın prototip değil üretim kalitesinde kod vermesi için ajanın "testler geçti" iddiası yerine makinece zorlanan kırmızı-kanıtlı doğrulama ve mutasyon tabanı şart.
- **Nasıl uyarlanır:** `core/check/mutate.js` + `core/check/ledger.js` (isteğe bağlı `cv check --mutate` / `cv check --ledger`) ve `skills/library/formal-verify` (model denetçi şablonu).
- **Efor:** `M/L` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R10-002 — 17-Bölümlü Mekanik Spec Doğrulayıcı, HMAC-Mühürlü Sert Bitiş Kapısı (`finish.mjs`), 0-Bağımlılık Boş-PNG ve 12-Kontrollü DOM Denetçisi
- **Kaynak:** `lib/{prompt.mjs,finish.mjs,must-not-break.mjs,seal.mjs,image.mjs,page-checks.mjs}`
- **Ne yapıyor:**
  - **17-bölümlü spec doğrulayıcı (`prompt.mjs`):** Koddan önce 14 zorunlu + 3 ek bölümü (≥3 "X, not Y" kuralı, `?` içeren Riskiest unknown, ≥3 kapatma kanıtlı Ask, Proof Asks) mekanik denetler; çıplak `none`, `n/a`, `<3 kelime` gerekçeyi reddeder.
  - **Sert bitiş kapısı (`finish.mjs`):** `CHECKABLE` regex'i (commit hash / dosya yolu / backtick komut / rakam) olmadan kapalı Ask kabul etmez; okunabilirlik tavanları (`TITLE_MAX=70`, `SUMMARY_MAX=400`, `STEPS_MAX=4`); `must-not-break` çıktısı zorunlu; `polishPasses` disk kanıtı zorunlu.
  - **HMAC Mühürleme (`seal.mjs`):** Araç çıktısı `matrix.json`'ı `~/.100x/audit.key` (`0o600`, atomik `linkSync`) + `timingSafeEqual` ile `matrix.json.seal` olarak mühürler — ajan sahte doğrulama JSON'ı üretemez!
  - **0-bağımlılık boş-PNG algılayıcı (`image.mjs`):** Saf Node `zlib.inflateSync` + Paeth; `60.000` piksel örnekleme; `dominantShare >= 0.99` veya `< 200×200` ise reddeder (`core/check/image.js` ile karşılaştırıp güçlendir!).
  - **12-kontrollü tarayıcı içi DOM denetçisi (`page-checks.mjs`):** `blank`, `zoomedOut`, `overflowX`, `offscreen`, `unreachable`, `truncated`, `spill` (Range API metin taşması!), `tapTargets` (`44px`), `tinyText`, `overlap` (>%30, modal farkındalıklı), `brokenImage`, `canvas` (DPR `<0.85`, oran bozulması `>0.03`), `viewportMeta`, `safeArea`.
- **Neden gerekli:** `core/intent/intent.js` ve `core/delegate/verify.js` ajanların sahte `PASS` / eksik kanıt üretmesini HMAC mührü ve `CHECKABLE` kanıt zorunluluğuyla kesin olarak kilitleyebilir.
- **Nasıl uyarlanır:** `core/delegate/verify.js` (`CHECKABLE` kanıt + HMAC mühür), `core/intent/intent.js` (anti-cheat spec kapısı), `core/check/` (12-kontrollü DOM betiği + Paeth boş-PNG güçlendirme).
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R10-003 — 80-Bit Kriptografik Prompt-Enjeksiyon Çiti (`trust.mjs`), 3-Lensli `grind` Döngüsü, Döngü Hakemi ve Kanıtlı Triyaj
- **Kaynak:** `lib/{trust.mjs:19-22,review.mjs:93-152,406-436,rounds.mjs,solo-check.mjs,decisions.mjs:6-9}`
- **Ne yapıyor:**
  - **80-bit SHA-256 çit (`trust.mjs`):** `----- begin <etiket> <20-hex-sha256(metin)> -----` / `----- end ... -----` — güvenilmez proje metni kendi kapanış çitini asla taklit edemez!
  - **3-lensli çok-turlu çizelge (`rounds.mjs`):** `code → product → ship`; `blocker+major === 0 && ready !== false` olunca o lensin kalan turlarını atlar (`GRIND_STALL=3`, `GRIND_LIMIT=15`). `findings.md` kapanışta hash'lenir (`editedAfterClose` kurcalama tespiti); `parseReady` yalnız son `## Verdict` bölümünü okur.
  - **Kanıtlı triyaj (`review.mjs`):** Her `F<n>` için `accept|reject|defer`; `blocker` ertelenemez; `reject` en az `25` karakter + `CHECKABLE` kanıt gerektirir.
  - **Döngü hakemi:** Her cila/doldurma turunda `ask.md → judge.md` (`Judged by: looking|running|numbers|words`, `Drifting: yes|no`, `Better: yes|no`).
  - **Tek-model öz-meydan okuma (`solo-check.mjs`):** Çalıştırmadan önce yazılı şüphe listesi zorlar, koltukları döndürür (`broken suspicions > findings` ise reddeder). CSV-güvenli TSV (`^[=+\-@]` önek kaçışı).
- **Neden gerekli:** `core/lib/promptguard.js` (R08-002'den) XML kaçışına ek olarak 80-bit SHA-256 çit ile kırılamaz izolasyon kazanır; `core/orchestrate/` ve `verify.js` `code→product→ship` 3-lensli otonom cila/yakınsama döngüsü kazanır.
- **Nasıl uyarlanır:** `core/lib/promptguard.js` (80-bit `fence()`), `core/orchestrate/review-rule.js` (`code→product→ship` + `editedAfterClose` + `reject >= 25 char + CHECKABLE`).
- **Efor:** `S/M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R10-004 — Beceri Güvenlik Denetçisi (`skill-lint.mjs`), Küresel-Yalnız Config Sınırı, Kör A/B Kıyas (`signTest`+Wilson) ve Parser Fuzzing
- **Kaynak:** `scripts/skill-lint.mjs`; `lib/{skill-spec.mjs,config.mjs:53-55,175-216,install.mjs,claude-plugin.mjs,watchdog.mjs,eval/stats.mjs}`; `evals/{PROTOCOL.md,briefs.json,triggers.json}`; `fuzz/*`
- **Ne yapıyor:**
  - **6 güvenlik kuralı (`skill-lint.mjs`):** `setting-sources`, `permission-bypass` (`--dangerously-*`, `--yolo`, `--full-auto`), `pipe-to-shell`, **`hidden-character` (sıfır-genişlik/bidi/Unicode etiketleri!)**, `injection-phrase`, `secret` + prototip-kirliliği korumalı YAML ayrıştırıcı (`BODY_LINE_LIMIT=500`, `BODY_TOKEN_LIMIT=5000`, `../` kaçış yasağı).
  - **Küresel-yalnız config sınırı (`config.mjs`):** Kabuk komutları (`SHELL_COMMANDS`) ve tavan ayarları (`GLOBAL_ONLY`) proje-yerel config'den asla okunmaz/yazılmaz.
  - **Kör A/B kıyas + 34 satırlık istatistik (`eval/stats.mjs`):** Hem A/B hem B/A sırasıyla yargılama + 2 zorunlu kontrol (bulanık + özdeş) + kesin iki-yönlü binom `signTest` (`p<0.05`, min 6 belirleyici çift) + %95 Wilson güven aralığı; `triggers.json` 197 prompt (119 tune + 78 kör holdout + 8 çeldirici).
  - **Claude eklenti paketleyici (`claude-plugin.mjs`):** `maxFiles=512`, `maxTextBytes=256KB`, `.mjs/.sh → .mjs.md` sarmalama; `MAX_END_DAYS = 7` sınırlı watchdog.
  - **Parser fuzzing (`fuzz/`):** Tüm LLM-çıktı ayrıştırıcıları (`parseFindings`, `parseTriage`, `parseReady`, `parseSkillFrontmatter`) fuzz edilir.
- **Neden gerekli:** `core/evolve/privacy.js` gizli Unicode/bidi enjeksiyonlarını ve beceri güvenlik kurallarını taramıyor; `core/bench/` kör A/B istatistiksel anlamlılık (`signTest`+Wilson) ve tetikleme-çarpışma kıyası (`triggers.json`) içermiyor.
- **Nasıl uyarlanır:** `core/evolve/privacy.js` / `tests/` içine 6-kurallı `skill-lint` (özellikle gizli Unicode/bidi!); `core/bench/` içine 34 satırlık `stats.mjs` (`signTest`+`wilson`) ve kör A/B + trigger-collision kıyası.
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

---

## Dosya ve Dizin Bazında Karar Tablosu (799 / 799 Dosya)

| Yol / Dizin | Dosya | Karar | Gerekçe |
|---|---:|---|---|
| `lib/{verify,mutate,mutate-all,engine-drift,finish,must-not-break,seal,image,page-checks,eval/stats}.mjs` + `skills/100x/assets/property-checker.mjs` + `standalone/prove-it/SKILL.md` + `scripts/skill-lint.mjs` | 13 | `kullan` | Açık-durum model denetçisi, doğrulama defteri, 0-dep mutasyon, HMAC mühür, 12-kontrol DOM, boş-PNG, 34-satır `signTest`/Wilson, 5-soru kanıt kapısı, 6-kural beceri güvenlik tarayıcı. |
| `lib/{prompt,trust,review,rounds,decisions,solo-check,watchdog,install,claude-plugin,companions,config,skill-spec}.mjs` + `lib/config.defaults.json` + 13 `skills/*/SKILL.md` + `skills/100x/references/{properties,prompt,polish}.md` + 10 kök/eklenti manifesti (`LICENSE`, `NOTICE.md`, `UPSTREAM.md`, `companions.json`, `plugin.json`, `.*-plugin/*`) | 39 | `desen` | 17-bölümlü spec, 80-bit SHA-256 çit, 3-lensli `code→product→ship` grind, döngü hakemi, `100x-adhd` 1-soru niyet mülakatı, küresel-yalnız config sınırı. |
| `verify/` (157: `ledger.tsv` okundu) + `evals/` (5: `PROTOCOL`, `briefs`, `triggers` okundu) + `fuzz/` + `.clusterfuzzlite/` (25) + `test/` (117) | 304 | `test` | 112-özellikli canlı defter, kör A/B protokolü, 197-prompt trigger kıyası, 7 parser fuzz hedefi ve 117 birim/sözleşme testi. |
| `lib/` (kalan 93: `commands/*`, HTML rapor, Cursor SDK) + `skills/100x/` (kalan 31 ikincil referans/şablon) + `scripts/` (kalan 23 CI/rozet) | 147 | `okunmadı` | Komut yapıştırıcı, HTML galeri, Cursor-SDK sarmalayıcıları ve ikincil belgeler. |
| `bin/100x.mjs` (1), `plugins/100x/` (53 üretilmiş kopya), `vendor/unslop-text/` (57), `docs/` + `i18n/` (168: 136 görsel + 19 çeviri), kök/CI (17) | 296 | `atla` | Üretilmiş eklenti aynası, vendored kütüphane, pazarlama görselleri ve çeviriler. |

---

## En İyi 3 Alım
1. **Çalıştırılabilir biçimsel doğrulama + kırmızı-kanıtlı `verify/ledger.tsv` + sıfır-bağımlılıklı JS/TS mutasyon testçisi (`property-checker.mjs`, `verify.mjs`, `mutate.mjs`)** (`R10-001`).
2. **Sert deterministik bitiş kapısı + HMAC mühürleme (`seal.mjs`) + 12-kontrollü DOM denetçisi (`page-checks.mjs`) + 17-bölümlü anti-cheat spec doğrulayıcı (`prompt.mjs`)** (`R10-002`).
3. **80-bit SHA-256 kriptografik prompt çiti (`trust.mjs`) + 3-lensli `code→product→ship` yakınsama döngüsü + `skill-lint.mjs` (gizli Unicode/bidi) + `signTest`/Wilson kör A/B istatistiği** (`R10-003`, `R10-004`).

## Alınmayacaklar
- `100x-mockup` ("spagetti sorun değil, incelenmemiş prototip") felsefesi; Cursor-SDK'ya özgü `300k`/MAX geçici çözümleri; sabah prototip galeri sunucusu; 57 dosyalık `vendor/unslop-text/` paketi ve 136 pazarlama görseli.

## Projenin Hangi Eksiğini Kapatır
- `core/intent/intent.js`: 1-soru-1-tahmin mülakat (`100x-adhd`) + 17-bölümlü anti-cheat spec doğrulama.
- `core/delegate/verify.js` & `core/check/`: kırmızı-kanıtlı doğrulama defteri, sıfır-dep mutasyon testi, HMAC mühürlü kanıtlar, 12-kontrollü DOM taraması ve 80-bit kriptografik çit.
- `core/evolve/privacy.js` & `core/bench/`: gizli Unicode/bidi beceri güvenlik taraması ve istatistiksel anlamlılık (`signTest`/Wilson) + trigger-collision kıyası.
