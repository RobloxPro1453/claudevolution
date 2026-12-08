# R87 İnceleme Notu: `claude-code-hooks-mastery`

- **Kaynak:** `refs/yenirefs/claude-code-hooks-mastery` (124 dosya — Claude Code kanca/ajan/komut koleksiyonu; `.claude/hooks/*.py` 14 kanca + `validators/` 4 + `status_lines/` 9 + `output-styles/` 8 + `agents/` 20 + `commands/` 15)
- **Lisans:** **`NO_ROOT_LICENSE`** — kökte `LICENSE`/`LICENSE.*` **yok**; tüm ağaçta `LICENSE*` araması **0 sonuç** döndü. Ayrıca `CLAUDE.md` **0 bayt**. → **YALNIZ DESEN.** Kod kopyalanmaz; yalnız kavramsal kanca/mimari deseni tarif edilir.
- **Akıllı Ofis Rolü:** Kanca protokolünün uçtan uca referansı: **çıkış kodu 2 = çağrıyı engelle**, **Stop kancası = teslim doğrulama kapısı**, **`disallowedTools` ile yapısal salt-okunur doğrulayıcı ajan**, **ajan başına `hooks:` ön-yüzü**. `ofis/` `yetenekler/` ve `core/autonomy/gates.js` için en zengin kanca örneği.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `.claude/settings.json` | 168 | **15 kanca olayının** (PreToolUse, PostToolUse, Notification, Stop, SubagentStop, UserPromptSubmit, PreCompact, SessionStart, SessionEnd, PermissionRequest, PostToolUseFailure, SubagentStart, Setup, statusLine) tam bağlanması | **desen (NO_ROOT_LICENSE)** |
| `.claude/hooks/pre_tool_use.py` | 139 | `.env` erişimi + tehlikeli `rm` engelleme; `sys.exit(2)` ile **çağrı bloğu** | **desen (NO_ROOT_LICENSE)** |
| `.claude/hooks/stop.py` | 232 | Tur sonu kaydı, `--chat` ile transcript→`chat.json`, TTS duyurusu (ElevenLabs > OpenAI > pyttsx3) | **desen (NO_ROOT_LICENSE)** |
| `.claude/hooks/pre_compact.py` | 126 | Sıkıştırma öncesi transcript yedeği (`trigger` + zaman damgalı ad) | **desen (NO_ROOT_LICENSE)** |
| `.claude/hooks/session_start.py` | 213 | `hookSpecificOutput.additionalContext` ile oturum başı bağlam enjeksiyonu | **desen (NO_ROOT_LICENSE)** |
| `.claude/hooks/user_prompt_submit.py` | 192 | Prompt kaydı, oturum JSON'u, `--name-agent` tek-kelime ad üretimi | **desen (NO_ROOT_LICENSE)** |
| `.claude/hooks/validators/validate_file_contains.py` | 338 | Dosya-tabanlı teslim doğrulaması: git-untracked ∪ son 5 dk değişen, zorunlu metinler | **desen (NO_ROOT_LICENSE)** |
| `.claude/hooks/validators/{validate_new_file,ruff_validator,ty_validator}.py` | 102–231 | Yeni dosya / lint / tip doğrulayıcıları | **desen (NO_ROOT_LICENSE)** |
| `.claude/agents/team/{builder,validator}.md` | 60 / 58 | Builder+validator takımı; validator `disallowedTools: Write, Edit, NotebookEdit` | **desen (NO_ROOT_LICENSE)** |
| `.claude/agents/{meta-agent,work-completion-summary,llm-ai-agents-and-eng-research}.md` | 44–92 | Meta-ajan, özet ajanı, araştırma ajanı | **atla** — yalnız adları doğrulandı |
| `.claude/status_lines/status_line*.py` (9 sürüm) | 121–201 | Durum çubuğu denemeleri (v2–v9) | **atla** — açılmadı |
| `.claude/output-styles/*.md` (8) | 19–174 | Çıktı biçimleri | **atla** |
| `.claude/commands/*.md` (~15) | 3–370 | Slash komutları (`plan_w_team` 370, `plan` 123) | **atla** — açılmadı |
| `ai_docs/`, `apps/`, `specs/`, `images/` | — | Doküman, uygulama, şartname | **atla** |

