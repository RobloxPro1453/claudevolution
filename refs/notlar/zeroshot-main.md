# R03 — `zeroshot-main` İnceleme Notu

- **Depo:** `The Open Engine Company / zeroshot` v8 (`refs/zeroshot-main`)
- **Lisans:** **MIT** (`LICENSE`, `plugins/zeroshot-claude/LICENSE`, `plugins/zeroshot-openai/LICENSE`, `sdks/python/LICENSE` — dördü de doğrulandı, Copyright © 2026 The Open Engine Company).
- **Kapsam:** **2.075 / 2.075 dosya** (çekirdek `zeroshot/src/*`, `crates/openengine-cluster-{protocol,server}`, `plugins/` dosya bazında; `ui/`, `protocol/`, `sdks/`, `docs/`, `tests/` ve barındırma/uzak sunucu modülleri dizin bazında değerlendirildi).
- **Özet Mimari:** Pure Rust workspace (5 crate). Bildirimsel tipli grafik (`GraphSpec`: `StepNode`, `VerifierNode`, `Seq/Choice/Par/Loop/Map`), statik grafik doğrulayıcı (`ProductionGraphVerifier`), saf deterministik indirgeyici (`FullV1Reducer`), 2 tablolu STRICT SQLite olay defteri (`SqliteRunLedger`), aktif hafıza + otopsi döngüsü ve çoklu CLI adaptörleri (`claude`, `codex`, `copilot`, `pi`, `hermes`, `opencode`; **Gemini/Antigravity yok**).

---

## Bulgular

### R03-001 — Soğuk Oturumlu Doğrulayıcı İzolasyonu, Çapraz-Tedarikçi Şerit ve 3 Eksenli Şüpheci Çürütme (Skeptic Disproof)
- **Kaynak:** `zeroshot/src/native_v2_runner/state.rs:221-250`; `native_v2_templates.rs:45,204-365`; `native_v2_templates/code_review.rs:15-63`; `code_review/{hunt_claims,finalize_steps}.md`; `docs/guides/review-loop.md:183-185,235-248`
- **Ne yapıyor:**
  - İşçi `SessionScope::NodeInstance` (onarımda `--resume`), doğrulayıcı `SessionScope::Execution` (**her geçişte temiz soğuk oturum**; işçi bağlamını ve önceki inceleme önyargısını asla miras almaz).
  - 3 kanallı `VerifierNode` sözleşmesi (`graph.rs:168-172,286-304`): `output` (yük), `signals` (kapalı enum karar: `accepted|rejected`), `diagnostic` (eyleme dönük geri bildirim). `ControlSource` ajanın motor hatalarını taklit etmesini önler.
  - Çapraz-tedarikçi inceleme: işçi Codex, doğrulayıcı Claude (aynı model ailesi kör noktalarını kırar). `CHANGE_ITERATIONS = 10`, `MAX_AGENT_VERIFIER_ATTEMPTS = 2` (`native_v2_admission.rs:31`).
  - Çoklu avcı + **Şüpheci Çürütme** (`code_review/finalize_steps.md:1-13`): `hunt_claims` (PR/test iddialarını gerçek kodla kıyaslar), ardından her bulguyu 3 eksende çürütmeye çalışır: **Erişilebilirlik (Reachability)**, **Korumalar (Guards)**, **Bağlam (Context)**; saldırgan girdisi olmayan spekülatif güvenlik tavsiyelerini eler, kalanları HEAD'de tam `file:startLine-endLine`'a sabitler.
