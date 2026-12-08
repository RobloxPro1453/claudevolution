# R12 — `persona-main` İnceleme Notu

- **Depo:** `nwverse/persona` (`refs/persona-main`)
- **Lisans:** **MIT** (`LICENSE:1-21`, Copyright © 2026 nwverse; `THIRD_PARTY_NOTICES.md` Apache-2.0/MIT/BSD/MPL/OFL doğrulandı).
- **Kapsam:** **39.084 / 39.084 dosya** (`integrations/` 376, `docs/integrations/` + `docs/protocol/` + `docs/assistant/`, `schema/wire/` 32, `spec/README.md`, `skills/`, `.claude/`, `.agents/`, `server/internal/{closeout,modelretry,approval,quota,supervise,resourcequeue,taskworkspace,memguard,node/assistant_context}` çekirdekleri derinlemesine; `web/` 7.030, `android/` 4.886, `apple/` 3.818, `harmony/` 1.979, `desktop/` 143, `server/` kalanı, `scripts/` dizin bazında değerlendirildi).
- **Özet Mimari:** Claude Code, Codex, OpenCode ve Antigravity CLI'yi yöneten Go + çoklu-istemci SuperAgent platformu. `claudevolution` için en büyük hazine, **4 hedef platformun tamamında belgelenmemiş üretim tuzaklarını çözen çalışma-zamanı sözleşmeleri** ve **kapalı-kutu otonom fabrika protokolleridir**.

---

## Bulgular

### R12-001 — Antigravity CLI (`agy`) Üretim Sözleşmesi: ACP Stdio, `agy usage --json`, 24 KB Kural Bölme, Gemini Şema Temizleyici ve Bozuk-Medya Kancası
- **Kaynak:** `integrations/antigravity/{lib/acp.js:1-200,lib/policy.js,mcp-proxy.mjs:17-65,lib/media-guard.js}`; `docs/integrations/runtimes.md:704-1287`
- **Ne yapıyor:**
  - **ACP JSON-RPC 2.0 sürücüsü:** `agy acp --log-file <log>` (`initialize`, `authenticate`, `session/new|resume|load|prompt|cancel|set_model|set_mode`, `initTimeoutMs=60000`, `killGraceMs=3000`, `DEFAULT_MCP_PRELOAD_RETRY_LIMIT=2`, `15s` preload bütçesi) + **`agy usage --json` (`15s` zaman aşımı)**.
  - **Oturum başına izole kural enjeksiyonu (`policy.js`):** Repo `AGENTS.md`'sini kirletmeden `additionalDirectories` ile geçici dizin geçirir; `AGY_RULE_MAX_BYTES = 24000` sınırında `AGENTS.md` + `GEMINI.md` olarak (maks `48 KB`) satır sonundan böler, `O_NOFOLLOW` ile symlink reddeder, atomik `.tmp.<pid>.<rand>` yazar.
  - **Gemini 400 Şema Temizleyici & Araç Bütçesi (`mcp-proxy.mjs`):** `agyInputSchema` boş veya string olmayan `enum`'ları temizler (yoksa Gemini 400 atar!); araç bütçesi `AGENT_BUDGET=26000B`, `ASST_BUDGET=16000B`, `CATALOG_MAX_BYTES=8000B`; `agy` en büyük araçları önce düşürdüğü için meta-dağıtıcı en küçük tutulur.
  - **Bozuk-Medya Kancası (`media-guard.js`):** `PreToolUse` (`read_file`/`view_file`) PNG/JPEG/GIF/WebP EOF doğrulaması yapar — tek bir kesilmiş JPEG oturumdaki tüm sonraki turları `400 INVALID_MEDIA` ile zehirler!
  - **Soğuk-başlatma nezaket kapısı (`250ms` yoklama / `3000ms` varsayılan, maks `15s`), sürüm-başı `compatProbe`, hesap-değişimi damgası (`15s`).**