*(124 dosyanın tamamı okunmadı; kanca protokolü + takım doğrulama + bağlam enjeksiyonu alanlarından örneklendi. `status_lines/`, `output-styles/`, `commands/` alanları `doğrulanamadı`.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Kanca Çıkış Kodu Sözleşmesi: 2 = Engelle (`pre_tool_use.py:84-136`):**
   - `except json.JSONDecodeError: sys.exit(0)` ve `except Exception: sys.exit(0)` — **fail-open** (`:131-136`).
   - Engel: `print("BLOCKED: ...", file=sys.stderr)` + `sys.exit(2)` — yorum: "Exit code 2 blocks tool call and shows error to Claude" (`:94-96`, `:104-105`).
   - Girdi: `json.load(sys.stdin)` → `tool_name`, `tool_input` (`:87-90`).
   - Kayıt: her çağrı `logs/pre_tool_use.json` dizisine **eklenir**; bozuk JSON varsa liste sıfırdan başlar (`:113-127`).
   - Değer: `ofis/` kancalarında "engelle" sinyalinin **stderr + çıkış kodu 2** ile taşınması; ayrıca fail-open'ın tehlikesi (bkz. §3).

2. **Tehlikeli `rm` Tespiti: İki Aşamalı (`pre_tool_use.py:11-52`):**
   - Normalizasyon: `' '.join(command.lower().split())` (`:17`) — fazla boşluk/farklı büyük-küçük harf atlatılamaz.
   - Pattern 1: `rm` + **herhangi bir sırada** `r` ve `f` bayrakları — 6 varyant (`-rf`, `-fr`, `-Rf`, `--recursive --force`, `--force --recursive`, `-r ... -f`, `-f ... -r`) (`:20-27`).
   - Pattern 2: **yalnızca** `rm ... -r` varsa hedef yol kontrolü: `/`, `/*`, `~`, `~/`, `$HOME`, `..`, `*`, `.` (`:35-50`).
   - Yani `rm -rf build` engellenmez (hedef güvenli), ama `rm -rf /` engellenir — **iki eksenli** karar.
   - Değer: R02/R30'daki `deep-shell-command-safety-parser` kaydını tamamlayan ucuz ön-filtre; `ofis/` Bash kancasında ilk kapı.

3. **`.env` Koruması ve `.env.sample` İstisnası (`pre_tool_use.py:54-82`):**
   - Dosya araçları (`Read/Edit/MultiEdit/Write`): `'.env' in file_path and not file_path.endswith('.env.sample')` (`:60-63`).
   - Bash: `\b\.env\b(?!\.sample)` negatif ileri-bakışı ile `cat`/`echo >`/`touch`/`cp`/`mv` desenleri (`:69-76`).
   - Değer: "şablon serbest, gerçek sır yasak" kuralının hem dosya hem kabuk yolunda uygulanması.

4. **15 Olayın Tek Yerden Bağlanması (`settings.json:24-167`):**
   - Olaylar: `PreToolUse`, `PostToolUse`, `Notification`, `Stop`, `SubagentStop`, `UserPromptSubmit`, `PreCompact`, `SessionStart`, `SessionEnd`, `PermissionRequest`, `PostToolUseFailure`, `SubagentStart`, `Setup` (+ `statusLine` `:19-23`).
   - `UserPromptSubmit` bloğunda **`matcher` yok** (`:80-89`), diğerlerinde `"matcher": ""` — yani alan opsiyonel.
   - Her komut `uv run $CLAUDE_PROJECT_DIR/.claude/hooks/<ad>.py` — **`$CLAUDE_PROJECT_DIR`** ile mutlak yol bağımlılığı kırılmış (`:31`).
   - `Stop` → `stop.py --chat`, `Notification`/`SubagentStop` → `--notify`, `UserPromptSubmit` → `--log-only --store-last-prompt --name-agent`, `PermissionRequest` → `--log-only` (`:53,64,75,85,129`).
   - `permissions.allow` listesi: `Bash(mkdir:*)`, `Bash(uv:*)`, `Bash(find:*)`, `Read` yerine `Write`/`Edit` doğrudan (`:3-16`); `deny` boş (`:17`).
   - Değer: `ofis/` 4 motorda kanca matrisini **tek manifest** olarak tutmak; `$PROJECT_DIR` değişkeni Windows'ta da taşınabilirlik sağlar.

5. **PEP 723 Satır-İçi Bağımlılık (`pre_tool_use.py:1-4`, `stop.py:1-7`):**
   - `#!/usr/bin/env -S uv run --script` + `# /// script` / `# requires-python = ">=3.8"` (ve gerektiğinde `# dependencies = ["python-dotenv"]`) / `# ///`.
   - Yani kanca **kendi bağımlılığını taşır**; kurulum adımı yok. `dotenv` opsiyonel: `try: from dotenv import load_dotenv / except ImportError: pass` (`stop.py:18-22`).
   - Değer: `ofis/` kancalarında "kurulumsuz çalışır" ilkesi; Windows'ta `uv` yoksa Node karşılığı gerekir.

6. **Yapısal Salt-Okunur Doğrulayıcı Ajan (`agents/team/validator.md:1-58`):**
   - Ön-yüz: `model: opus`, **`disallowedTools: Write, Edit, NotebookEdit`** (`:4-5`).
   - Gövde: "You are a read-only validation agent... You inspect, analyze, and report - you do NOT modify anything" (`:13`); "You CANNOT modify files - you are read-only" (`:20`).
   - Çıktı şablonu sabit: `**Status**: ✅ PASS | ❌ FAIL`, `Checks Performed`, `Files Inspected`, `Commands Run`, `Summary`, `Issues Found` (`:36-58`).
   - Değer: "salt-okunur" iddiasını **prompt'ta değil araç listesinde** zorlamak — `ofis/` doğrulayıcı alt-ajanları için birebir. R40'ın `subagent: true` yaklaşımını tamamlar.

7. **Ajan Başına Kanca Ön-Yüzü (`agents/team/builder.md:6-16`):**
   - Builder ön-yüzünde: `hooks: PostToolUse: - matcher: "Write|Edit"` → `ruff_validator.py` **ve** `ty_validator.py` (`:6-16`).
   - Yani yazma aracından **hemen sonra**, sadece bu ajan için lint + tip denetimi koşar.
   - Builder talimatı: "You are assigned ONE task", "Do NOT spawn other agents", "Stay focused on the single task. Do not expand scope" (`:26-32`).
   - Değer: kanca kapsamını **ajan düzeyine** indirmek; global `settings.json`'ı şişirmeden rol-özel doğrulama.

8. **Teslim Doğrulama Kapısı: `validate_file_contains` (`validators/validate_file_contains.py:52-199`):**
   - Varsayılanlar: `DEFAULT_DIRECTORY = "specs"`, `DEFAULT_EXTENSION = ".md"`, **`DEFAULT_MAX_AGE_MINUTES = 5`** (`:53-55`).
   - "Yeni dosya" = `get_git_untracked_files()` **∪** `get_recent_files(max_age)` (`:136-142`); git yolu `git status --porcelain <dir>/` **5 s durur** (`:76-81`), durum kodları `??`, `A `, ` A`, `AM` (`:93`).
   - En yeni = **en büyük mtime** (`:147-162`); okunamayan dosya atlanır (`:159-160`).
   - `check_file_contains()`: zorunlu metinler **büyük-küçük harfe duyarlı** `in` kontrolü (`:185-189`); okuma hatası → hepsi eksik sayılır (`:176-181`).
   - Hata metinleri **eyleme dönük**: `NO_FILE_ERROR` "Use the Write tool to create a new file... **Do not stop until** the file has been created." (`:57-62`); `MISSING_CONTENT_ERROR` eksik bölümleri listeler + "Use the Edit tool to add the missing sections" (`:64-70`).
   - Çıkış: geçti → `sys.exit(0)` (`:320`); kaldı → `sys.exit(1)` (`:325`); istisna → `sys.exit(0)` (`:334`, fail-open).
   - Değer: R24 `verification-before-completion` deseninin **git-untracked + mtime** ile somutlaşmış hâli; "hangi dosya teslim edildi" sorusuna LLM'siz cevap.

9. **Stop Kancası ve `stop_hook_active` (Bug) (`stop.py:157-228`):**
   - `input_data.get("stop_hook_active", False)` okunur (`:170`) ama **hiçbir yerde kullanılmaz** — `grep` ile tek satır dışında referans yok.
   - Kayıt: `logs/stop.json` dizisine ekleme (`:172-192`); `--chat` ile `.jsonl` → `chat.json` (bozuk satırlar atlanır, `:194-215`).
   - **Bu bir hata**: `stop_hook_active` tam olarak "Stop kancası kendini yeniden tetiklemesin" bayrağıdır; kullanılmadığı için geri-besleme döngüsü koruması yok.
   - Değer: `ofis/` Stop/teslim kancasında bu bayrağı **mutlaka** uygula; ayrıca "okunan ama kullanılmayan alan" denetimi için iyi bir örnek.

10. **SessionStart Bağlam Enjeksiyonu (`session_start.py:101-175`):**
    - `load_development_context()` toplar: zaman damgası, `source` (`startup`/`resume`/`clear`, `:159`), `git branch` + değişen dosya sayısı (`:110-114`).
    - Bağlam dosyaları sırayla: `.claude/CONTEXT.md`, `.claude/TODO.md`, `TODO.md`, `.github/ISSUE_TEMPLATE.md`; her biri **ilk 1.000 karakter** ile sınırlanır (`:117-133`) — `content[:1000]` yorumu "Limit to first 1000 chars".
    - Çıktı protokolü: `{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext": context}}` **stdout'a JSON** (`:169-175`).
    - Değer: `ofis/` oturum başında "git durumu + TODO ilk 1 KB" enjeksiyonu; 1.000 karakter tavanı bağlam şişmesini keser.

11. **`--name-agent`: Tek-Kelime Ad Üretimi ve Sessiz Geri Düşüş (`user_prompt_submit.py:51-117`):**
    - Oturum dosyası: `.claude/data/sessions/<session_id>.json` (`:56-60`); `prompts` dizisine ekleme (`:72`).
    - Ad yalnız `agent_name` yoksa üretilir (`:75`); önce **Ollama** (`timeout=5`), sonra **Anthropic** (`timeout=10`) (`:78-100`).
    - Doğrulama: `len(agent_name.split()) == 1 and agent_name.isalnum()` — "tek kelime ve yalnız harf/rakam" (`:88`, `:105`).
    - Her iki sağlayıcı da başarısızsa **istem engellenmez**: yorum "If both fail, don't block the prompt" (`:108-109`).
    - `--validate` + `--log-only` birlikte: doğrulama **atlanır** (`:169`); engelleme `sys.exit(2)` (`:174`).
    - Değer: `ofis/` oturum adlandırmasında "model çıktısını katı biçimde doğrula, başarısızsa akışı durdurma" deseni.

12. **PreCompact Transcript Yedeği (`pre_compact.py:48-70`):**
    - Yedek adı: `<oturum>_pre_compact_<trigger>_<%Y%m%d_%H%M%S>.jsonl` (`:59-61`); `logs/transcript_backups/` (`:55-56`).
    - `shutil.copy2` (metadata korunur); herhangi bir hata → `return None` **sessiz** (`:69-70`).
    - Bağlam: `trigger` `"manual"` veya `"auto"` (`:89`); verbose mesajı ikisini ayırır ("Auto-compaction triggered due to full context window", `:107`).
    - Değer: `ofis/` bağlam sıkıştırmasında **öncesi** anlık görüntü; R26 `claude-mem` `ContextBudget` ile birlikte kullanılabilir.

## 3. Tespit Edilen Zayıflıklar (kopyalanmamalı)

- **Tüm kancalar fail-open** (`pre_tool_use.py:131-136`, `validate_file_contains.py:334`, `stop.py:223-228`, `pre_compact.py:117-122`, `user_prompt_submit.py:183-188`): her istisna `exit(0)`. Bir güvenlik kancası için bu, "kanca çöktü ⇒ engel yok" demektir. `ofis/`'te güvenlik kancaları **fail-closed** olmalı (en azından `PreToolUse` için).
- **`stop_hook_active` okunup kullanılmıyor** (`stop.py:170`): sonsuz Stop döngüsüne karşı koruma yok.
- **Kanca kaydı tüm dosyayı yeniden yazıyor** (`pre_tool_use.py:113-127` vb.): her çağrıda `json.load` + `json.dump` → büyük `logs/*.json` dosyasında O(n²) yazma ve çökme anında bozulma riski. `ofis/`'te **append-only JSONL** kullanılmalı.
- **`validate_file_contains` "en yeni dosya"yı mtime ile seçiyor** (`:147-162`): 5 dakikalık pencerede iki dosya varsa yanlış olan seçilebilir; "bu oturumda oluşturulan dosya" kimliği (transcript/id) yok.
- **`permissions.deny` boş** (`settings.json:17`): izin listesi yalnız `allow` tarafında; açıkça yasak listesi yok.

## 4. Uyarlama Notu (Lisans Kısıtı)

- Kökte lisans dosyası **yok** (`NO_ROOT_LICENSE`). Varsayılan telif hakkı saklıdır; bu depodan **hiçbir dosya, kod satırı, ajan/komut metni kopyalanmaz**.
- Yukarıdaki 12 desen yalnız **kavramsal**dır (protokol sözleşmeleri, durum makineleri, adlandırma kuralları); `claudevolution` içinde sıfırdan yazılır. `adapt.steps` alanlarında "şu dosyayı al" gibi bir ifade yoktur.

## 5. Hasat Kimlikleri
- `R87-001`..`R87-012` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-132` (`hook-exit-code-contract`)