- **Neden gerekli:** `core/delegate/verify.js` ve `core/orchestrate/council.js` soğuk-oturum garantisi, çapraz-tedarikçi zorlaması ve yanlış pozitif eleyen şüpheci çürütme aşamasına sahip değil.
- **Nasıl uyarlanır:** `core/delegate/verify.js` içine soğuk oturum + çapraz-CLI seçimi ve 3 eksenli şüpheci çürütme şablonu ekle; `core/orchestrate/council.js`'ye `Join::Quorum` (`Guard::KOfN`) ve kapalı `signals` sözleşmesi ekle.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R03-002 — Üretimde Doğrulanmış Çoklu-CLI Bayrakları, EOF/Idle-Drop Tuhaf Davranışları ve Yapısal Hata Ayrıştırıcıları
- **Kaynak:** `zeroshot/src/harnesses/adapters/core/claude/{command.rs:56-80,transcript.rs:48-50,294-369,458-460,transcript/rejection.rs:4-14}`; `codex/{command.rs:124-217,output.rs:23-33,237-250}`; `contributed/opencode/{command.rs:156-175,transcript.rs:3-5,149-161,rejection.rs:5-28}`
- **Ne yapıyor:**
  - **Claude Code:** `--print --input-format text --output-format stream-json --verbose --include-partial-messages --json-schema <schema> [--effort <e>] [--resume <id>]`. Tek `--print` süreci birden fazla `result` nesnesi basabilir → **stdout EOF'a kadar okuyup SON `result`'ı esas al**. Yapısal kota/yetki/model tespiti: `rate_limit_event` (`rate_limit_info.{status,utilization,rateLimitType,resetsAt}`, `status==="rejected"` → `QuotaExhausted`); `system/api_retry` (`error==="authentication_failed"` → `AuthenticationRequired`); stderr `[claude-code:unrecognized_model]` → `ModelUnavailable`.
  - **Codex:** `[resume] --json --model <m> --config model_provider="..." --config model_reasoning_effort="..." --skip-git-repo-check [<session_id>] -` (stdin `-`); `thread.started` (`thread_id`) + `turn.started` JSONL ayrıştırması.
  - **OpenCode:** `OPENCODE_CONFIG_CONTENT` env ile satır içi JSON; **OpenCode 2.x idle-drop tuhaflığı:** araç çağrısı sonrası boşta kalınca son `step_finish` düşebilir → `after_tool_step && step_open && !step_used_tools && !text.is_empty()` + temiz çıkışta başarı say. `ProviderAuthError`/`APIError(401)` ve `ProviderModelNotFoundError` sınıflandırması.
  - Opak model kimlikleri (`CLAUDE.md:24`): model kataloğunu koda gömme, sağlayıcı retlerine güven.
- **Neden gerekli:** `core/delegate/agent.js` ve `choose.js` Claude `rate_limit_event` yapısal ayrıştırmasını, son-`result` EOF kuralını ve OpenCode 2.x idle-drop korumasını içermiyor.
- **Nasıl uyarlanır:** `core/delegate/agent.js` ve yeni `core/delegate/opencode.js` içine doğrudan port edilir.
- **Efor:** `M` | **Platformlar:** `claude`, `codex`, `opencode`.

### R03-003 — Oturum İçi Şema Düzeltme (`MAX_OUTPUT_CORRECTIONS=2`), İptalde Hata Koruma ve Onaylı Süreç-Ağacı Temizliği
- **Kaynak:** `zeroshot/src/native_v2_runner/response.rs:15,211-217`; `native_v2_supervisor/failure.rs:66-77`; `native_v2_runner/output.rs:20-38,117-133`; `execution/process.rs:63-70`; `fault.rs:20-119`; `fault/taxonomy.rs:15-96`
- **Ne yapıyor:**
  - `MAX_OUTPUT_CORRECTIONS = 2`: geçersiz JSON/şemada tüm görevi baştan koşmak yerine aynı oturumda en fazla 2 hedefli düzeltme turu.
  - `preserve_interrupted_failure`: iptal sırasında gerçek bir hata oluşursa `Interrupted` maskelemesi yerine gerçek hatayı koru.
  - Orta-kırpmalı (prefix+suffix) log tamponu (`MAX_LIVE_OUTPUT_BYTES = 16KB`, `MAX_FAULT_SUMMARY_BYTES = 512`, `MAX_ENGINE_FAULT_BYTES = 4096`) + iptalde tıkanmayan ayrı terminal kanalı.
  - Onaylı süreç-ağacı temizliği: `1s` release + `5s` tree cleanup + `1s` forced I/O drain (toplam `7s`); temizlik onaylanmazsa (`CleanupUnconfirmed`) yürütme kapandı sayılmaz.
  - Yapısal hata taksonomisi: `RetryDisposition` (`DoNotRetry | RetryAfterBackoff | RetryAfterUserAction`) + `SafeSourceFrame` sır temizleme.
