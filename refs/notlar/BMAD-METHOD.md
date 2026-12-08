# R43 İnceleme Notu: `BMAD-METHOD`

- **Kaynak:** `refs/yenirefs/BMAD-METHOD` (1.182 dosya)
- **Lisans:** `MIT` (`LICENSE:1-24`, Copyright (c) 2025 BMad Code, LLC; "This project incorporates contributions from the open source community.") — **Kod + Desen (atıfla)**
- **Akıllı Ofis Rolü:** `yetenekler/` için sıfır-LLM beceri doğrulayıcı (SKILL-01..08 + PATH/SEQ/TPL), deterministik ön-geçiş metrikleri (`prepass`) ve oturum sonu "stop gate"; ayrıca hedef-odaklı prompt yazım kanonu (`canon.md`).

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `tools/validate_skills.py` | 1.095 | SKILL.md + tüm `.md/.yaml/.yml` için kural kodlu, önem dereceli doğrulayıcı | **kullan (MIT)** |
| `skills/toolsmith/bmad-toolsmith/scripts/prepass.py` | 434 | Beceri klasörü -> tek JSON: token, uzun paragraf, tekrar, `shape_hint` | **kullan (MIT)** |
| `tools/hooks/checks/stop_gate.py` | 288 | Stop kancası: 10 sn duvar bütçesi, üç durumlu diff-hash önbelleği, bloklayıcı/uyarı ayrımı | **kullan (MIT)** |
| `tools/hooks/checks/pre_tool.py` | 861 | Kabuk komutu güvenlik ayrıştırıcısı (tree-sitter + shlex yedeği) | **kullan (MIT)** |
| `tools/quality.py` | 75 | CI ile aynı sırada tüm kontroller (pre-commit → help freshness → docs-site) | **kullan (MIT)** |
| `skills/toolsmith/bmad-toolsmith/canon.md` | 99 | "Hedefi yaz, rotayı yazma" prompt kalite kanonu; 9 test | **kullan (MIT)** |
| `tools/ticket-tree-rules.md`, `tools/ticket-tree-rules.md` tüketicileri | — | Bilet ağacı kuralları; bu incelemede açılmadı | **atla (sonraki tur)** |
| `skills/**` (binlerce SKILL.md), `evals/**` | — | Üretilen beceriler ve değerlendirmeleri; mekanizma değil içerik | **atla (içerik)** |
| `.claude/`, `.agents/`, `.codex/`, `.cursor/` | — | Dogfood edilmiş kurulumlar (`tools/dogfood.py` ile yenilenir) | **atla (türev)** |
| `docs-site/` | — | Astro belge sitesi; `tools/quality.py` içinde adı geçiyor ama açılmadı | **atla (kapsam dışı)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Kural kodlu beceri doğrulayıcı (`validate_skills.py:399-695`):**
   - `SKILL-01` SKILL.md var; `SKILL-02` frontmatter `name`; `SKILL-03` `description`; `SKILL-04` ad formatı; `SKILL-05` ad = dizin adı; `SKILL-06` açıklama kalitesi; `SKILL-07` gövde var; `SKILL-08` frontmatter geçerli YAML eşlemesi.
   - `NAME_REGEX = ^(?:bmad|bmad-[a-z0-9]+(?:-[a-z0-9]+)*)$`; modül kaydı için `RECORD_NAME_REGEX = ^bmod-[a-z0-9]+(?:-[a-z0-9]+)*$`.
   - `description` > 1024 karakter → `SKILL-06` (MEDIUM); `Use when`/`Use if` yoksa → `SKILL-06`; `disable-model-invocation: true` veya `deprecated` ile başlayan açıklama bu tetik kuralından muaf.
   - Ek kurallar: `PATH-02` `installed_path` yasak; `PATH-06` `uv run scripts/...` yerine `{skill-root}`; `PATH-07` `{project-root}` argümanı çift tırnaklı olmalı; `SEQ-02` zaman tahmini yasak (AI hızı değişken); `TPL-01` şablon dosyasında render-zamanı ifadesi yasak.
   - `SEVERITY_ORDER = {CRITICAL:0, HIGH:1, MEDIUM:2, LOW:3}`; her bulgu `code`, `title`, `severity`, `file`, `detail`, `remediation`, opsiyonel `line` taşır.

2. **Deterministik ön-geçiş metrikleri (`prepass.py:12-54, 75-93, 131-149, 187-250`):**
   - `shape_hint` ilk eşleşen: `memory-agent` (`_bmad/memory` veya `scripts/wake.py`/`init-sanctum.py`), `rendered-agent`, `rendered-skill`, `agent`, `single-skill-module`, `multi-skill-module`, `script-utility` (scripts/ var ve SKILL.md < 60 satır), `plain-skill`, `unknown`.
   - Token sayımı `tiktoken`; herhangi bir dosya sayılamazsa `fallback = karakter / 4`. "Token sayıları raporlanır, yargılanmaz."
   - Uzun paragraf: `LONG_PARAGRAPH_WORDS = 120`, `LONG_SENTENCE_WORDS = 60`, yoğunluk `DENSE_WORDS = 80` + `DENSE_SENTENCES = 6` (noktalı virgül de cümle ayırır). Başlık, tablo, kod çiti ve frontmatter atlanır.
   - Tekrar: `REPEAT_MIN_WORDS = 8`, `REPEAT_SIMILARITY = 0.85`; 3-gram ters indeksi + union-find; 50'den fazla üyeli 3-gram "stok kalıp" sayılıp atlanır; aynı dosyadaki eşleşmeler raporlanmaz.
   - `customize_findings`: `unknown-token`, `unread-key`, `entry-without-id`, `boolean-toggle`, `agent-missing-field`, `menu-item-target`.

