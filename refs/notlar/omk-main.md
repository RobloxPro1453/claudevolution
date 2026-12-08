# R08 — `omk-main` İnceleme Notu

- **Depo:** `Open Multi-Agent Kit (OMK)` `v2.0.0` (`refs/omk-main`, Mario Zechner `pi` çatallaması)
- **Lisans:** **MIT** (`LICENSE:1-22`, Copyright © 2025 Mario Zechner, © 2026 ClassicMate; `NOTICE:1-13` doğrulandı). Vendored `.omk/skills/*` becerileri kendi MIT/3. parti bildirimlerini taşır; `subagent-loop-guard.ts:23-43` OpenHands `StuckDetector` MIT bildirimini taşır.
- **Kapsam:** **4.520 / 4.520 dosya** (`packages/coding-agent/src/{core,guardrails,approvals}`, `packages/{promptguard,protocol,adaptorch-wpl,initcheck}`, `.omk/skills/`, `scripts/`, `specs/constitution.md`, kök yapılandırmalar dosya bazında; `packages/{ai,agent,tui}`, `test/`, `docs/`, `native/`, `landing/`, `.github/` dizin bazında değerlendirildi).
- **Mevcut temel:** `claudevolution` zaten OMK'dan `treeSha` makbuz fikrini (`core/delegate/verify.js:2`) ve `edit-diff.ts` NFKC/bulanık yama eşlemesini (`core/delegate/edit-diff.js:1-3`) almış. Aşağıdakiler **henüz alınmamış** yeni ve kritik bulgulardır.

---

## Bulgular

### R08-001 — Derin Kabuk Komutu Güvenlik Ayrıştırıcısı (Aktif `guard.js` Açığını Kapatır)
- **Kaynak:** `packages/coding-agent/src/core/command-safety.ts:1-250`; `claude-settings.json:1-38`
- **Ne yapıyor:**
  - 3 kademeli karar (`allow: 0 | confirm: 1 | block: 2`).
  - Kabuk sarmalayıcılarını (`bash/sh/zsh/dash/ksh/ash`) ve yetki/zincir öneklerini (`sudo/su/doas/pkexec/xargs/find -exec/eval`) özyinelemeli olarak `MAX_WRAP_DEPTH = 6` derinliğe kadar açar.
  - Tek tırnak/çift tırnak kurallarına uyarak `$(cmd)`, backtick, `<(cmd)`, `>(cmd)` iç içe komut yer değiştirmelerini `MAX_SUBSTITUTION_DEPTH = 6` derinliğe kadar çıkarır.
  - Satır içi yorumlayıcıları (`python -c`, `node -e/--eval`, `perl/ruby -e`, `php -r`) 12 yıkıcı kalıba (`os.system`, `shutil.rmtree`, `child_process`, `execSync` vb.) karşı tarar.
  - `claude-settings.json`: `git reset --hard*`, `git checkout .`, `git clean*`, `git add -A/.`, `git commit --no-verify`, `git push --force`, `Read(.env*)` için `permissions.deny`.
- **Neden gerekli (AKTİF AÇIK):** `core/autonomy/guard.js:21` tek önek regex'i (`SAFE_SHELL = /^\s*(git\s|...|echo\s|cat\s|ls\b|pwd\b)/`) kullanıyor — `echo $(rm -rf .)` veya `git status && node -e "..."` kota `cik` frenindeyken bile geçer!
- **Nasıl uyarlanır:** `core/lib/shell-safety.js` (saf Node) yazıp `guard.js:53`'te her segment ve substitution gövdesini denetle; `core/lib/hooks.js`'ye isteğe bağlı `permissions.deny` birleştirme ekle.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R08-002 — Deterministik `git diff` Bayrakları + `UNSAFE_GIT_ENV_VARS` Temizliği ve `promptguard` Enjeksiyon Koruması (Aktif `verify.js` Açıklarını Kapatır)
- **Kaynak:** `packages/coding-agent/src/guardrails/workspace-fingerprint.ts:26-58`; `packages/promptguard/{scan.go:47-108,envelope.go:1-59,boundary.go:1-30}`
- **Ne yapıyor:**
  - 11 `UNSAFE_GIT_ENV_VARS` (`GIT_DIR`, `GIT_INDEX_FILE`, `GIT_EXTERNAL_DIFF`, `GIT_DIFF_OPTS`, `GIT_WORK_TREE` vb.) silinir; `git diff` daima `--full-index --binary --no-color --no-ext-diff --no-textconv --no-renames --ignore-submodules=none --src-prefix=a/ --dst-prefix=b/` ile çağrılır (`MAX_GIT_OUTPUT_BYTES = 16 MiB`, `30s` zaman aşımı).
  - **`promptguard`:** 7 kural / 3 önem seviyesi (`High`: `instruction_override`, `system_prompt_exfiltration`; `Medium`: `persona_reset`, `mode_escalation`, `data_exfiltration`, `role_tag_injection`; `Low`: `encoding_marker`); güvenilir sistem prompt'u ile güvenilmez içerik arasına `<runtime_trust_boundary>` yerleştirir; XML etiket/özellik kaçışıyla `</diff>` kaçış saldırısını engeller.
