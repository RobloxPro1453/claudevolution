# R14 — `rust-anything-main` İnceleme Notu

- **Depo:** `Erkam Yaman / rust-anything` `v5.2.0` (`refs/rust-anything-main`)
- **Lisans:** **MIT** (`LICENSE-MIT:1-21`, Copyright © 2026 Erkam Yaman) — kod desenleri, şemalar, algoritmalar ve beceriler atıfla doğrudan uyarlanabilir.
- **Kapsam:** **3.754 / 3.754 dosya** (`DECISIONS.md`, `skills/` 14, `plugin/`, `directory/`, `evals/`, `scripts/{check-secrets.sh,skill-eval/}`, `.github/upstreams.json`, `tests/plugin.rs`, `docs/{pitfalls.md,research/*}` ve çekirdek 19 `src/*.rs` dosyası derinlemesine; FFI `codegen*/harness*/lang/ts`, `demo/` 2.064 ve `website/` 943 dizin bazında değerlendirildi).

---

## Bulgular (Tümü — Dilden Bağımsız Fabrika + Rust Kalitesi)

### R14-001 — Hile-Karşıtı Kapı Paketi (Anti-Test-Shrinking Baseline, `literals`, `spawns`, Görünür Gevşetme) ve Kapının Mutasyon Öz-Testi (`selftest`)
- **Kaynak:** `src/gate.rs:174-175,504-516,1279-1460,1813`; `src/recording.rs:1140-1228`; `src/selftest.rs:1-235`; `DECISIONS.md:50-57,167`
- **Ne yapıyor:**
  - **Anti-test-küçültme temel çizgisi (`.rust-anything/tests.json`):** Her geçen kapıda `{tests, asserts, ignored, should_panic, known_diffs, recorded_cases}` kaydeder; ajan yeşile geçmek için test silerse, assertion azaltırsa veya `skip`/`ignore` eklerse **reddeder**!
  - **`literals` (`LITERALS_FAIL=3`, `MIN_STRING=8`, `MIN_DIGITS=5`):** Kaydedilmiş çıktıları koda gömerek hile yapmayı yakalar.
  - **`spawns` (18 kalıp / 7 regex):** Özgün programı kabuktan gizlice çağırmayı engeller.
  - **Fail-closed + 1. satır görünür gevşetme (`Loosening`):** Eksik temel çizgi/meta = hata; herhangi bir gevşetme kararın **1. satırında** basılır (`comparison: exact` vs `comparison loosened: ...`).
  - **Kapının mutasyon öz-testi (`selftest.rs`, 17 ekili senaryo):** 16 kasıtlı bozuk/hileli uygulama + 1 temiz uygulama koşar; her hile **tam beklenen kontrol adıyla** yakalanmak zorundadır (`Status::Caught` vs `Unexpected`)!
- **Neden gerekli:** `core/check/check.js` ve `gates.js` turlar arası test/assertion sayısı küçülmesini takip etmiyor, gevşetmeyi 1. satırda basmıyor ve kapıların kendisini ekili hilelerle test etmiyor.
- **Nasıl uyarlanır:** `.evrim/test-baseline.json` + 1. satır `comparison:` + `cv check --selftest` ekili hile tablosu (`tests/`).
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R14-002 — İçerik-Hash Tekilleştirmeli `Trend` Takılma Kesicisi (`STALL_AFTER=3`) ve İnsan-Yalnız Onaylı Spec Kilidi (`approved.json` + `- [ ]`)
- **Kaynak:** `src/recording.rs:1247-1314`; `src/spec.rs:12-250`; `skills/rust-anything/{SKILL.md:226-229,new-app.md:1-91}`
- **Ne yapıyor:**
  - **`Trend` (`STALL_AFTER = 3`, son `10` koşu):** Uygulama kodunun hash'ini alır (kod değişmeden tekrar çalıştırmak sayacı artırmaz); 3 ardışık kod değişikliğinde geçen test sayısı artmazsa `trend.stalled = true` → ajan **düzenlemeyi derhal durdurup** yükseltir.
  - **İnsan-yalnız onaylı spec kilidi (`spec/approved.json`):** `SPEC.md` içinde tek bir açık `- [ ]` soru varken "bitti" yasaktır; `spec approve` tüm kabul senaryolarını SHA-256 ile mühürler (**MCP aracı YOKTUR**, ajan kendini onaylayamaz!); ajan senaryoyu değiştirirse `"changed since approval"` hatası alır.
