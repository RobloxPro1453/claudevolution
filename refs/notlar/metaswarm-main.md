# R05 — `metaswarm-main` İnceleme Notu

- **Depo:** `Dave Sifry / metaswarm` `v0.16.0` (`refs/metaswarm-main`)
- **Lisans:** **MIT** (`LICENSE:1-21`, Copyright © 2026 Dave Sifry). Kod, desen ve beceriler atıfla doğrudan uyarlanabilir.
- **Kapsam:** **416 / 416 dosya** (`lib/`, `cli/`, `hooks/`, `bin/`, `scripts/`, `evals/reviewer-rubric/`, `guides/delivery-scope.md`, `rubrics/adversarial-review-rubric.md`, `commands/{self-reflect,prime}.md`, `skills/{handoff,brainstorming-extension}`, `.beads/knowledge/gotchas.jsonl`, `.coverage-thresholds.json`, eklenti manifestleri dosya bazında; senkron kopyalar/belgeler/bash testleri dizin bazında değerlendirildi).
- **Mevcut temel:** `core/autonomy/knowledge.js:1-40` metaswarm'ın `knowledge/*.jsonl` şemasını, `core/delegate/verify.js:1,140-148` ise ikili PASS/FAIL + `protects`/`evidence`/`blocker` alanlarını zaten uyarlamış. Aşağıdakiler kalan somut boşluklardır.

---

## Bulgular