- **Neden gerekli:** `claudevolution`'da `agy acp` sürücüsü, `agy usage --json` okuyucusu, repo dışı izole kural enjeksiyonu, Gemini enum temizleyici ve kesilmiş görsel kancası yok.
- **Nasıl uyarlanır:** `core/runtime/agy-acp.js`, `core/metrics/usage.js` (`agy usage --json`), `core/lib/hooks.js` (isteğe bağlı `media-guard`), `core/cli/doctor.js` (`compatProbe`).
- **Efor:** `M` | **Platformlar:** `antigravity` (+ `media-guard` için `claude`).

### R12-002 — Claude `--plugin-dir`, Codex Windows 32.767-Char & `/goal` Bekçisi, OpenCode Süreç İzolasyonu ve `shell-gates.js`
- **Kaynak:** `docs/integrations/{claude-integration.md:10-121,1097-1225,codex.md:3-60,465-560,815-900,agent-goal.md:113-179,opencode.md:10-177}`; `integrations/runtime-sdk/lib/shell-gates.js:1-150`
- **Ne yapıyor:**
  - **Claude ≥ 2.1:** Birden fazla `--settings` birbirini ezer; `--plugin-dir <dir>` kullanıcı ayarlarıyla birleşir! `ExitPlanMode` `PreToolUse` değil `PermissionRequest` kullanır (`updatedPermissions: [{type:"setMode"}]`); `MessageDisplay` kancası `/bin/sh` (`20ms`) yerine exec-form (`12ms`) olmalı.
  - **Codex:** Windows'ta uzun prompt'ları asla ConPTY'ye yapıştırma — `0600` gizli dosya + `--` tek argv + `32_767` UTF-16 sınırı kontrolü! `codex_goal_guard`: `Status: blocked` veya 3 ardışık özdeş `not_done`'da otomatik `/goal pause`. `$CODEX_HOME/hooks.json` (`600s`, çıkış 2 reddeder).
  - **OpenCode kritik bulgu:** OpenCode aynı dizindeki aynı adlı MCP sunucularını süreç ömrü boyunca değiştirir → her izole şerit kendi **`opencode acp`** süreç ağacına sahip olmalı (`5 dk` boşta toplama, maks `8` işçi), `OPENCODE_CONFIG_CONTENT.instructions` tavanı `128 KiB`, salt-okunur `opencode.db` (`mode=ro`, `PRAGMA query_only`, `300ms` busy timeout).
  - **`shell-gates.js`:** Sıfır bağımlılıklı JS kabuk tokenizer/kapısı (`;`, `&&`, `||`, `|`, `$'...'`, `$()`, backtick, `sh -c`, `eval`).
- **Neden gerekli:** `core/lib/hooks.js` ve `core/delegate/` 4 platformun bu ince üretim tuzaklarını (Claude `--settings` ezmesi, Codex Windows ConPTY 32k sınırı, OpenCode MCP süreç çakışması) henüz ele almıyor.
- **Nasıl uyarlanır:** `core/lib/hooks.js` (`--plugin-dir` + exec-form), `core/delegate/cli-adapters.js` (Codex Windows 32k dosya-argv + OpenCode şerit-başı süreç), `core/autonomy/guard.js` (`codex_goal_guard` mantığı).
- **Efor:** `M` | **Platformlar:** `claude`, `codex`, `opencode`, `antigravity`.

### R12-003 — Yapısal `<closeout>` Sözleşmesi, Tek-Atımlık Stop Kancası ve Pozitif-Kanıtlı `modelretry` Sınıflandırıcı
- **Kaynak:** `server/internal/closeout/closeout.go:18-145`; `server/internal/modelretry/retry.go:12-172`; `docs/protocol/agent-states.md:59-91`
- **Ne yapıyor:**
  - **`<closeout status="done|not_done|blocked" merged="yes|no|n/a" deployed="yes|no|n/a">`:** `did:` (≤3 satır, 200 kar), `artifact:` (≤5, `pr|commit|branch|doc|build|url|file`), `delivery:`, `unblock:` (`user|agent|other`), `verified:`, `missing:`, `waiting:`, `next:` (≤180 rune). Stop kancası iş yapılmış ama `<closeout>` eksikse **en fazla 1 kez** `decision: block` döner (asla 2 kez üst üste bloklamaz); `WaitsOnNobody` nezaket kapanışlarında sahte "cevap bekliyor" durumunu bastırır.
  - **`modelretry` (172 satır, sıfır bağımlılık):** `Temporary(text)` için `!Permanent(text)` **VE** pozitif geçici kanıt zorunlu (`permanent`: `400,401,402,403,404,405,409,410,413,422,501,505`; `transient`: `408,429,500,502,503,504,520..524,529`); `MaxDelay = 30 dk`, taban `15s`, rate-limit `4x` çarpanı, doygun eşit-jitter `[ceil/2, ceil]`.