- **Neden gerekli:** `core/intent/` ve `core/autonomy/guard.js`'de 3-değişiklik sıfır-ilerleme kesicisi, açık `- [ ]` soru kapısı ve insan-yalnız SHA-256 kabul-senaryosu kilidi yok.
- **Nasıl uyarlanır:** `.evrim/check-history.jsonl` (`trend.stalled`) + `.evrim/approved.json` (yalnız insan CLI `cv intent approve`) + `cv gate` açık `- [ ]` kontrolü.
- **Efor:** `S/M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R14-003 — Yükümlülük Defteri + Çit-Farkındalıklı ADR Doğrulayıcı, Sıfır-PII Eklemeli `audit.jsonl` ve Kilitli `RULES.md`
- **Kaynak:** `DECISIONS.md:111-157`; `src/obligations/standing/adr.rs:1-140`; `src/audit.rs:1-140`; `src/rules.rs:1-204`; `skills/rust-anything/whole-app.md:15-85,302-335`
- **Ne yapıyor:**
  - **Fail-closed yükümlülük defteri + çit-farkındalıklı ADR (`## ADR-NNN`):** Her muafiyet/feragat gerçek, kod-bloğu (` ``` ` / `~~~`) dışında ve tekil (`ADR-7 == ADR-007`) bir ADR başlığına atıf yapmak zorundadır; `waive`/`attest` MCP'ye kapalıdır; satır numarası hariç parmak iziyle alakasız düzenlemelerde bozulmaz.
  - **Sıfır-PII eklemeli `audit.jsonl`:** Her `gate`/`check`/`evolve` kararını göreli yol + commit SHA + gevşetme/bypass notlarıyla tek UTC JSONL satırında kaydeder (commit edilebilir).
  - **Kilitli `RULES.md`:** OS dosya kilidi + boşluk-normalizasyonlu tekilleştirme ile kullanıcı düzeltmelerini kaydedip her görev prompt'una `## Project rules` olarak otomatik enjekte eder.
  - **Sınır (Frontier) Tasarım-Ağacı Mülakatı (`whole-app.md`):** Yalnız önkoşulları çözülmüş kararları `❓ Q1` + `➡️ önerilen varsayılan` biçiminde sorar; planlanan (`MAP.md`) ile ölçülen (`PORT_MAP.md`) haritayı ayırır; insan-yalnız adımlar için sağlık-kontrollü etkileşimli `cutover.sh` üretir.
