# R25 İnceleme Notu: `superpowers`

- **Kaynak:** `refs/yenirefs/superpowers` (236 dosya; çok-host eklenti: Claude Code, Codex, OpenCode V1/V2, Cursor, Pi, Kimi, Antigravity, Hermes, Muse)
- **Lisans:** `MIT` (`LICENSE:1-3`, Copyright (c) 2025 Jesse Vincent) — **Kod + Desen (atıfla)**
- **Akıllı Ofis Rolü:** Aynı `skills/` ağacını iki OpenCode nesline ve Pi'ye kaydeden bootstrap enjeksiyonu; "önce kanıt sonra iddia" tamamlama kapısı ve beceri yazımında TDD döngüsü. `yetenekler/` dinamik indeksleme ve `core/fleet` bootstrap katmanı için referans.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `.opencode/plugins/superpowers.js` | 405 | OpenCode V1/V2 çift uyumlu eklenti: `skills/` kaydı, bootstrap enjeksiyonu, alt-oturum bastırma, önbellek | **kullan (MIT)** |
| `hooks/session-start` | 90 | PATH bozukken bile çalışan, fork/pipe açmayan bash SessionStart bootstrap'i; host'a göre farklı JSON alanı | **kullan (MIT)** |
| `.pi/extensions/superpowers.ts` | 116 | Pi uzantısı: her `context` isteğine bootstrap ekler, `compactionSummary` sonrasına yerleştirir | **kullan (MIT)** |
| `skills/verification-before-completion/SKILL.md` | 120 | "Taze doğrulama kanıtı olmadan tamamlandı iddiası yok" Demir Kural + geçit fonksiyonu | **desen (MIT)** |
| `skills/writing-skills/SKILL.md` | ~250 | Beceri yazımını RED-GREEN-REFACTOR TDD'ye eşleyen süreç | **desen (MIT)** |
| `skills/writing-skills/render-graphs.js` | 141 | SKILL.md içindeki ```dot bloklarını graphviz ile SVG'ye çevirir | **desen** |

*(Bu turda yalnız yukarıdaki dosyalar açıldı; kalan 15 beceri, testler ve host paketleyicileri kapsam dışı.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **OpenCode V1/V2 çift kayıt (`superpowers.js:224-405`):**
   - V1: `SuperpowersPlugin` named export; `config.skills.paths`'e `superpowersSkillsDir` ekler; `experimental.chat.messages.transform` ile ilk kullanıcı mesajına bootstrap ekler (`:228-269`).
   - V2: `default.setup(ctx)`; `ctx.skill.transform(draft => draft.add(skill))` ile her `skills/<ad>/SKILL.md`'yi `{id,name,description?,path,content}` olarak kaydeder (`:295-344`).
   - Host sözleşmesi farkı: V2 `path` alanı V2.0.4'te `location`'dan yeniden adlandırıldı; `draft.add` şema uyuşmazlığında senkron atar ve tüm eklentiyi devre dışı bırakabilir — bu yüzden her beceri kendi `try/catch`'inde eklenir (`:323-339`).
2. **Bootstrap önbelleği ve marker guard (`superpowers.js:110-146,249-269`):**
   - `_bootstrapCache` host flavor başına bir kez disk okur; `BOOTSTRAP_MARKER = '<EXTREMELY_IMPORTANT>\nYou have superpowers.'`.
   - Enjeksiyon yalnız ilk kullanıcı mesajının başında marker yoksa yapılır; böylece her adımda yeniden eklenmez.
3. **Alt-oturum (task subagent) bastırma (`superpowers.js:148-215`):**
   - `session.parentID` varsa çocuk oturum kabul edilir ve controller bootstrap'i enjekte edilmez; beceriler yine kayıtlı kalır.
   - `CHILD_SESSION_CACHE_MAX = 512`; dolunca en eski çeyrek atılır. Lookup hatasında **fail-open**: bootstrap enjekte edilmeye devam eder, sonuç cache'lenmez.
4. **Kompaksiyon şekilleri (`superpowers.js:346-391`):**
   - V2 `context`, `compaction`, `generate` üç hook'a da aynı bootstrap eklenir; yalnız `context`'e eklemek diğer isteklerde cache prefix'ini kaydırıp soğuk re-prefill'e yol açar (issue #2391 notu).
5. **Sıfır-fork SessionStart (`hooks/session-start:1-90`):**
   - `$0` üzerinden `SCRIPT_DIR`/`PLUGIN_ROOT` hesaplanır; `dirname`, `cat`, `$(...)` ve pipe kullanılmaz (Git Bash'te fork onlarca ms).
   - İçerik `read -r -d ''` ile okunur; JSON kaçışı bash parametre değişimiyle yapılır; `printf` heredoc yerine kullanılır (bash 5.3 heredoc hang workaround'u).
   - Host ayrımı: `CURSOR_PLUGIN_ROOT` → `additional_context` (snake_case); `CLAUDE_PLUGIN_ROOT`/`MUSE_PLUGIN_ROOT` → `hookSpecificOutput.additionalContext`; aksi halde üst-düzey `additionalContext`.
6. **Pi bootstrap sırası (`.pi/extensions/superpowers.ts:16-116`):**
   - `session_start` ve `session_compact`'te `injectBootstrap = true`; `context` her istekte marker yoksa bootstrap mesajı ekler.
   - `firstNonCompactionSummaryIndex()` baştaki `compactionSummary` mesajlarını atlayıp bootstrap'i onlardan sonraya koyar; böylece native özet korunur.
7. **Tamamlama kapısı (`skills/verification-before-completion/SKILL.md:14-72`):**
   - Demir Kural: `NO COMPLETION CLAIMS WITHOUT FRESH VERIFICATION EVIDENCE`.
   - Geçit: (1) iddiayı hangi komut kanıtlar, (2) tam komutu taze çalıştır, (3) çıktı+exit code oku, (4) doğrula, (5) ancak sonra iddia et. "Should/probably/seems" ve doğrulama öncesi memnuniyet kırmızı bayrak.
8. **Beceri yazımında TDD (`skills/writing-skills/SKILL.md:20-75`):**
   - Test case = baskı senaryosu; production code = SKILL.md; RED = beceri yokken ajan ihlal ediyor; GREEN = beceri varken uyuyor; Refactor = boşlukları kapat. "Beceri olmadan ajanın başarısız olduğunu görmediysen, becerinin doğru şeyi öğrettiğini bilmiyorsun."

## 3. Hasat Kimlikleri
- `R25-001`..`R25-007` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-040` (`verification-before-completion`)