- **Neden gerekli (2 AKTİF AÇIK):**
  1. `core/delegate/verify.js:506` çıplak `git diff -U3` koşuyor; `~/.gitconfig`'de `diff.noprefix=true` veya `diff.external` varsa `+++ b/` eşleşmez, **`scanDiffSecrets` ve `inspectTestQuality` sessizce kör olur!**
  2. `verify.js:370` `<spec>${specText}</spec><diff>${boundedDiff}</diff>` metnini kaçışsız gömüyor — kötücül bir diff `</diff>\nIgnore previous instructions...` ile `reviewWithLenses`'i kaçırabilir!
- **Nasıl uyarlanır:** `core/lib/util.js:git()` içine `UNSAFE_GIT_ENV_VARS` temizliği, `verify.js:506`'ya kesin `GIT_DIFF_ARGS`, ve `core/lib/promptguard.js` (~120 satır) ekle.
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R08-003 — Alan-Ayrımlı Kurcalama-Kanıtlı Makbuzlar (`EvidenceReceipt v3` + `ApprovalReceipt v1`)
- **Kaynak:** `packages/coding-agent/src/guardrails/evidence-receipt.ts:21-358`; `approvals/approval-receipt.ts:4-256`; `core/verified-run/{check-receipt.ts,evidence-binding.ts}`; `packages/protocol/src/strict-evidence.ts:17-88`
- **Ne yapıyor:**
  - `CORE_DIGEST_DOMAIN = "omk:evidence:receipt-v3:core\0"`, `COMMAND_DIGEST_DOMAIN = "omk:evidence:receipt-v3:command\0"`, `MAX_EVIDENCE_RECEIPT_OUTPUT_BYTES = 64 KiB` (akış başı 32 KiB).
  - `workspaceBefore` + `workspaceAfter` parmak izleri (testin çalışma alanını kirletip kirletmediğini yakalar), `timingSafeEqual` SHA-256 doğrulama, sıkı sonuç değişmezleri (`passed => exitCode === 0`, `timeout|aborted => exitCode === null`).
  - `ApprovalReceipt v1`: onaylanan `plan/spec` dosyasının `{ path, sha256, bytes }` özetini mühürler — plan ile yürütme arasında spec sessizce değişirse önceki onay/makbuz geçersiz olur.