- **Neden gerekli:** `claudevolution`'da commit edilebilir sıfır-PII karar defteri (`audit.jsonl`), çit-farkındalıklı ADR doğrulayıcı ve plan-vs-ölçüm harita ayrımı yok.
- **Nasıl uyarlanır:** `.evrim/audit.jsonl`, `core/autonomy/gates.js` (ADR doğrulayıcı), `cv-init`/`durum`/`otonom` becerileri (frontier mülakat + `RULES.md` enjeksiyonu).
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R14-004 — 32 KB Teslimat Bütçesi + SHA-256 7g/256MiB LRU Önbellek + JSON Pointer Sayfalama (`delivery.rs`)
- **Kaynak:** `src/delivery.rs:1-250`; `DECISIONS.md:166`; `docs/research/rea-comparison.md:60-80`
- **Ne yapıyor:** `DEFAULT_BUDGET_BYTES = 32_768` (`BYTES_PER_TOKEN = 3`), kademeli satır dilimleme (`ROWS = [50, 20, 10, 5, 2, 0]`), tam JSON'ı SHA-256 anahtarıyla `.cache/` altında (7 gün / 256 MiB LRU) saklar ve Claude Code'un 25k-token (~75 KB) araç çıktısı atmasını önlemek için `result_id`, `omitted`, `next` (JSON pointer / filtre / offset) ile sürüm-etiketli özet (`*-summary@1`) döner.
- **Neden gerekli:** `cv status`/`check`/`bench`/`probe` büyük çıktılarda sınırsız metin basıp bağlamı şişiriyor veya host tarafından kesiliyor.
- **Nasıl uyarlanır:** `core/lib/delivery.js` (~120 satır) + `cv result <id> --pointer ... --match ... --offset ...`.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R14-005 — 2-Koşulu Gürültü Sınıflandırıcı, `⟨⟩` Yapısal Fark Gruplama + `--redact`, 3-Yönlü Sürüklenme (`drift.rs`) ve Sınırlı Yedek Günlüğü
- **Kaynak:** `src/{mismatch.rs:1-250,tolerance.rs:1-205,drift.rs:1-277,front_door_journal.rs.in:1-209,explore.rs:15-35}`; `skills/rust-anything/whole-app.md:110-122`
- **Ne yapıyor:**
  - 2 koşulu belirsizlik sınıflandırıcı (`values` `[..]` / `order` / `lines` `...`); `⟨⟩` fark işaretli ilk ayrışma konumu + kök-neden gruplama + veri sızdırmayan `--redact` şekil raporu; sınırlı float toleransı (`LARGE = 1e-6`, `3` vs `3.0` biçim kayması reddi).
  - **3-yönlü sürüklenme (`drift.rs`):** Başarısızlığı `kayıt düzenlendi` / `özgün değişti` / `ikisi de farklı` / `regresyon` diye sınıflar; markdown raporunda ` ``` ` üçlü tırnaklarını `\u{200b}` ile kırar.
  - **Sıfır-etkili yedek günlüğü (`front_door_journal`):** `1 MiB` dosya / `64 KiB` satır tavanı, `0o600`, ham gövde yerine özet hash, FIFO/aygıt reddi, sıfır hata yayılımı.
  - **W-Method BFS durum keşfi (`explore.rs`):** `100` durum, `8` çağrı, ayırt edici dizilerle durumlu hata yakalama.
- **Neden gerekli:** `core/check/` & `core/reference/` yapısal JSON-yolu fark gruplaması, `--redact` paylaşımı ve 3-yönlü sürüklenme ayrımı içermiyor.
- **Nasıl uyarlanır:** `core/check/diff.js` + `core/reference/` sürüklenme sınıflandırması.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R14-006 — Beceri `--help` Otomatik Doğrulama Testi (`tests/plugin.rs`), A/B Beceri Kıyas Koşusu, `upstreams.json`, Sır Tarama ve Rust Güvenlik Kuralları
- **Kaynak:** `tests/plugin.rs:1-120`; `scripts/{skill-eval/run.py:1-101,check-secrets.sh:1-36}`; `evals/score.py:1-356`; `.github/upstreams.json`; `src/{setup.rs:75-250,doctor.rs:19-140,mcp.rs,mcp_prompts.rs,crates.toml}`; `Cargo.toml:48,67`; `skills/rust-anything/SKILL.md:159-170`; `docs/pitfalls.md`
- **Ne yapıyor:**
  - **`tests/plugin.rs`:** Tüm `SKILL.md` dosyalarındaki backtick'li CLI komutlarını ve `--flag` bayraklarını otomatik çıkarıp canlı `--help` çıktısına karşı doğrular (belge/beceri bayrak sürüklenmesini sıfırlar!).
  - **`scripts/skill-eval/run.py` + `evals/score.py`:** `current` vs `draft` `SKILL.md` varyantlarını nesnel kapı geçişi, tur sayısı, `total_cost_usd` ve duvar saatiyle A/B kıyaslar + anahtar-sırası koruyan JSON eşitliği.
  - **`doctor.rs`:** Zorunlu bir araçta `Status::Unknown` geçmez, **başarısız** olur; `setup.rs` `--backup`/`--dry-run`/`--remove` + bozuk config'i reddetme.
  - **`.github/upstreams.json`:** Referans alınan depoların kesin commit SHA'larını makinece takip eder; `check-secrets.sh` (`sk-ant-`, `sk-proj-`, `npm_`, `xox[abpr]-`, `C:\Users\`).
  - **Rust masaüstü/stack kalitesi:** `[lints.rust] unsafe_code = "forbid"`, `#[expect(lint, reason = "...")]` (`#[allow]` yerine), `// SAFETY:` / `// INFALLIBLE: <neden>` (gelişigüzel `unwrap`/`expect` yasağı), `serde_json` `float_roundtrip`+`preserve_order`+`unbounded_depth`, `rusty_alloc` vs `mimalloc`.