- **Neden gerekli:** `core/delegate/agent.js` ve `verify.js` geçersiz JSON çıktısında tüm adımı kaybediyor, iptalde gerçek hatayı ezebiliyor ve öksüz alt süreç onayını doğrulamıyor.
- **Nasıl uyarlanır:** `core/delegate/agent.js`, `verify.js`, `core/lib/process.js`.
- **Efor:** `S/M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R03-004 — İletim Kanıtlı Ders Otopsisi (`SuppliedLessonSource`) ve Ayrık Çalışma Alanı / Teslimat Ön Kontrolleri
- **Kaynak:** `zeroshot/src/active_memory/{model.rs:1-150,postmortem.rs:36-43,hooks.rs:24-158}`; `native_v2_local/workspace.rs:23-120`; `native_v2_delivery/{git.rs:109-200,contract.rs:67-194}`
- **Ne yapıyor:**
  - `SuppliedLessonSource`: otopsi/evrim yalnızca ajana **gerçekten enjekte edildiği kanıtlanan** dersleri puanlar veya emekliye ayırır (`None` → bakım yapmaz!). `MAX_LESSONS = 10_000`, `MAX_RECORD_BYTES = 8_192`, iyimser sürüm kilidi (`expected_revision`).
  - Çalışma alanı / durum dizini ayrıklık kontrolü (`workspace.starts_with(state) || state.starts_with(workspace)` symlink çözülerek reddedilir).
  - `git diff --name-only --diff-filter=U` ile çözülmemiş birleştirme çakışması kapısı; hedef dalda/kirli checkout'ta/detached HEAD'de teslimat reddi; teslimat düğümü asla LLM değil güvenilir deterministik doğrulayıcıdır.
- **Neden gerekli:** `core/evolve/lesson.js` ve `core/autonomy/knowledge.js` hangi derslerin o oturumda gerçekten enjekte edildiğini kaydetmeden kredi/bayatlık değerlendiriyor; `lanes.js`/`train.js` `--diff-filter=U` ve symlink ayrıklık kontrolü yapmıyor.
- **Nasıl uyarlanır:** `core/autonomy/memory.js` enjekte edilen ders ID'lerini `.evrim/state/supplied-lessons.json`'a yazsın; `core/evolve/lesson.js` yalnız bunları puanlasın; `core/delegate/train.js` içine `--diff-filter=U` ve hedef-dal kapısı ekle.
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R03-005 — EARS Doğrulanabilir Planlama Becerisi (`zeroshot-plan`)
- **Kaynak:** `plugins/zeroshot-claude/skills/zeroshot-plan/SKILL.md:1-268` (MIT)
- **Ne yapıyor:** Belirsiz istekleri doğrulanabilir EARS ölçütlerine (`WHEN ... THE SYSTEM SHALL ... Check: <komut>`) çevirir, `Check (manual):` ayrımını zorunlu kılar (asla geçti diye raporlanmaz), orantılılık kuralı uygular ve yalnız derlemeyi/doğrulamayı değiştiren soruları sorar.
- **Neden gerekli:** `core/intent/intent.js` ve `skills/{tr,en}/calis` görev tariflerinde otomatik vs manuel doğrulama ayrımı zayıf.
- **Nasıl uyarlanır:** `BECERI_ADAYLARI.md` içine kaydedildi; `skills/{tr,en}/` veya `calis`/`cv-init` içine hafif uyarlama.
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

---

## Dosya ve Dizin Bazında Karar Tablosu (2.075 / 2.075 Dosya)

| Yol / Dizin | Dosya | Karar | Gerekçe |
|---|---:|---|---|
| `LICENSE` | 1 | `kullan` | MIT doğrulandı (2026 The Open Engine Company). |
| `README.md`, `CLAUDE.md`, `Cargo.toml` | 3 | `desen` | Mimari, workspace haritası ve temel kurallar okundu. |
| Kök yapılandırma/lock/meta dosyaları | 23 | `atla` | Depo araçları, lockfile, linter/formatter. |
| `zeroshot/src/native_v2_templates*` | 41 | `kullan` | Çift doğrulayıcı döngüsü, `hunt_claims`, 3 eksenli şüpheci çürütme şablonları. |
| `zeroshot/src/harnesses/` | 176 | `kullan` | Claude/Codex/OpenCode CLI bayrakları, EOF/idle-drop kuralları, yapısal kota/yetki/model ayrıştırması. |
| `plugins/` (`zeroshot-claude`, `zeroshot-openai`) | 20 | `kullan` | `zeroshot-plan/SKILL.md` (EARS + `Check (manual)`), iç MIT lisansları doğrulandı. |
| `crates/openengine-cluster-{protocol,server}/` | 210 | `desen` | `graph.rs` (3-kanallı verifier, `KOfN`, `Quorum`), `graph_verifier.rs` (statik sınırlar). |
| `zeroshot/src/{full_v1_reducer,fault,native_v2_supervisor,native_v2_runner,v2_run_ledger,native_v2_delivery,native_v2_local,native_v2_admission,native_v2_capsule,execution,active_memory,native_v2_review}*` | 321 | `desen` | Çekirdek dosyalar okundu: `SessionScope::Execution`, `MAX_OUTPUT_CORRECTIONS=2`, `SuppliedLessonSource`, `1s/5s/1s` temizlik, `--diff-filter=U`, 2 tablolu SQLite defter. |
| `docs/` | 136 | `desen` | `concepts/execution.md` ve `guides/review-loop.md` okundu; kalan 134 MkDocs/varlık. |
| `crates/openengine-cluster-testkit/` (83), `zeroshot/tests/` + `examples/` (100), `tests/` (23) | 206 | `test` | Uyumluluk vektörleri, negatif grafik fixture'ları ve entegrasyon testleri. |
| `zeroshot/src/` diğer modüller (hosted/platform/target/daemon/restic/UI backend) | 458 | `okunmadı` | Uzak sunucu/barındırma/restic katmanı; yerel sıfır-daemon Node CLI kapsamı dışında. |
| `crates/openengine-cluster-client/` (38), `protocol/` (165), `ui/` (180), `sdks/` (34), `.agents`/`.claude-plugin` (2), `.github`/`docker`/`npm`/`distribution`/`planning`/`scripts` (60) | 479 | `atla` | Uzak WS istemcisi, üretilmiş OpenRPC şeması, Vite web UI, Python SDK, CI/Docker/paketleme. |

---

## En İyi 3 Alım
1. **Soğuk oturumlu doğrulayıcı izolasyonu (`SessionScope::Execution`), çapraz-tedarikçi inceleme ve 3 eksenli Şüpheci Çürütme (Reachability/Guards/Context)** (`R03-001`).
2. **Claude (`rate_limit_event`, EOF son-`result`), Codex (`--json`, `thread.started`) ve OpenCode (2.x idle-drop, `OPENCODE_CONFIG_CONTENT`) üretim CLI sözleşmeleri + `MAX_OUTPUT_CORRECTIONS=2`** (`R03-002`, `R03-003`).
3. **İletim kanıtlı ders otopsisi (`SuppliedLessonSource`) + EARS `zeroshot-plan` beceri deseni + `--diff-filter=U` teslimat kapısı** (`R03-004`, `R03-005`).

## Alınmayacaklar
- 120+ dosyalık `GraphSpec`/`ProductionGraphVerifier` statik kanıt motoru, uzak WebSocket/JSON-RPC sunucu, Docker target daemon, Restic checkpoint'leri ve Vite web UI (`ui/`).
- Salt prompt tabanlı doğrulayıcı yazma yasağına güvenlik sınırı olarak güvenmek (mümkün olan CLI'larda araç/izin düzeyinde kısıtla).

## Projenin Hangi Eksiğini Kapatır
- `core/delegate/verify.js` & `core/orchestrate/council.js`: kendi işini notlama önyargısı, yanlış pozitif inceleme gürültüsü, oturum içi şema düzeltme eksikliği.
- `core/delegate/agent.js` & `choose.js`: Claude/Codex/OpenCode üretim CLI tuhaflıkları ve yapısal kota/yetki tespiti.
- `core/evolve/lesson.js`: enjekte edilmemiş derslerin yanlış puanlanması.