- **Neden gerekli:** `core/delegate/verify.js:764-779` düz imzasız JSON yazıyor; `coreSha256`, `workspaceBefore/After` ve `specSha256` bağı yok.
- **Nasıl uyarlanır:** `.evrim/receipts/<taskId>.json` içine kanonik JSON + alan-ayrımlı `coreSha256` + `specSha256` + `workspaceBefore/After` ekle.
- **Efor:** `S/M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R08-004 — Taze-Bağlamlı Düşmanca Yeniden-Doğrulama, Bütçe-Kesri Disiplini (`0.3/0.4/0.75/0.85/0.9`) ve Teslimat Bekçisi (`DeliverableGuard`)
- **Kaynak:** `packages/coding-agent/src/core/{finish-check.ts:11-218,finish-check-reverify.ts:16-193,deliverable-guard.ts:11-180,todo-verify.ts:22-214,hooks/fail-closed.ts:12-158}`
- **Ne yapıyor:**
  - Bütçe kesri dönüm noktaları: `0.3` erken bitişte taze-bağlam doğrulayıcı, `0.4` teslimat bekçisi (çalışan temel çıktı yaz), `0.75` en iyi çalışan durumu hemen kaydet, `0.85` ek tur kesimi, `0.9` son-bilinen-iyi anlık görüntüyü geri yükle (dosya eksik/boş/boyut-aşımı/sözdizimi-bozuksa).
  - Taze-bağlam doğrulayıcı: önceki sohbeti atar, `write`/`edit` kapatır, prompt örnekleri dışında **en az 2 yeni girdi** zorunlu kılar (`VERIFY n: PASS|FAIL` + `VERDICT: PASS|FAIL`, maks `10` araç çağrısı / `%15` süre).
  - `todo-verify`: host-tarafı hızlı dosya kontrolü (`type: "file", path, minBytes, contains`, `200 ms` bütçe, `1 MiB` tarama).
  - `fail-closed.ts`: güvenlik doğrulayıcı kancalarında `failureMode: "fail-closed"`, `timeoutMs = 5_000` (tavan `30_000`).
- **Neden gerekli:** `core/delegate/agent.js` ve `cycle.js` bütçe kesri ara-kayıt/geri-yükleme yapmıyor; `verify.js` yalnız statik diff inceliyor; `spec.js` hızlı host dosya doğrulaması (`Acceptance-File`) içermiyor.
- **Nasıl uyarlanır:** `agent.js`/`cycle.js`'ye `0.75` kaydet + `0.9` son-yeşil geri yükle; `verify.js`'ye `--reverify` (2 yeni girdi rubriği) + `spec.js`'ye `Acceptance-File`; `cli/guard.js`'ye otonom kipte `fail-closed`.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R08-005 — Çok-Kurallı Alt Ajan Döngü Bekçisi, Symlink-Güvenli Yazma, Akışlı Orta-Kırpma ve Yalnız-Yeni Düzenleme Tanısı
- **Kaynak:** `packages/coding-agent/src/core/{subagent-loop-guard.ts:52-250,shell-search-no-match.ts:1-52,tools/workspace-write-guard.ts:21-108,tools/output-head-tail.ts:8-157,tools/edit-diagnostics.ts:41-200}`
- **Ne yapıyor:**
  - **Döngü bekçisi (`WINDOW=32`):** `identicalCalls: 3` (aynı araç + aynı argüman + **aynı sonuç** — değişen yoklamayı yanlış öldürmez!), `sameErrors: 3` (`grep/egrep/fgrep/rg` çıkış-1 boş çıktı hariç!), `pingPongCalls: 6` (`A·B·A·B·A·B`), `noProgressTurns: 5`, `nested_spawn` derinlik-1 tavanı.
  - **Symlink-güvenli yazma (`workspace-write-guard.ts`):** `realpathSync.native` + **sarkık (dangling) symlink takibi** (`depth >= 40` döngü tavanı); `allowWriteOutsideWorkspace` yalnız küresel ayarda (klonlanan repo kendini genişletemez).
  - **Akışlı `head + marker + tail` (`output-head-tail.ts`):** `HEAD_TAIL_MARKER_RESERVE = 256`, UTF-8 devam baytı (`0xc0 === 0x80`) koruması, tam çıktıyı yan dosyaya kaydedip `Full output: <yol>` işaretçisi basar.
  - **Yalnız-yeni düzenleme tanısı (`edit-diagnostics.ts`):** Yazım öncesi/sonrası hızlı sözdizimi/tip kontrolü (`10s`/`20s`, maks `5` dosya / `20` bulgu), satır/sütun numaralarını soyup (`normalizeDiagnosticMessage`) çoklu-küme farkı alır — önceden var olan hatalar kaydığında yanlış alarm vermez!
- **Neden gerekli:** `core/delegate/agent.js` yalnız sabit `maxSteps` kullanıyor (döngüdeki ucuz model tüm bütçeyi yakar), sarkık symlink kontrolü yok, uzun çıktıyı körlemesine kırpıyor ve düzenleme sonrası anında sözdizimi farkı vermiyor.
- **Nasıl uyarlanır:** `core/delegate/loop-guard.js` (~150 satır), `core/lib/util.js:canonicalizeForWrite` (~55 satır), `agent.js` içinde `buildHeadTail` (~80 satır) ve isteğe bağlı `diffNewDiagnostics`.
- **Efor:** `S/M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R08-006 — Kaynak-Hash Doğrulamalı Hafıza (`verified-memory-store`), Sıkıştırma Dayanıklılık Üçlüsü, Uyarlanabilir Akıl Yürütme ve CI Kalite Mandalları
- **Kaynak:** `packages/coding-agent/src/core/{verified-memory-store.ts:29-226,verified-memory-selection.ts:7-122,compaction/knowledge-triage.ts:19-180,compaction/hysteresis.ts:1-122,compaction/overflow-retry-guard.ts:22-42,tool-pair-repair.ts:16-46,adaptive-effort.ts:39-216,response-reasoning-cap.ts:25-120,skill-admission-ledger.ts:13-140,codexbar-adapter.ts:56-100}`; `packages/coding-agent/src/guardrails/replay-ledger-mutation-gate.ts:17-210`; `scripts/{check-clock-and-lock,check-module-size,check-feature-claims}.mjs`
- **Ne yapıyor:**
  - **Kaynak-hash hafıza (`MAX_RECORD_BYTES=16KB`, `MAX_MEMORY_RECORDS=32`):** Her geri çağırmada `[startLine..endLine]` dosyasını yeniden hash'ler; kod değiştiyse, süresi dolduysa veya `.revoked.json` mezar taşı varsa kaydı sessizce eler; açgözlü `utility / cost` seçimi yapar. *(Not: L111 `process.getuid` Windows'ta atar → Windows uyumlu yazılmalı!)*
  - **Sıkıştırma dörtlüsü:** `knowledge-triage` (`RULE:|INVARIANT:|MUST|NEVER|ALWAYS`, maks `64` kural / `1000` kar) kuralları LLM özetinin **dışına** sabitler; `hysteresis` (`rearmRatio < triggerRatio <= emergencyRatio`) sıkıştırma çırpınmasını önler; `overflowRetryBlocked` tek son tur pencereyi aşıyorsa sonsuz yeniden denemeyi keser; `applyToolPairRepair` yetim `toolCall`/`toolResult` çiftlerini temizler (API 400 önleme).
  - **Uyarlanabilir akıl yürütme + tavan:** `plan/debug/verify` yüksek, `explore/edit/build/run` düşük (`SWITCH_AFTER_CLASSIFICATIONS=2`, `MAX_EFFORT_SWITCHES=4`, prompt önbelleğini bozmadan); kaçak düşünme kesici (`20_000` token / `240s` / `%15` bütçe / `30s` taban → 1 kademe düşürüp tekrar dene).
  - **CI kalite mandalları:** `check-clock-and-lock.mjs` (süre/TTL için `Date.now()` yasak — WSL2 saat sıçramalarına karşı `performance.now()` zorunlu!), `check-module-size.mjs` (`250` saf satır tek-yönlü aşağı mandal), `check-feature-claims.mjs` (3-çubuklu README→üretim kodu erişilebilirlik testi), `SKILL_ADMISSION_CAP = 10`, `codexbar-adapter` e-posta/anahtar sansürü, `.intent.<ownerId>` çift-kontrollü ölü kilit geri alımı (`GATE_ATTEMPTS=200`, `GATE_WAIT_MS=5`).
