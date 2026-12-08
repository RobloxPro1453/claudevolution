# R07 — `consilium-main` İnceleme Notu

- **Depo:** `Temur Turayev / consilium` `v0.2.0` (`refs/consilium-main`)
- **Lisans:** **MIT** (`LICENSE:1-21`, Copyright © 2026 Temur Turayev) — kod ve desenler doğrudan uyarlanabilir.
- **Kapsam:** **268 / 268 dosya** (`kullan`: 24, `desen`: 37, `test`: 41, `atla`: 166, **`okunmadı`: 0** — eksiksiz tarandı!).
- **Özet Mimari:** Rust (`tokio`, `axum`, `rmcp`, `rusqlite`) çoklu-CLI meclis + iletken (conductor) motoru, Claude/Codex/Gemini(`agy`)/Grok adaptörleri, bağlı-iletken MCP sunucusu (`core/src/mcp.rs`), 4 kollu dış-kahinli kıyas koşumu (`eval/`), Claude Code eklentisi (`plugin/`) ve Tauri/React arayüzü (`desktop/`, `ui/`).

---

## Bulgular

### R07-001 — `advisory`/`write` Güvenlik Değişmezi, Doğrulanmış Çoklu-CLI Bayrakları ve Path-B Anthropic Ortam-Üstüne-Yazma
- **Kaynak:** `core/src/adapters/{mod,claude,codex,gemini,grok}.rs`; `core/src/sessions.rs:76-152`; `script/record_fixtures.sh:11-32`; `docs/research/2026-07-07-provider-cli-research.md:6-65`
- **Ne yapıyor:**
  - **Sert değişmez (`sessions.rs:84-88`):** `advisory && write` aynı anda **yasak** (çalışma alanı güvenini gevşetmekle otomatik yazma onayını asla birleştirme).
  - **`stdin: null` zorunlu (`sessions.rs:97`):** `codex exec`, stdout yönlendirildiğinde stdin kapalı değilse asılı kalır!
  - **Claude:** `claude -p <prompt> --output-format stream-json --verbose [--model <m>] [--permission-mode acceptEdits]` (`--verbose` `system/init` için şart; ayrık token toplamı `input + cache_creation + cache_read`; soğuk başlatma >30s → canlılık yoklaması `120s`).
  - **Codex:** `codex exec --json [--skip-git-repo-check (advisory)] [--sandbox workspace-write (write)] [-m <m>] <prompt>` (`cached_input_tokens` `input_tokens`'ın alt kümesidir, toplama!; `output = output + reasoning`).
  - **Antigravity (`agy`):** `agy -p <prompt> [--model "<görünen ad>"] [--dangerously-skip-permissions (write)]` — düz metin basar, boş stdout → `Failed`.
  - **Path B (Anthropic-uyumlu ortam değişkeni):** `claude` CLI'yı `ANTHROPIC_BASE_URL` + `ANTHROPIC_AUTH_TOKEN` + `ANTHROPIC_MODEL` ile çağırıp DeepSeek (`api.deepseek.com/anthropic`), Kimi, GLM'yi aynı `claude` stream-json adaptöründen sürme!
  - `STDERR_TAIL_BYTES = 4096` eşzamanlı tampon, zaman aşımında `abort()` + senkron `await` (child SIGKILL tamamlanmadan sonraki deneme worktree'ye dokunmaz).
- **Neden gerekli:** `core/orchestrate/council.js:457-474` senkron `runCmd` ile ham `["exec", prompt]` / `["-p", prompt]` çağırıyor; `stdin: "ignore"`, `--json`/`stream-json`, `advisory`/`write` ayrımı, 4 KiB stderr sınırı ve asenkron paralel koltuk çalıştırma yok.
- **Nasıl uyarlanır:** `core/delegate/cli-adapters.js` (`buildCommand`, `parseLine`, `parseFinal`, `classifyFailure`, `stdio: ["ignore","pipe","pipe"]`, 4 KiB halka tampon, Path-B env desteği) ekle ve `council.js` ile `agent.js`'ye bağla.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R07-002 — `ModelHealth` (`dead` vs `cold` Devre Kesici), Zaman Aşımı 1-Deneme Tavanı ve 5s En Az Yüklü Yönlendirme
- **Kaynak:** `core/src/orchestrator/resilience.rs:19-137,205-291`; `core/src/{tokenizer.rs:15-24,quota.rs:9,40-163,orchestrator/routing.rs:5-39}`
- **Ne yapıyor:**
  - `RetryConfig::prod()`: `backoff_base = 2s`, `max_retries = 3`, `cold_after = 3`, tavan `60s` (`base * 2^idx`).
  - **`ModelHealth`:** Koşu boyunca tüm roller arasında paylaşılır; `dead` (`ModelUnavailable` → kalıcı atla) ile `cold` (`RateLimited >= 3` → koşu sonuna kadar atla) ayrılır; Codex bağlam-uzunluğu hatası `Transient` kalır (modeli öldürmez).
  - **`TimedOut` 1-deneme tavanı (`resilience.rs:260-262`):** `max_retries` ne olursa olsun zaman aşımı en fazla 1 kez denenir, asılı basamak hızla düşürülür.
  - **Kullanım raporu olmayan CLI telafisi (`agy` vb.):** `chars.div_ceil(4)` (Unicode karakter sayısı) tahmini `estimated = 1` bayrağıyla 5 saatlik (`WINDOW_SECS = 5 * 3600`) pencereye işlenir → `pick_worker_by_provider` en az yüklü CLI'ya yönlendirir.
- **Neden gerekli:** `core/delegate/agent.js:515` yalnız tek `dead` kümesi tutuyor; `cold` devre kesici, zaman aşımı 1-deneme tavanı ve yerel CLI (`codex`/`agy`/`opencode`) 5s yük dengeleme yok.
- **Nasıl uyarlanır:** `agent.js`, `choose.js` ve `council.js`'ye `ModelHealth` (`dead`/`cold`/`rateLimitHits`) + `.evrim/state/cli-usage.jsonl` 5s yük sayacı ekle.
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R07-003 — 3 Aşamalı Karıştırılmış Kör Akran-İnceleme Meclisi, Son-Kazanan JSON Çıkarıcı ve Şablon-Ayrıştırıcı Sürüklenme Testleri
- **Kaynak:** `core/src/orchestrator/{council.rs:43-263,prompts.rs:56-94,json_extract.rs:9-34}`; `docs/research/2026-06-17-harness-leveling-research.md:67-120`
- **Ne yapıyor:**
  - Aşama 1: Paralel bağımsız yanıtlar. Aşama 2: `A, B, C...` rastgele karıştırmalı anonimleştirme + paralel akran puanlama (`{"scores":[{"agent":"A","score":8,"justification":"..."}]}`). Aşama 3: Başkanın seç-ve-yamala sentezi (serbest Frankenstein harmanı yerine en güçlü yanıtı seçip yamala; yetenek-denkliği kapısı: çok zayıf katmanı sınır meclisine oy hakkıyla alma; oybirliği veto kuralı).
  - `json_extract.rs`: İlk değil **SON** ayrıştırılabilir ```` ```json ```` bloğunu (yoksa ilk 64 `'{'` konumundan SON geçerli JSON'u) seçer — modeller önce prompt örneğini yankılayabilir!
  - Şablon-ayrıştırıcı sürüklenme testi (`parse_*(&prompts::*())`): prompt içine gömülü JSON örneği ayrıştırıcıdan asla kaymaz.
- **Neden gerekli:** `core/orchestrate/council.js` 2 aşamalı (akran puanlama ve karıştırma yok); `core/lib/util.js:extractJson` ilk bloğu alırsa prompt yankısına düşebilir.
- **Nasıl uyarlanır:** `council.js`'ye `--peer-review` aşaması + yetenek-denkliği kontrolü, `util.js:extractJson`'a son-geçerli-JSON önceliği ve `tests/` içine şablon-ayrıştırıcı testi ekle.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R07-004 — Çapraz-Aile Diff İncelemesi, Fail-Closed Çıkış Kodları (`0/2/3`), Uç-Durum Avı ve Hakem (Arbiter) Yükseltmesi
- **Kaynak:** `core/src/orchestrator/{review.rs:11-205,conduct.rs:1056-1265,prompts.rs:254-287}`; `core/src/main.rs:527-547`
- **Ne yapıyor:**
  - `cross_family_ladder`: İşçi sağlayıcısından farklı ailedeki modelleri incelemeci merdiveninin önüne alır (`applied` vs `degraded_same_family`).
  - Uç-durum avı prompt'u (`empty / zero / negative / overflow / unicode / concurrent / error-and-timeout`), `<diff>...</diff>` XML sınırı (diff içindeki backtick'ler çiti kırmaz).
  - `lenient_severity`: Eksik/bozuk önem derecesi `Minor` olur, kardeş bir `Critical` bulguyu asla düşürmez.
  - Fail-closed CI çıkış kodları: `0` temiz, `2` kritik bulgu, `3` ayrıştırılamayan inceleme.
  - `MAX_REWORKS = 2` tükenince Hakem (Arbiter: `ship | fail`, ayrıştırılamazsa fail-closed).
- **Neden gerekli:** `claudevolution`'da bağımsız `cv review` komutu, çapraz-aile merdiven sıralaması ve `0/2/3` fail-closed çıkış sözleşmesi yok.
- **Nasıl uyarlanır:** `core/orchestrate/council.js` içine `crossFamilyLadder`, `core/delegate/verify.js` / yeni `cv review` içine uç-durum avı + `0/2/3` çıkış kodları ve `MAX_REWORKS=2` hakem yükseltmesi ekle.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R07-005 — İletken Temel Taşları: Doğrulama Ezmesi (Grounding), `ConductorMemory` (`1500/800`), Tekrarlanan Kontrol Listesi ve `capture_changes` (`8/40 KiB`)
- **Kaynak:** `core/src/orchestrator/{conduct.rs:370-436,664-680,857-1009,1269-1481,changes.rs:26-146,topology.rs:19-70,operator.rs:1-159}`; `core/src/config.rs:116-177`
- **Ne yapıyor:**
  - **Grounding kuralı:** `verify.ran && !verify.passed` ise iletkenin `Accept` kararını zorla `Rework`'e çevirir; lint her zaman danışmandır (asla bloklamaz).
  - **`ConductorMemory` bilgi sınırı:** `ledger_char_cap = 1500`, `attempt_history_char_cap = 800`, `fold_lines()` en son satırları koruyup bütçe içinde `(… earlier subtasks elided)` ekler. `plan_ledger` yalnız mekanik (durum+verify özeti, işçi düzyazısı YOK); işçi kara tahtası yalnız `id/title/status + değişen dosyalar` görür; sahip notları yalnız iletkene gider.
  - **Tekrarlanan kontrol listesi:** `TASK` en üstte, `[x]/[>]/[ ]` liste ortada, `changes_preview` (500 kar) altta (lost-in-the-middle koruması).
  - **`capture_changes`:** `git diff HEAD` + izlenmeyen dosyalar (`PER_FILE_CAP = 8 KiB`, `TOTAL_BUDGET = 40 KiB`, git index'e dokunmadan).
  - **`max_replans` + çapraz-plan DAG:** Tamamlanan görev ID'leri yeni planda tatmin edilmiş bağımlılık sayılır; duvar-saati bütçe bekçisi aşılınca yeniden planlamayı bloklar.
- **Neden gerekli:** `core/delegate/context.js` ve `lanes.js`'de `fold_lines` sınırlı mekanik defter, tekrarlanan `[x]/[>]/[ ]` bloğu, `8/40 KiB` diff paketleyici ve çapraz-plan `max_replans` yok.
- **Nasıl uyarlanır:** `core/delegate/{context,lanes,verify}.js` ve `core/autonomy/cycle.js` içine ekle.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R07-006 — Eşzamanlı Sağlayıcı Yetki Yoklaması (`ProviderAuth`), SHA-256 Komut Güven Özeti ve Filtresiz Worktree
- **Kaynak:** `core/src/{auth.rs:11-138,doctor.rs:62-259,catalog.rs:13-155,confine.rs:14-19}`; `core/src/safety/{commands,trust,git}.rs`
- **Ne yapıyor:**
  - `ProviderAuth`: `Ready | NeedsLogin(detail) | CliMissing | Down(detail)` — 15 yetki kalıbı + CLI başına kesin giriş komutu (`claude setup-token`, `codex login`, `agy login`), tüm sağlayıcılar `join_all` ile eşzamanlı yoklanır (`120s`), `superseded_models` emekli model uyarısı.
  - Komut güven özeti: `SHA-256(commands)` ile `(canonical_repo, digest)` anahtarlı güven kaydı — repo içi komut değişirse eski onay düşer.
  - `git worktree add --no-checkout --detach` + `git read-tree HEAD` + `git ls-tree -rz` + `git cat-file blob` ile güvenilmez repo smudge/clean filtrelerini çalıştırmadan worktree kurma + `source_is_applyable` kontrolü + kanonik yol sınırlama (`confine.rs`).
- **Neden gerekli:** `core/cli/doctor.js` yalnız `which/where` yapıyor, sağlayıcı yetki/canlılık durumunu ayırmıyor; `config.js` yeni repoda komut güven özeti sormuyor.
- **Nasıl uyarlanır:** `core/cli/doctor.js` içine `--providers` (açık bayrakla, varsayılan kota harcamaz) + `core/autonomy/guard.js` içine komut güven özeti ekle.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R07-007 — 4 Kollu Dış-Kahinli Ablasyon Kıyas Koşumu (`eval.rs`) ve Bağlı-İletken MCP (`mcp.rs`)
- **Kaynak:** `core/src/orchestrator/eval.rs:1-770`; `eval/tasks/**`; `core/src/mcp.rs:1-804`; `core/src/orchestrator/transcript.rs:13-237`; `plugin/**`
- **Ne yapıyor:**
  - 4 ablasyon kolu: `solo`, `conduct`, `conduct-no-grounding`, `conduct-cross-family`; dış doğrulama öncesi `git checkout HEAD -- <protected_paths>` ile test silme/gevşetme hilesini kırar; varsayılan `dry-run` (`--spend-quota` olmadan kota harcamaz); `Pass (k/N)`, `Stable`, sağlayıcı başına medyan token tablosu.
  - Bağlı-iletken MCP (6 stdio araç: `run_worker`, `review_diff`, `council_run`, `quota_status`, `search_recall` ±40 kar / 10 sonuç, `page_in` `4000` kar özet tavanı; tüm loglar `stderr`'e).
- **Neden gerekli:** `core/bench/live.js` tek model / `N=1` / `protected_paths` olmadan çalışıyor; `cv mcp` ve uzun oturum `search_recall`/`page_in` yok.
- **Nasıl uyarlanır:** `core/bench/live.js`'ye `protectedPaths` + `--trials N` + ablasyon matrisi (`M`); isteğe bağlı `cv mcp` sunucusu (`L`).
- **Efor:** `M` (eval) / `L` (mcp) | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

---

## Dosya ve Dizin Bazında Karar Tablosu (268 / 268 Dosya — `okunmadı: 0`)

| Yol / Grup | Dosya | Karar | Gerekçe |
|---|---:|---|---|
| `LICENSE` | 1 | `kullan` | MIT doğrulandı (2026 Temur Turayev). |
| `core/src/adapters/{mod,claude,codex,gemini,grok}.rs` + `sessions.rs` + `orchestrator/runner.rs` | 7 | `kullan` | CLI bayrakları, `advisory`/`write` değişmezi, `stdin:null`, 4 KiB stderr, senkron kill, token muhasebesi. |
| `core/src/orchestrator/{resilience,council,json_extract,review,conduct,prompts,eval}.rs` | 7 | `kullan` | `ModelHealth`, 3-aşamalı kör meclis, son-kazanan JSON, çapraz-aile diff review, iletken belleği, 4-kollu eval. |
| `core/src/{auth,doctor,catalog,models,recommend,quota,tokenizer}.rs` + `script/record_fixtures.sh` + `docs/research/*.md` (2) | 10 | `kullan` | `ProviderAuth`, eşzamanlı canlılık yoklaması, 5s kota + `chars/4`, Path-B araştırması ve 54 bulgulu harness sentezi. |
| `README.md`, `core/src/orchestrator/{auto,changes,operator,routing,topology,verify,transcript,roles,progress,stagnation,mod}.rs` (11), `core/src/safety/*` + `confine.rs` (7), `core/src/{config,event,lib,main,mcp,protocol,server,wizard}.rs` (8), `plugin/**` + `.claude-plugin/*` (7), `docs/specs/*` + `docs/superpowers/specs/*` (6) | 40 | `desen` | `capture_changes` (8/40 KiB), `watch<bool>`, SHA-256 komut güveni, `--no-checkout` worktree, bağlı MCP (6 araç), eklenti komutları. *(Not: `stagnation.rs` zaten `agent.js`'de.)* |
| `core/tests/*.rs` (14), `core/tests/fixtures/**` (11), `eval/tasks/**` (16) | 41 | `test` | Gerçek CLI çıktısı fixture'ları, sıfır-kotalı senaryo testleri ve `protected_paths` Rust kıyas görevleri. |
| `desktop/**` (66), `ui/**` (66), `docs/plans/*` + `docs/superpowers/plans/*` (19), `.github/**` + kök meta (10), `Cargo.*` (3) | 164 | `atla` | Tauri/React arayüzü, eski plan belgeleri, Unix-only `install.sh`, Rust build dosyaları. |

---

## En İyi 3 Alım
1. **Sertleştirilmiş çoklu-CLI adaptör katmanı (`claude`, `codex`, `agy`, `grok` + Path-B Anthropic env-override) ve `ModelHealth` (`dead`/`cold`/timeout-1-retry)** (`R07-001`, `R07-002`).
2. **3 aşamalı karıştırılmış kör meclis + çapraz-aile diff inceleme (`0/2/3` fail-closed + uç-durum avı + hakem) + son-kazanan JSON çıkarıcı** (`R07-003`, `R07-004`).
3. **`protected_paths` dış-kahinli 4 kollu ablasyon kıyası + `ConductorMemory` (`1500/800`) + `ProviderAuth` (`cv doctor --providers`)** (`R07-005`, `R07-006`, `R07-007`).

## Alınmayacaklar
- Tauri/React/SQLite arayüz ve veritabanı katmanı; Unix-only `rustix` FD/inode çağrıları; tıbbi metafor ("başhekim/hasta kartı"); serbest düzyazı başkan harmanı; her koşuda otomatik canlı model yoklaması (kota yakar).

## Projenin Hangi Eksiğini Kapatır
- `core/orchestrate/council.js`: senkron/ham CLI çağrısı, eksik akran puanlama ve çapraz-aile yönlendirme.
- `core/delegate/agent.js` & `choose.js`: CLI hata sınıflandırma, `cold` devre kesici ve 5s yerel CLI yük dengeleme.
- `core/bench/live.js` & `core/cli/doctor.js`: `protected_paths` hile koruması, çok-kollu ablasyon ve sağlayıcı yetki/canlılık tanısı.