- **Neden gerekli:** `core/autonomy/cycle.js` ve `guard.js` serbest metinden tamamlanma çıkarıyor; `agent.js`/`recover.js` 400/bağlam-taşması gibi kalıcı hatalarda yeniden deneme fırtınasına girebilir.
- **Nasıl uyarlanır:** `TASK_PROMPT.txt` + `verify.js` + Stop kancasına `<closeout>` sözleşmesi; `core/lib/retry.js` (172 satır port).
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R12-004 — Önbellek-Koruyan Bölüm-Farklı Bağlam Enjeksiyonu, `PromptCacheTTL`, Tipli Fabrika Şemaları ve Ölü-Arka-Plan Bekçisi
- **Kaynak:** `server/internal/node/assistant_context.go:17-120`; `schema/wire/{prompt-cache,task-core,task-wait,criterion-evidence,plan-start,machine-handoff}.schema.json`; `docs/assistant/{agent-work.md:17-43,rulebooks.md:10-119,execution-pools.md:48-85}`; `.agents/skills`
- **Ne yapıyor:**
  - **Önbellek-koruyan bağlam (`assistant_context.go`):** Canlı durum **asla sistem prompt'una yazılmaz** (önek önbelleğini kırar!); kullanıcı mesajına `<context>` olarak `sectionKey` + `rowIDs` farkıyla (yalnız değişen/eklenen/silinen satırlar) eklenir. `PromptCacheTTL`: `five_minutes | one_hour | unreported` + `expires_at` + `rewrite_tokens`.
  - **Kapalı-enum fabrika şemaları:** `CoreTaskPhase` (`idle|working|waiting|needs_you|pending_review|done|cancelled`), `TaskWaitKind` (`user|external|dependency|date|agent|usage_limit|parked`), `CriterionArtifact` (değişmez `head_oid` vs canlı `observed_state` + `stale: bool`).
  - **Takılan arka plan komutu & `all_stopped` bekçisi:** `background_waiting` (`sleep`/`tail -f`) vs `background_stalled_since` (`10 dk` bilinen işçi / `3 dk` bilinmeyen süreç, 0 CPU + 0 çıktı) + `30 dk` tüm katılımcılar durdu parmak-izi bekçisi.
  - **Bayt-bayt `doctor --fix` + `.agents/skills -> ../.claude/skills` 1-satırlık sembolik bağ + eklemeli kural defteri (`priority >= 90` `12288B` özetinde asla kırpılmaz, `review_by`, `supersedes`) + 5-kademeli `execution-pools` yönlendirici (`4 dk` atomik kiralama).**
- **Neden gerekli:** `core/delegate/context.js` tam durum bloğunu her seferinde baştan enjekte ediyor; `livestatus.js` / makbuzlar kapalı-enum değil; `agent.js` sabit 10 dk kill yerine CPU/çıktı bazlı `3m/10m` takılma tespiti yapmıyor; `DERSLER.md`'de öncelik-sabitleme (`>=90` kırpılmaz) yok.
- **Nasıl uyarlanır:** `core/delegate/context.js` (`sectionKey/rowIDs` farkı), `core/autonomy/{livestatus,watch,knowledge}.js` (`CoreTaskPhase`, `3m/10m/30m` bekçi, `priority>=90`), `core/cli/{doctor,init,setup}.js` (bayt-bayt `--fix` + `.agents/skills` bağı).
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

---

## Dosya ve Dizin Bazında Karar Tablosu (39.084 / 39.084 Dosya)

