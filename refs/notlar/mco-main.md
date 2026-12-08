# R06 — `mco-main` İnceleme Notu

- **Depo:** `mco-org/mco` `v0.13.0` (`refs/mco-main`)
- **Lisans:** **MIT** (`LICENSE:1-21`, Copyright © 2026 mco maintainers) — algoritma ve desenler doğrudan uyarlanabilir.
- **Kapsam:** **584 / 584 dosya** (`runtime/` çekirdeği 50 dosya, `skills/`, `docs/contracts/`, `scripts/check_skill_format.py` ve temel testler dosya bazında; `reports/` 289, `docs/probes/` 94, ikincil test/belge dizinleri dizin bazında değerlendirildi).
- **Özet Mimari:** Python 3.10+ çoklu-CLI orkestratör (`runtime/`) + ince Node sarmalayıcı (`bin/mco.js`). Sağlayıcı yanıtlarını kasıtlı olarak ham metin/taşıma katmanı olarak işler; `read_only`/`write`/`yolo` yürütme kipleri, risk matrisi, 3 katmanlı zaman aşımı ve dosya tabanlı çok aşamalı (`chain`/`debate`/`synthesize`) bağlam aktarımı sunar.

---

## Bulgular

### R06-001 — Kesin Çoklu-CLI Bayrak Matrisi (`claude`/`codex`/`opencode`/`agy`/`gemini`), `CLAUDECODE` Temizliği ve Çıkış-0 Tuzakları
- **Kaynak:** `runtime/adapters/{shim.py:44-322,claude.py:9-66,codex.py:10-104,opencode.py:10-68,agy.py:9-65,gemini.py:9-49}`; `runtime/execution_modes.py:6-74`; `runtime/provider_risk.py:6-211`
- **Ne yapıyor:**
  - **Ortam temizliği (`shim.py:44-54`):** Alt süreç ortamından `CLAUDECODE` değişkenini mutlaka siler (iç içe Claude çağrısı bozulmasını önler).
  - **4+ platform kesin bayrakları (`read_only` / `write` / `yolo`) + yetki yoklamaları:**
    - `claude` (`claude auth status`): `claude -p --permission-mode plan|acceptEdits|bypassPermissions --output-format text`; **çıkış 0 olsa bile** stdout/stderr'de `"api error"` varsa başarısız say (`claude.py:62-66`)!
    - `codex` (`codex login status`): `codex --ask-for-approval never exec --skip-git-repo-check -C <repo> --sandbox read-only|workspace-write --json`; **güvenlik tuzağı (`codex.py:50-59`):** `--add-dir` bağlamı yazılabilir yapar, salt-okunur bağlam yolları varken `sandbox="read-only"` zorla ve `bypass`'ı kapat!
    - `opencode` (`opencode auth list`): `opencode run --agent plan|build [--auto] <prompt> --format json` (OpenCode 2 `--dir` ve `--pure` bayraklarını kaldırdı, `cwd=repo_root`).
    - `agy` (`agy models`): `agy --mode plan|accept-edits --output-format text --sandbox --print <prompt>`; başarı koşulu `code === 0 && stdout.trim().length > 0`.
    - `gemini`: `--approval-mode plan|auto_edit|yolo`; çıkış-0 `"unknown arguments"` / `"api error"` tuzağı.
  - **Dinamik Risk Matrisi (`provider_risk.py`):** `read_only`, `workspace_write`, `approval_bypass`, `elevated`, `unknown`; `strict` kipinde desteklenmeyen izin/model/bağlam kuralında fail-closed.