3. **Üç durumlu stop gate (`tools/hooks/checks/stop_gate.py:1-288`):**
   - Sabitler: `_STOP_WALL_BUDGET_SECS = 10.0`, `_MAX_EXTRA_UNTRACKED_HASH_FILES = 64`, `_MAX_HASH_FILE_BYTES = 256 * 1024`.
   - Atlama: `event.stop_hook_active` (yerel döngü kırıcı), `is_subagent`, `termination_reason in _NON_NORMAL_REASONS` (`USER_CANCELED`, `ERROR`, `MAX_INVOCATIONS`, `MAX_TOKEN_BUDGET_EXCEEDED`, ...).
   - Oturum düzenlemeleri + baseline farkı birleştirilir (kabukla yapılan düzenlemeleri de yakalar); `_bmad/custom/` yalnız hâlâ var olan/dosya farkı olan girdilerle sayılır.
   - `_compute_tree_hash`: `git status --porcelain -z` + `diff --cached` + `diff` + kapsamdaki her dosyanın `size:mtime_ns:sha256` özeti; 16 hex karakter.
   - Üç önbellek: `last_passed_hash`, `last_blocked_hash`, `last_incomplete_hash`. Aynı hash ise hiçbir kontrol yeniden çalışmaz. "Pass" yalnız **tüm** uygulanabilir kontroller tamamlandıysa yazılır; eksikler `last_incomplete_hash`e yazılır (her turda yeniden timeout olmasın).
   - Bloklayıcılar: `_bmad/custom` TOML şema, dosya G/Ç hijyeni, vendored `frontmatter.py` bayt senkronu, `ruff check` (format değil), `validate_skills.py --strict`. Uyarılar: help tazeliği, prepass/evals hatırlatması, docs değişikliği.
   - Her alt kontrol `_remaining(cap)` ile 10 sn'lik ortak deadline'dan pay alır (ruff 8, skills 8, freshness 6).

4. **Kabuk komutu güvenliği (`tools/hooks/checks/pre_tool.py:34-60, 317-322`):**
   - `_SHLEX_SEPARATORS = {&&, ||, ;, |, &, \n}`, `_SHELL_WRAPPERS = {then, do, else, elif, !, time, command, exec, nohup, sudo}`, `_SUBSHELL_EXES = {bash, sh, zsh, dash, ksh}`.
   - `parse_shell_commands` önce tree-sitter, olmazsa `_tokenize_shlex` yedeği.
   - `_BLOCKED_BMAD_EXACT = {"_bmad/config.toml"}`, `_BLOCKED_BMAD_PREFIXES = ("_bmad/scripts/", "_bmad/_rendered/")`, `_BLOCKED_BMAD_MODULE_SCRIPTS_RE = ^_bmad/[^/]+/scripts/`.
   - `_check_git_commit`: `core.hooksPath` geçersiz kılma, `--no-verify`/`-n`, `main`e doğrudan commit → `action="block"` ve gerekçe metni.
   - Not: aynı mekanizma `HASAT.jsonl` içinde `deep-shell-command-safety-parser` anahtarıyla zaten kayıtlı; bu depo onu **güçlendiriyor** (matcher/`gh pr` genişletmesi).

5. **Hedef-odaklı prompt kanonu (`canon.md:1-80`):**
   - Prompt beş şeyi tutar: **stance** (kim), **outcome** (ne var olmalı), **consumer** (konuşmayı görmemiş kim kullanacak), **bar** (neyin doğru olması gerek), **non-inferables** (persona, kurum bilgisi, bağlantı, sonucu olan kurallar).
   - Dokuz test: (1) yetenekli model zaten yapar mı, (2) tek cümleyle başla, (3) apaçık olmayan hedefin "neden"ini koru, (4) hedef olarak yaşayanı yaz, (5) yalnız gerçek sıralamayı numarala, (6) boyuta değil ilgiye göre böl, (7) her adımı modelin kontrol edebileceği koşulla kapat, (8) örneği yalnız şekli düzeltiyorsa tut, (9) paragraf başına tek konu.
   - `ALL-CAPS MUST/ALWAYS/NEVER` = "semptomu yamalayan" yasak; kuralın önlediği hatayı bir kez yaz.
   - Açıklama = tetik: 5-8 kelime özet + `Use when the user says '...'`; `1024` karakter tavan, hedef değil; gövdede "ne zaman" anlatılmaz.

6. **Tek komutla CI paritesi (`tools/quality.py:1-75`):**
   - Sıra: `pre-commit run --all-files --show-diff-on-failure` → `check_help_freshness.py --base-ref origin/dev --working-tree` (yalnız `origin/dev` yerelde varsa) → `docs-site` için `lint, format:check, build, validate-sidebar, test`.
   - İlk hata `quality: failed at: ...` ile döner; çıktı adımları `$ (in docs-site) komut` başlığıyla basılır. Windows'ta `shutil.which` ile `npm.cmd` çözülür.

## 3. Hasat Kimlikleri
- `R43-001`..`R43-006` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-065` (`skill-prepass-metrics`), `BA-066` (`outcome-driven-prompt`), `BA-067` (`skill-validator-gate`), `BA-068` (`stop-gate-trichotomy`)