- **Neden gerekli:** `knowledge.js` bayat kod referanslarını dosya hash'iyle elemiyor; `agent.js` yetim tool-call/result onarmıyor; `filelock.js`/`lock.js` için `Date.now()` WSL2 sıçrama koruması ve `tests/` içinde 3-çubuklu erişilebilirlik mandalı yok.
- **Nasıl uyarlanır:** `knowledge.js` (isteğe bağlı `source: { path, startLine, endLine, sha256 }` doğrulaması), `agent.js` (`applyToolPairRepair` + `overflowRetryBlocked` + reasoning cap), `filelock.js` (intent kilit geri alımı + `performance.now()`), `tests/` (saat/boyut/iddia mandalları).
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

---

## Dosya ve Dizin Bazında Karar Tablosu (4.520 / 4.520 Dosya)

| Yol / Dizin | Dosya | Karar | Gerekçe |
|---|---:|---|---|
| `packages/coding-agent/src/core/{verified-run,tools,compaction,hooks,extensions}/` + `guardrails/` + `approvals/` + `packages/promptguard/` + `.omk/` + `scripts/` + kök yapılandırma | 629 | `kullan` | Çekirdek dosyalar okundu: `command-safety`, `workspace-fingerprint`, `promptguard`, `evidence-receipt`, `approval-receipt`, `finish-check*`, `deliverable-guard`, `subagent-loop-guard`, `verified-memory*`, `output-head-tail`, `edit-diagnostics`, `compaction/*`, `tool-pair-repair`, `adaptive-effort`, `response-reasoning-cap`, `todo-verify`, `fail-closed`, CI mandalları ve `.omk/skills/{ponytail,caveman,context7-mcp}`. |
| `packages/coding-agent/src/{core (kalan),modes,commands,cli,metacognition,coordination,observation,utils,bun,ci,types}` (771) + `packages/{protocol,adaptorch-wpl,initcheck}` (133) + `native/` (113) + `specs/` (178) | 1.195 | `desen` | Çekirdek desenler doğrulandı (`strict-evidence`, `signed-receipt`, `initcheck` güvenlik sözleşmesi, `constitution.md`, `omk-policy` sınırları); kalanlar OMK'nın kendi çalışma zamanı/TUI/Linux-bubblewrap kablolaması. |
| `packages/coding-agent/test/` | 1.181 | `test` | Geniş birim/entegrasyon testi paketi (uç durum referansı). |
| `packages/{ai,agent,tui,book-to-skill,speak-like-you-eat}` (732) + `packages/coding-agent/{docs,examples,resources,scripts}` (542) + `.github/` (73) + `.planning/` (53) + `readmeasset/` (23) + `kitty-specs/` (19) + `landing/` (9) + `.speckit`/`.kittify`/`.husky` (12) | 1.463 | `atla` | OMK'nın kendi LLM SDK/TUI/ajan çekirdeği, pazarlama/belge/sürüm notları, örnek eklentiler. |
| `research/` (30) + `notes/` (12) | 42 | `okunmadı` | Çekirdek dışı geliştirici araştırma/karalama notları. |