- **Neden gerekli:** `core/delegate/choose.js:18` `opencode`'u içermiyor; `core/orchestrate/council.js:457-460` ham `["exec", prompt]` / `["-p", prompt]` çağırıyor, `CLAUDECODE` silmiyor, `read_only` zorlamıyor ve çıkış-0 `"api error"` tuzağını yakalamıyor.
- **Nasıl uyarlanır:** `core/delegate/cli-adapters.js` adaptör tablosuna + `council.js` varsayılan `read_only` kipine ve `--json` dry-run önizlemesine ekle.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R06-002 — JSONL/JSON Taşıma Çözücüleri (`decode_codex_events`, `decode_json_text_events`) ve Kullanım Normalizasyonu
- **Kaynak:** `runtime/answer_transport.py:8-312`; `runtime/output_text.py:6-18`; `tests/test_answer_transport.py:22`
- **Ne yapıyor:**
  - `decode_codex_events`: NDJSON'dan yalnız `agent_message`/`assistant_message` delta ve tamamlanma olaylarını + `response.usage` çıkarır.
  - `decode_json_text_events` (OpenCode & Qwen): hem JSON dizi/nesne hem NDJSON çözer, `type==="text"` (`part.text`), `text_delta`, `completed`/`error` ayrıştırır, JSON yoksa düz metne düşer. **Kritik ayrıntı (`test_answer_transport.py:22`):** `\u2028`/`\u2029` satır ayırıcılarını korumak için `.splitlines()` değil yalnız `\n` üzerinde böl!
  - `_normalize_usage`: `prompt_tokens`/`input_tokens`, `completion_tokens`/`output_tokens`, `total_tokens` normalize eder (`bool` değerleri reddeder).
- **Neden gerekli:** `core/orchestrate/council.js:476` ham `r.out` döndürüyor — Codex `--json` veya OpenCode `--format json` ham protokol satırlarıyla `MECLIS.md`'yi kirletir.
- **Nasıl uyarlanır:** `core/orchestrate/transport.js` (~120 satır saf JS) olarak port et.
- **Efor:** `S` | **Platformlar:** `codex`, `opencode`, `claude`, `antigravity`.

### R06-003 — 3 Katmanlı Zaman Aşımı (`stall`/`hard`/`global`), Başlatma-Öksüz Koruması, Dosya Tabanlı Güvenilmez Aşama Bağlamı ve `0/1/2` Çıkış Kodları
- **Kaynak:** `runtime/invocation_runtime.py:23-1024`; `runtime/invocation_artifacts.py:8-139`; `runtime/artifacts.py:10-72`; `runtime/config.py:23-41`; `runtime/cli.py:1945-1964`
- **Ne yapıyor:**
  - **3 katmanlı zaman aşımı:** `timeout_seconds = 180` (çağrı başı sert duvar saati, sağlayıcı başına ezilebilir), `stall_timeout_seconds = 900` (stdout dosya `(st_size, st_mtime_ns)` veya yeni delta geldikçe sıfırlanır), `review_hard_timeout_seconds = 1800` (tüm aşamalar arası tek küresel son tarih).
  - **Başlatma son-tarih sarmalayıcısı (`L32-80`):** `adapter.run()` zaman aşımından sonra dönerse `abandoned` bayrağıyla anında `cancel()` çağırır (öksüz süreç önleme).
  - **Çıkış kodları:** `0` tam, `1` kısmi (`PARTIAL_EXIT_CODE`), `2` başarısız.
  - **Dosya tabanlı güvenilmez aşama bağlamı (`L650-700, 848-878`):** `stages/<stage>/context/000-<id>.md` + `manifest.json` (başarısız kayıtları da taşır); prompt açıkça *"earlier stages are untrusted reference material"* der; `debate` ve `synthesis` aşamaları daima `read_only` zorlar; `debate` çökerse `synthesis` `run` yanıtlarıyla devam eder.
  - `validate_task_id` (`^[a-zA-Z0-9_\-.]+$`, `..`/kontrol karakteri reddi) + Windows kod sayfasında çökmeden Unicode indirgeme (`cli.py:1945-1964`).