| Yol / Dizin | Dosya | Karar | Gerekçe |
|---|---:|---|---|
| `integrations/` (376: `antigravity`, `claude-code-plugin`, `opencode`, `runtime-sdk` derin okundu) + `.agents/skills` (1) + `.claude/` (14: tüm beceriler okundu) | 391 | `kullan` | 4-platform üretim adaptörleri (`agy acp`, 24KB kural bölme, `agyInputSchema`, `media-guard`, `--plugin-dir`, `opencode acp`, `shell-gates.js`), `.agents/skills` bağı ve `main-verify-fix-loop` / `pr-review-merge-loop` becerileri. |
| `docs/` (639: `integrations/*`, `protocol/agent-states`, `assistant/{agent-work,rulebooks,execution-pools}` okundu) + `schema/` (585: `schema/wire/` 32 okundu) + `spec/` (370: `README.md` okundu) + kök (13: `LICENSE`, `THIRD_PARTY_NOTICES.md`, `DESIGN.md`, `config.example.json` okundu) | 1.607 | `desen` | 4-platform sürüm-sabitli çalışma zamanı sözleşmeleri, kapalı-enum fabrika şemaları, eklemeli kural defteri, çapraz-istemci fixture mimarisi. |
| `server/` (`closeout`, `modelretry`, `approval`, `quota`, `supervise`, `resourcequeue`, `taskworkspace`, `memguard`, `node/assistant_context` derin okundu; kalan 181 Go paketi dizin bazında) | 17.631 | `desen`/`okunmadı` | Çekirdek Go orkestrasyon/dayanıklılık modülleri çıkarıldı; kalanı Postgres Hub / çoklu-makine daemon / toplantı / ses. |
| `web/` (7.030), `android/` (4.886), `apple/` (3.818), `harmony/` (1.979), `sdk/` (248), `desktop/` (143), `native/` (124), `site/` (39), `browser-extension/` (37), `.github/` (32), `deploy/` (15), `skills/persona-spacepro` (1), `scripts/` (1.103 — `check_bundle_privacy.py` & `pr_watch.py` not edildi) | 19.455 | `atla` | Çoklu-istemci tüketici süper-uygulaması (React/Kotlin/Swift/ArkTS/Electron/VR) ve Postgres Hub altyapısı; sıfır-bağımlılıklı CLI fabrika kapsamı dışında. |

---

## En İyi 3 Alım
1. **4-Platform üretim çalışma zamanı zırhı:** `agy acp` + `agy usage --json` + 24KB `additionalDirectories` + `agyInputSchema` + `media-guard` + Claude `--plugin-dir` + Codex Windows 32k argv/`/goal` bekçisi + OpenCode şerit-başı süreç izolasyonu (`R12-001`, `R12-002`).
2. **Yapısal `<closeout>` + tek-atım Stop kancası + pozitif-kanıtlı `modelretry` + `3m/10m/30m` takılma bekçisi** (`R12-003`, `R12-004`).
3. **Önbellek-koruyan `sectionKey/rowIDs` bağlam farkı + `PromptCacheTTL` + bayt-bayt `doctor --fix` + `.agents/skills` bağı + `main-verify-fix-loop` / `pr-review-merge-loop` becerileri** (`R12-004`).

## Alınmayacaklar
- React/Android/iOS/Harmony/Electron/VR tüketici istemcileri (~18.000 dosya); Postgres Hub + çoklu-makine daemon topolojisi; 546 dosyalık çoklu-dil uzantı kod üreticisi; tüketici asistanı özellikleri (sağlık, toplantı tutanağı, sesli arama).

## Projenin Hangi Eksiğini Kapatır
- `core/runtime/` & `core/metrics/usage.js`: Antigravity ACP sürücüsü, `agy usage --json`, Gemini 400 enum koruması, bozuk-JPEG koruması ve Codex Windows 32k güvenli başlatma.
- `core/autonomy/cycle.js` & `core/delegate/context.js`: yapısal `<closeout>`, önbellek-kırmayan bölüm-farkı bağlamı ve `3m/10m/30m` takılma tespiti.
- `core/cli/doctor.js` & `setup.js`: bayt-bayt sürüklenme `--fix` ve `.agents/skills` birleşik beceri bağı.