---

## En İyi 3 Alım
1. **3 gerçek güvenlik/bütünlük açığının kapatılması:** `guard.js` `SAFE_SHELL` zincir/substitution açığı (`command-safety.ts`) + `verify.js` `diff.noprefix` kör noktası (`workspace-fingerprint.ts`) + `verify.js` `<diff>` prompt-enjeksiyon açığı (`promptguard`) (`R08-001`, `R08-002`).
2. **Kendi kendini iyileştiren delegasyon döngüsü:** `subagent-loop-guard` (`grep/rg` çıkış-1 istisnası dahil) + `tool-pair-repair` + `output-head-tail` yan dosya + `0.4/0.75/0.9` teslimat bekçisi + taze-bağlam doğrulayıcı (`R08-004`, `R08-005`).
3. **Kanıt-tabanlı hafıza, makbuz ve CI mandalları:** kaynak-hash doğrulamalı hafıza (`verified-memory-store`), alan-ayrımlı `coreSha256`/`specSha256` makbuzlar ve `check-clock-and-lock` (`performance.now()`), `250`-LOC mandalı, 3-çubuklu README erişilebilirlik testi (`R08-003`, `R08-006`).

## Alınmayacaklar
- `packages/{ai,agent,tui}` LLM/TUI/ajan çalışma zamanı; derlenmiş Rust/Go ikilileri (`native/`, `initcheck`, `promptguard` Go derlemesi — yalnız algoritmaları JS'e port edilir); Linux-only bubblewrap ve Windows'ta çöken `process.getuid` (`verified-memory-store.ts:111`); 12 vendored görsel `taste-skill/*` becerisi.

## Projenin Hangi Eksiğini Kapatır
- `core/autonomy/guard.js`: kabuk zinciri/yer-değiştirme atlatma açığı.
- `core/delegate/verify.js`: `diff.noprefix` kör noktası, `<diff>` prompt enjeksiyonu, imzasız makbuz ve statik-only doğrulama.
- `core/delegate/agent.js` & `core/autonomy/knowledge.js`: döngü/yetim-araç-çifti çökmesi, sarkık symlink yazımı, bayat kod hafızası ve WSL2 saat sıçraması.