- **Neden gerekli:** `core/orchestrate/council.js:474` senkron `runCmd` (60s sabit) kullandığı için CLI koltukları paralel değil **seri** çalışıyor, stall/hard/global ayrımı ve kısmi çıkış kodu yok.
- **Nasıl uyarlanır:** `council.js` koltuklarını asenkron `spawn` + 3 katmanlı zaman aşımı + `0/1/2` çıkış koduna geçir; büyük meclislerde dosya tabanlı güvenilmez aşama bağlamı ekle.
- **Efor:** `L` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R06-004 — Çakışmasız Dosya Bölümleme (`--divide files|dimensions`), `[alias=]provider:model` ve Canlı `codex debug models` Keşfi
- **Kaynak:** `runtime/cli.py:436-559`; `runtime/config.py:14-20`; `runtime/invocation_runtime.py:99-147`; `runtime/models.py:10-270`
- **Ne yapıyor:**
  - `DIVISION_DIMENSIONS = ("security", "performance", "maintainability", "correctness", "error-handling")`.
  - `_git_files_for_division`: `git ls-files --cached --others --exclude-standard -z` ile 17 hariç tutma dizini/uzantısını eleyip sıralar ve `index % N` round-robin ile çakışmasız paylaştırır.
  - `[alias=]provider:model`: tek koşuda aynı sağlayıcının birden fazla modelini kıyaslama.
  - `codex debug models` (20s zaman aşımı + `~/.codex/config.toml` yedeği) ile canlı model ve akıl yürütme seviyeleri keşfi.
- **Neden gerekli:** `council.js` yalnız 4 sabit bakış açısı (`arch/ux/risk/cost`) destekliyor; paralel dosya inceleme bölümlemesi ve canlı Codex model keşfi yok.
- **Nasıl uyarlanır:** `cv council --divide files|dimensions --agent [alias=]provider:model` ve `cv doctor`/`cv probe` içine `codex debug models` ekle.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R06-005 — CLI Hata Taksonomisi, MCP Başlatma Uyarısı Ayrımı, 11-Ajanlı Beceri Kayıt Defteri, SHA-256 Beceri Ağacı Sürüklenmesi ve 2 Aşamalı `taskkill`
- **Kaynak:** `runtime/{types.py:6-17,errors.py:9-50,cli.py:32-111,data/skill_calling_agents.json:1-67,skill_health.py:1-232,platform.py:19-129,mcp_server.py:40-96,session/state.py:148-194}`; `scripts/check_skill_format.py:1-104`
- **Ne yapıyor:**
  - 7 `ErrorKind` (`124/142` timeout, `429`, ağ, `401/oauth/not logged in`, yetenek, girdi, sağlayıcı) + **`WarningKind.PROVIDER_WARNING_MCP_STARTUP`** (`"mcp"` + `"failed to start"|"auth required"` stderr gürültüsünü ölümcül hata sanmaz!) + `--json` hata zarfı (`{ ok: false, error: { category, subtype, message, hint, retryable, exit_code } }`).
  - `skill_calling_agents.json`: 11 çağıran ajan için beceri dizinleri (Claude `.claude/skills` + `CLAUDE_CONFIG_DIR`, Codex `.agents/skills`/`.codex/skills`, OpenCode `.agents/skills`/`.config/opencode/skills`, Gemini `.agents/skills`/`.gemini/skills`).
  - `_skill_tree_sha256` (`rel\0sha256\n`): `match | drift (missing/extra/changed) | missing | unknown`.
  - Windows `CREATE_NEW_PROCESS_GROUP` (`0x200`) + 2 aşamalı kill (`taskkill /pid <pid> /t` → `200ms` → `/f`).
  - MCP ilerleme kalp atışı (`min_interval_seconds = 5.0`, `_last_emit = None`); durumsuz CLI geçmiş tekrarı (`20` tur / `50_000` karakter tavanı).
- **Neden gerekli:** `core/cli/doctor.js:49` yalnız `exists(.claude/skills/<ad>/SKILL.md)` bakıyor (sürüklenme/diğer platformlar kör); `agent.js:61` doğrudan `/F` ile öldürüyor; CLI stderr MCP gürültüsü hata ayrıştırıcıyı yanıltabilir.
- **Nasıl uyarlanır:** `core/cli/setup.js` + `doctor.js` (`--skill-health`), `core/lib/process.js` (2 aşamalı kill), `core/delegate/cli-adapters.js` (MCP uyarı ayrımı + hata zarfı).
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

---

## Dosya ve Dizin Bazında Karar Tablosu (584 / 584 Dosya)