- **Neden gerekli:** `tests/docs.test.js` becerilerdeki tüm `cv <komut> --<bayrak>` çağrılarını canlı `--help`'e karşı otomatik taramıyor; `skills/{tr,en}/rust-desktop/SKILL.md` (29 satır) bu Rust güvenlik/kalite kurallarını içermiyor.
- **Nasıl uyarlanır:** `tests/docs.test.js`, `core/cli/{doctor,setup}.js`, `core/bench/live.js` (`--variant`), `core/evolve/privacy.js`, `skills/{tr,en}/rust-desktop/SKILL.md`, `templates/stacks/rust-egui/Cargo.toml`.
- **Efor:** `S/M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

---

## Dosya ve Dizin Bazında Karar Tablosu (3.754 / 3.754 Dosya)

| Yol / Dizin | Dosya | Karar | Gerekçe |
|---|---:|---|---|
| `LICENSE-MIT`, `.mcp.json`, `server.json`, `.agents/plugins/marketplace.json`, `.claude-plugin/marketplace.json`, `.github/upstreams.json`, `plugin/{.mcp.json,.claude-plugin/*,.codex-plugin/*}` (4), `scripts/check-secrets.sh` | 11 | `kullan` | MIT doğrulandı; MCP/eklenti manifest şemaları, `upstreams.json` commit sabitleme, sıfır-dep sır tarayıcı. |
| `DECISIONS.md`, `Cargo.toml`, `CLAUDE.md`, `.cargo/config.toml`, `.githooks/pre-commit`, `skills/rust-anything/{SKILL.md,whole-app.md,new-app.md}`, `directory/` (16), `scripts/skill-eval/` (5), çekirdek 19 `src/*.rs` dosyası, `docs/{pitfalls.md,research/whole-app-port.md,research/rea-comparison.md}` | 51 | `desen` | Hile-karşıtı kapı, `selftest`, `STALL_AFTER=3`, `approved.json`, çit-farkındalıklı ADR, `audit.jsonl`, `RULES.md`, 32KB `delivery.rs`, `mismatch`/`drift`, A/B beceri kıyası, Rust güvenlik kuralları. |
| `tests/plugin.rs` (1) + `evals/` (37) + `tests/` (kalan 287) | 325 | `test` | Backtick `--flag` doğrulama testi, held-out anahtar-sıralı skorlayıcı ve regresyon fixture'ları. |
| `src/` diğer 44 dosya + `src/obligations/` (kalan 57) + `docs/` (kalan 36) | 137 | `okunmadı` | Mimarileri `DECISIONS.md` üzerinden doğrulandı; Rust/FFI/AST göçüne özgü ayrıntılar. |
| `src/codegen*` (15), `src/harness_*` (10), `src/lang/` (13), `src/ts/` (8), `skills/rust-anything/languages/` (11), `plugin/skills/` (14 ayna), `npm/` (2), `scripts/` (8 pazarlama), `docs/{assets,README_*}` (116), `.github/` (12), kök (14), `demo/` (2.064), `website/` (943) | 3.230 | `atla` | 11-dilli FFI köprü üretimi, demo depoları ve pazarlama web sitesi. |

---

## En Değerli Alımlar & Alınmayacaklar
- **Alımlar:** Anti-test-shrinking `.evrim/test-baseline.json` + 1. satır görünür gevşetme + `selftest` ekili hileler (`R14-001`), `STALL_AFTER=3` + insan-yalnız `approved.json` (`R14-002`), çit-farkındalıklı ADR + sıfır-PII `audit.jsonl` + kilitli `RULES.md` + frontier mülakat (`R14-003`), 32 KB `delivery.rs` + SHA-256 LRU önbellek (`R14-004`), 2-koşulu gürültü + `⟨⟩` fark gruplama + 3-yönlü `drift` (`R14-005`), `tests/plugin.rs` `--help` tarayıcı + A/B beceri kıyası + Rust `unsafe_code="forbid"`/`#[expect]`/`// INFALLIBLE:` kuralları (`R14-006`).
- **Alınmayacaklar:** 11-dilli FFI köprü kod üretimi, 57 dosyalık dil-özel AST yükümlülük tarayıcıları, regex tabanlı hata eşleme (JS'de doğrudan tipli hata nesnesi at!), Unix-only kilit/pipe yolları, güvenlik-kritik ID'lerde FNV-1a (daima SHA-256), `demo/` & `website/`.