### R05-001 — Deterministik İnceleme-Yineleme Durum Makinesi (`lib/review-rule.js`, `C1–C4` Clarify Sinyalleri, `CAP=10`)
- **Kaynak:** `lib/review-rule.js:1-261`; `guides/delivery-scope.md:42-150`; `tests/lib/review-rule.test.mjs`
- **Ne yapıyor:**
  - `CAP = 10` tur tavanı; 7 öncelikli karar kuralı: `1: pass` (0 engelleyici) → `2: clarify` (`C1–C4` sinyali) → `3: cap` (`round >= 10` → escalate) → `4: recurring-or-disputed` → `5: overengineering-check` → `6: iterate-fixed-or-multi` → `7: iterate`.
  - 4 deterministik Clarify sinyali (`L132-198`):
    - **`C1`:** `needs_user: yes` veya doğrulanmamış varsayım (`origin === 'assumption' && !confirmed`), kalıcı anahtar `${canonicalTheme}:${assumption||'needs_user'}` ile onaylanmadıkça.
    - **`C2`:** Son 3 turda yakınsamama (`a <= b && b <= c`) VEYA çoklu incelemeci ayrışması (biri 0'a inerken diğerinin engelleyici sayısı artıyor).
    - **`C3`:** Aynı turda `>= 2` engelleyicide `fix_induced: yes` (düzeltme yeni bozulma üretiyor).
    - **`C4`:** Aynı `canonicalTheme` `>= 3` turda tekrarlıyor.
  - 6+4 Bulgu Sözleşmesi (`title, description, severity, protects, evidence, blocker` + `theme, needs_user, origin, assumption`); geçersiz şema/döngüsel `mergedInto` için `ReviewHistoryError` (çıkış 2).
- **Neden gerekli:** `core/delegate/verify.js` ve `core/orchestrate/council.js` çok turlu inceleme yakınsaması/ayrışması/düzeltme-kaynaklı regresyonu deterministik ölçmüyor; döngü boşa dönebilir.
- **Nasıl uyarlanır:** 261 satırlık sıfır bağımlılıklı `lib/review-rule.js` doğrudan `core/orchestrate/review-rule.js` olarak port edilip birim testleriyle (`tests/review-rule.test.js`) `verify.js`/`council.js`'ye bağlanır.
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R05-002 — Bütçe Tavanlı `SessionStart` + `PreCompact` Kancası (`KB_MAX_RULES=10`, `KB_MAX_BYTES=2048`)
- **Kaynak:** `hooks/hooks.json:1-28`; `hooks/session-start.sh:8-25,64-126,180-253`
- **Ne yapıyor:**
  - `SessionStart` (`matcher: "startup|resume|clear|compact"`) ve `PreCompact` (`matcher: ""`) kancaları `{ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext } }` döndürür.
  - `.beads/knowledge/*.jsonl` içinden `(fact + " " + recommendation)` metninde `/(^|[^A-Za-z0-9_])(NEVER|ALWAYS|MUST)([^A-Za-z0-9_]|$)/` geçen en kritik en fazla **`10` kuralı** ve **`2048` baytı** (UTF-8 güvenli kesme) enjekte eder; kalan kayıt sayısı için işaretçi ekler.
  - Eksik zorunlu dosyaları kullanıcı düzenlemesini ezmeden kendi kendine onarır (self-heal).
- **Neden gerekli:** `core/lib/hooks.js:12-15` şu an **yalnızca `PreToolUse` ve `PostToolUse`** (`cv guard`) kaydediyor; oturum açılışında ve sıkışma (`PreCompact`) öncesinde kritik `.evrim/knowledge.jsonl` kurallarını otomatik geri enjekte eden kanca yok.
- **Nasıl uyarlanır:** `core/autonomy/memory.js` + `core/cli/` içine `cv prime --hook` (İngilizce `NEVER|ALWAYS|MUST` + Türkçe `ASLA|HER ZAMAN|MUTLAKA`, 10 kural / 2048 bayt tavanlı) ekle; `core/lib/hooks.js:wantGroups()` içine `SessionStart` + `PreCompact` kaydet.
- **Efor:** `S` | **Platformlar:** `claude` (yerel kanca), `codex`/`antigravity`/`opencode` (`cv prime --must` CLI/beceri).

### R05-003 — Hibrit Kod + Kalibreli Ucuz-Model LLM Hakem Değerlendirme Koşumu (`evals/reviewer-rubric/`)
- **Kaynak:** `evals/reviewer-rubric/{score.js:1-226,calibrate.js:1-72,run.sh:1-73}`; `.beads/knowledge/gotchas.jsonl:32`
- **Ne yapıyor:**
  - `JUDGE = { budgetUsd: 0.25, attempts: 2, timeoutSec: 120 }`, `JUDGE_PARALLEL = 6`.
  - İki katmanlı notlama: (1) deterministik **kod kontrolleri** (`stream-json` `tool_use` olaylarından `spawned`, `readRubric` [`Read`/`Grep`/`Bash` segment ayrıştırma], `receipt`); (2) **anlamsal ucuz-model hakem** (`haiku`, `--tools "" --json-schema`) ekili her kusur için `{ reported: boolean, quote: string }` döner.
  - `calibrate.js` hakemi elle etiketlenmiş `calibration/replies.json` üzerinde koşup tam uyum oranını raporlar.
- **Neden gerekli:** `core/bench/` regex'e dayalı ya da ikili test yapıyor; kalibreli anlamsal hakem ve araç-çağrı uyum ölçümü (`readRubric`/`receipt`) yok.
- **Nasıl uyarlanır:** `core/bench/judge.js` ekle (`score.js` + `calibrate.js` mantığı) ve `cv bench --live` + beceri regresyon testlerine bağla.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R05-004 — Alt Ajan Transcript ve Kapı Tur-Sayısı (`--gates`) Analizcisi (`bin/metaswarm-usage`)
- **Kaynak:** `bin/metaswarm-usage:1-369` (sıfır bağımlılıklı Node CLI)
- **Ne yapıyor:** `~/.claude/projects/<proje>/<oturum>/subagents/*.jsonl` + `.meta.json` tarar; `msg.id` son-kayıt kazanır tekilleştirmesiyle `(ajan, model)` kovalarına böler; `ROLE_PHASES`/`KEYWORD_PHASES` ile faz sınıflar; `--gates` (`--gap-minutes 5`) inceleme kapılarını turlara kümeleyip `firstRoundPass`, `twoRounds`, `threePlusRounds`, `avgRounds`, `maxRounds` çıkarır.
- **Neden gerekli:** `core/metrics/usage.js` ve `blocks.js` alt ajan tüketimini rol×model kırılımında ve kapıların kaç turda geçtiğini ölçmüyor.
- **Nasıl uyarlanır:** `core/metrics/usage.js` (veya `subagents.js`) içine `subagentReport({ gates, gapMinutes: 5 })` ekle, `cv usage --subagents --gates` ile aç.
- **Efor:** `S` | **Platformlar:** `claude` (diğerlerine genişletilebilir).

### R05-005 — Oturum Düzeltme/Keşif Madencisi, Yanlış Anlama Yakalama ve Varsayım Defteri
- **Kaynak:** `scripts/beads-fetch-conversation-history.ts:69-83,122-173`; `commands/self-reflect.md:51-88,146-191`; `skills/brainstorming-extension/SKILL.md:22-59`
- **Ne yapıyor:**
  - 5 tetikleyici kalıp grubu (`CORRECTION`, `DISAGREEMENT`, `CLARIFICATION`, `DISCOVERY`, `DECISION`) ile oturum transcript'lerinden örtük kullanıcı düzeltmelerini madencilik yapar.
  - **Varsayım Defteri:** `Assumptions (unconfirmed)` vs `Confirmed` (tek kelimelik onay kuralı) + 4 yerleşik yaygın yanlış anlama + `misunderstanding` etiketli proje hafıza sorgusu.
- **Neden gerekli:** `cv distill` (`damit`) şu an yalnız açıkça yazılmış `cv lesson` satırlarına bakıyor; oturumdaki örtük kullanıcı düzeltmelerini otomatik yakalamıyor.
- **Nasıl uyarlanır:** İngilizce + Türkçe düzeltme/keşif kalıplarıyla `core/autonomy/mine.js` ekle ve `cv distill`'e bağla; Varsayım Defteri kuralını `skills/{tr,en}/calis/SKILL.md`'ye ekle.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R05-006 — Çoklu-Platform Kurulum (`~/.agents/skills`, OpenCode), SHA-256 Sürüklenme Koruması ve Kapsam Eşiği Sözleşmesi
- **Kaynak:** `lib/sync-resources.js:129-169,274-387`; `bin/metaswarm-agents.sh:131-226`; `cli/metaswarm.js:55-174`; `.coverage-thresholds.json:1-16`; `.beads/knowledge/gotchas.jsonl:28-32`
- **Ne yapıyor:**
  - Codex için `~/.agents/skills/` standardı; `<!-- generated-by: ... sha256:<hash> -->` damgasıyla elle düzenlenmiş dosyayı ezmeme (`is_hand_edited`); LF+boşluk normalizasyonlu SHA-256 sürüklenme ve öksüz komut denetimi.
  - `.coverage-thresholds.json`: `{ thresholds: { lines, branches, functions, statements }, enforcement: { command, blockPRCreation, blockTaskCompletion } }`.
  - 4 ampirik ajan-prompt dersi (`gotchas.jsonl:28-32`): (1) YAML `triggers` host tarafından zorlanmaz, yönlendirme talimat dosyasında olmalı; (2) "şu persona dosyasını oku" işaretçisi görev prompt'una yenilir (0/3); (3) rubriği özetlemek tam rubriğin okunmasını engeller (0/3); (4) LLM çıktısını ince regex ile değil kalibreli JSON hakemle notla.
- **Neden gerekli:** `core/cli/setup.js` `opencode` ve `~/.agents/skills` hedeflerini kurmuyor; `init.js` SHA-256 elle-düzenleme kontrolü yapmıyor; `.evrim/config.json`'da kapsam eşiği yok.
- **Nasıl uyarlanır:** `setup.js`'ye `opencode` + `~/.agents/skills`, `init.js`/`doctor.js`'ye SHA-256 damga denetimi, `config.json`/`verify.js`'ye isteğe bağlı `coverage` kapısı, `evolution/universal/DERSLER.md`'ye 4 ampirik ders.
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

---

## Dosya ve Dizin Bazında Karar Tablosu (416 / 416 Dosya)

| Yol / Dizin | Dosya | Karar | Gerekçe |
|---|---:|---|---|
| `LICENSE` | 1 | `kullan` | MIT doğrulandı (2026 Dave Sifry). |
| `lib/review-rule.js`, `guides/delivery-scope.md` | 2 | `kullan` | Saf JS deterministik inceleme durum makinesi (`C1–C4`, `CAP=10`, 6+4 bulgu sözleşmesi). |
| `hooks/{hooks.json,session-start.sh}` | 2 | `kullan` | `SessionStart` + `PreCompact` `KB_MAX_RULES=10`/`2048B` `NEVER|ALWAYS|MUST` enjeksiyonu. |
| `bin/metaswarm-usage` | 1 | `kullan` | Sıfır bağımlılıklı Node alt ajan + `--gates` tur-sayısı analizcisi. |
| `scripts/beads-fetch-conversation-history.ts` | 1 | `kullan` | Oturum düzeltme/keşif regex madencisi (`cv distill`). |
| `evals/reviewer-rubric/{score.js,calibrate.js,run.sh}` | 3 | `kullan` | Hibrit kod + kalibreli JSON-şema LLM hakemi (`core/bench/judge.js`). |
| `rubrics/adversarial-review-rubric.md`, `commands/{self-reflect,prime}.md`, `skills/{handoff,brainstorming-extension}/SKILL.md`, `.beads/knowledge/gotchas.jsonl` | 6 | `kullan` | İkili doğrulama, yanlış anlama yakalama, Varsayım Defteri, `handoff` becerisi, 4 ampirik ajan dersi. |
| `.coverage-thresholds.json`, `package.json`, `gemini-extension.json`, `.{agents,claude-plugin,codex-plugin,codex}/*`, `lib/{platform-detect,sync-resources,setup-mandatory-files.sh}`, `cli/metaswarm.js`, `bin/metaswarm-agents.sh`, `templates/{models.yaml,pre-push,coverage-thresholds.json}`, `skills/start/references/{platform-adaptation,opencode-tools}.md`, `knowledge/*` (8), `.beads/knowledge/*` (4) | 29 | `desen` | Kapsam eşiği, SHA-256 damga/sürüklenme, `~/.agents/skills`, rol bazlı model yükseltme (`after_failures: 2 -> opus`). |
| `evals/reviewer-rubric/*` (kalan 45: 14 senaryo + kalibrasyon) + `tests/lib/{review-rule,eval-score,metaswarm-usage}.test.mjs` (3) + `tests/**` (kalan 85) | 133 | `test` | `review-rule`, `score`, `usage` birim testleri doğrudan port edilir; kalanlar bash testleri & fixture'lar. |
| `guides/*` (kalan 7), `rubrics/*` (kalan 9), `skills/*/SKILL.md` (kalan 12 — `visual-review` aday), `agents/*.md` (23), `templates/*` (kalan 20), `docs/*` (12), kök docs (11), `.github/workflows/ci.yml` (1) | 95 | `okunmadı`/`atla` | Başlık/frontmatter tarandı; 23 persona çok ağır, belgeler/şablonlar metaswarm/BEADS'e özgü. |
| `.cursor-plugin/`, `.opencode/` (2 boş yer tutucu), `.claude/commands/*` (13 ayna), `lib/{render-ci,require-ci-check}.sh` (2), `bin/*.sh` (4), `scripts/beads-fetch-pr-comments.ts` (1), `commands/*` (kalan 27), `skills/external-tools/adapters/*.sh` (3), `skills/**` senkron kopyalar (90) | 142 | `atla` | Boş yer tutucular, bash/`jq`/CodeRabbit bağımlı betikler ve `sync-resources.js` ile kopyalanmış 90 ayna dosya. |

---

## En İyi 3 Alım
1. **Deterministik inceleme-yineleme durum makinesi (`lib/review-rule.js`: `C1–C4` Clarify + `CAP=10`)** (`R05-001`).
2. **Bütçe tavanlı `SessionStart` + `PreCompact` `MUST-FOLLOW` kancası (`10` kural / `2048` bayt)** (`R05-002`).
3. **Hibrit kod + kalibreli ucuz-model LLM hakem koşumu (`evals/reviewer-rubric/{score,calibrate}.js`) + `bin/metaswarm-usage` (`--gates`)** (`R05-003`, `R05-004`).

## Alınmayacaklar
- 23 ajan personası (`agents/*.md`, ~250KB bağlam şişkinliği).
- Bash/`jq`/`perl` çalışma zamanı betikleri (`bin/*.sh`, `lib/*.sh` — Windows'ta kırılır).
- BEADS (`bd`) ve CodeRabbit/Greptile bot ayrıştırıcıları; `skills/` içindeki 90 senkron kopya; boş `.opencode/` yer tutucusu.

## Projenin Hangi Eksiğini Kapatır
- `core/orchestrate/council.js` & `core/delegate/verify.js`: çok turlu incelemede yakınsama/ayrışma/düzeltme-regresyonu tespiti.
- `core/lib/hooks.js`: eksik `SessionStart` ve `PreCompact` hafıza enjeksiyonu.
- `core/bench/`: kalibreli anlamsal hakem ve araç-çağrı uyum ölçümü.
- `core/metrics/usage.js` & `cv distill`: alt ajan rol×model / `--gates` analizi ve oturum düzeltme madenciliği.