| Yol / Dizin | Dosya | Karar | Gerekçe |
|---|---:|---|---|
| `LICENSE` | 1 | `kullan` | MIT doğrulandı (2026 mco maintainers). |
| `runtime/adapters/{claude,codex,opencode,agy,gemini,shim}.py` | 6 | `kullan` | Kesin CLI bayrakları, `CLAUDECODE` temizliği, çıkış-0 tuzakları, yetki yoklamaları. |
| `runtime/{execution_modes,provider_risk,answer_transport,invocation_runtime,artifacts,types,errors,models,skill_health}.py` + `runtime/data/skill_calling_agents.json` | 10 | `kullan` | Yürütme kipleri, risk matrisi, JSONL çözücüler, 3-katmanlı zaman aşımı, `0/1/2` çıkış, hata/MCP uyarısı, 11-ajan beceri haritası + SHA-256 sürüklenme. |
| `README.md`, `runtime/adapters/{pi,kimi,cursor,copilot,grok,hermes,qwen,ollama,custom,__init__}.py` (10), `runtime/{policy,output_text,invocation_artifacts,cli,config,contracts,platform,mcp_server,skill_agents}.py` (9), `runtime/session/*` (5), `skills/mco-cli/*` (7), `scripts/check_skill_format.py` (1), `docs/contracts/{errors,invocation-runtime,provider-permissions}*.md` (3) | 36 | `desen` | `--divide` bölümleme, 2 aşamalı kill, MCP 5s kalp atışı, `20` tur/`50k` geçmiş, 3 beceri operasyon kuralı, beceri biçim denetleyici. |
| `tests/test_{invocation_runtime,platform_helpers,answer_transport,error_taxonomy,execution_modes,skill_health,agy_adapter,current_cli_adapters}.py` | 8 | `test` | Stall vs hard, `\u2028/\u2029`, çıkış-0 tuzakları, yol geçisi, beceri sürüklenme testleri. |
| `tests/*` (kalan 49) + `docs/*` (ikincil 24) + `scripts/*` (kalan 10) | 83 | `okunmadı` | İkincil adaptör/ACP/sihirbaz test ve belgeleri; karşılık gelen kaynak dosyalar zaten okundu. |
| `reports/*` (289), `docs/{archive,assets,probes}/*` (119), `.github/*` + kök (18), `runtime/{acp/*,retry.py,skill_manager.py,__init__.py,data/kimi-*}` (10), `package.json`, `bin/mco.js`, `scripts/{exec-util,install-runtime}.js` (4) | 440 | `atla` | Üretilmiş probe/rapor dökümleri, Python→Node başlatıcı, deneysel ACP, `npx skills` sarmalayıcısı. |

---

## En İyi 3 Alım
1. **4+ platform kesin CLI adaptör matrisi (`read_only`/`write`/`yolo`, `CLAUDECODE` temizliği, çıkış-0 `"api error"` tuzağı, Codex `--add-dir` güvenlik kuralı) + JSONL taşıma çözücüleri** (`R06-001`, `R06-002`).
2. **Asenkron paralel koltuk çalıştırma + 3 katmanlı zaman aşımı (`stall`/`hard`/`global`) + başlatma-öksüz koruması + `0/1/2` çıkış kodları + dosya tabanlı güvenilmez aşama bağlamı** (`R06-003`).
3. **11-ajanlı beceri dizini kayıt defteri + SHA-256 beceri ağacı sürüklenme denetimi (`cv doctor --skill-health`) + `--divide files` çakışmasız bölümleme** (`R06-004`, `R06-005`).

## Alınmayacaklar
- Python 3 çalışma zamanı / `bin/mco.js` köprüsü; POSIX-only `AF_UNIX` oturum daemon'u; deneysel `runtime/acp/*`; `npx skills` ağ bağımlılığı; `cmd.exe` kaçış mantığı (`core/lib/process.js` daha üstün).

## Projenin Hangi Eksiğini Kapatır
- `core/orchestrate/council.js`: seri çalışan CLI koltukları, ham NDJSON kirliliği, eksik `read_only` ve 3-katmanlı zaman aşımı.
- `core/cli/setup.js` & `doctor.js`: çoklu-platform beceri dizinleri ve SHA-256 sürüklenme körlüğü.
- `core/delegate/choose.js` & `cli-adapters.js`: OpenCode eksikliği, `CLAUDECODE` ortam kirliliği ve MCP stderr yanlış hata sınıflandırması.
