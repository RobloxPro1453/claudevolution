# R44 İnceleme Notu: `spec-kit`

- **Kaynak:** `refs/yenirefs/spec-kit` (1.095 dosya)
- **Lisans:** `MIT` (`LICENSE:1-17`, Copyright GitHub, Inc.) — **Kod + Desen (atıfla)**
- **Akıllı Ofis Rolü:** `yetenekler/` için sürümlü eklenti manifestosu (`extension.yml`), öncelikli kanca kaydı, etkileşimli onay kapısı (`gate`) ve SDD (spec→plan→tasks) artefakt sözleşmeleri; `core/skills/registry-*` ile `core/workflow` için doğrudan desen.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `extensions/template/extension.yml` | 117 | Eklenti şeması: sürüm, `requires`, komut/kaynak/config/kanca/tag/default | **kullan (MIT)** |
| `src/specify_cli/extensions/__init__.py` | 6.549 | `ExtensionManifest`, kurulum, `check_compatibility`, `HookExecutor` | **kullan (MIT)** |
| `src/specify_cli/bundles/conflict.py` | 139 | Kurulu paket yığınında çakışma raporu (integration/version/overlap) | **kullan (MIT)** |
| `src/specify_cli/workflows/step/gate/__init__.py` | 375 | `GateStep`: TTY yoksa `PAUSED`, `on_reject`, `verdict_input`, satır tavanı | **kullan (MIT)** |
| `src/specify_cli/workflows/_command_resume_state.py` | 49 | Devam ettirmede sahip-kök çözümü; symlink/kaçış varsa fail-closed | **kullan (MIT)** |
| `templates/commands/analyze.md` | 275 | Anayasa otoritesi, CRITICAL/HIGH/MEDIUM/LOW, 50 bulgu tavanı, kapsam % | **kullan (MIT)** |
| `templates/tasks-template.md` | 252 | `[ID] [P?] [Story]` biçimi, faz bağımlılıkları, MVP dilimleri | **kullan (MIT)** |
| `src/specify_cli/integrations/**` (~70 adaptör) | — | Claude/Codex/OpenCode/Copilot/... üretimi; adaptör matrisi `agents` (R40) kapsamında | **desen (ayrı depo)** |
| `src/specify_cli/workflows/engine.py`, `expressions/*` | — | Genel boru hattı motoru ve ifade dili; bu incelemede yalnız `gate` adımı açıldı | **atla (sonraki tur)** |
| `bundles/*` (primitives/installer/resolver) | — | Paket çözümleme/kurulum; yalnız `conflict.py` okundu | **kısmi** |
| `extensions/catalog*.json`, `presets/`, `docs/` | — | Katalog ve belgeler; mekanizma değil veri | **atla (içerik)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Eklenti manifestosu + semver uyumluluk (`extensions/template/extension.yml:1-117`, `extensions/__init__.py:2432-2473`):**
   - `schema_version: "1.0"`; `extension.id` küçük-harf/tire; `version` semver `X.Y.Z`; `requires.speckit_version` örn. `">=0.1.0"` veya `">=0.1.0,<2.0.0"`.
   - `provides.commands[]`: `name: "speckit.<extension-id>.<command>"`, `file`, `description`, opsiyonel `aliases`, `resources` (extension-göreli kopyalanacak dosyalar).
   - `provides.config[]`: `name`, `template`, `required`.
   - `hooks.<event>`: tek nesne veya liste; alanlar `command`, `optional`, `prompt`, `description`, `condition`; listede `priority` (tam sayı ≥ 1, varsayılan 10, küçük önce).
   - `check_compatibility`: `SpecifierSet(required)` ile sözdizimi doğrulanır, `version_satisfies()` ile aralık; string olmayan specifier `CompatibilityError` (el yapımı manifest dahil savunma).
   - Kanca varsayılanı: `DEFAULT_HOOK_PRIORITY = 10`; `normalize_priority()` geçersiz/eksik değeri 10'a çeker.

2. **Kanca kaydında purge-then-readd ve kararlı sıra (`extensions/__init__.py:6200-6320`):**
   - Bir eklentinin bir olaydaki tüm girdileri önce ayıklanır (`h.get("extension") == manifest.id`), sonra yeniden eklenir — tek↔liste veya kısalma değişiminde artık (orphan) girdi kalmaz.
   - Boş olay anahtarları temizlenir; `changed` ise proje config'i yazılır.
   - `get_hooks_for_event`: yalnız `enabled` olanlar, `normalize_priority(...)` ile **kararlı** artan sıralama (eşitlikte ekleme sırası korunur).
   - `unregister_hooks` hem kurulu listesini hem kanca listelerini temizler; `get_hooks_for_event` bozuk disk önceliğini 10'a düşürür.

3. **Onay kapısı (`GateStep`) ve TTY'siz davranış (`gate/__init__.py:21-140`):**
   - `MAX_SHOW_FILE_LINES = 200` — büyük dosya terminali seçimden önce boğamaz.
   - stdin TTY değilse (CI/pipe) `PAUSED` döner; `specify workflow resume` ile `verdict_input` adlı iş akışı girdisi seçim olarak kullanılır.
   - `on_reject` yalnız `abort|skip|retry`; `config.get("on_reject", "abort")` **açık `null`** için varsayılanı koymaz → doğrulama `FAILED` döner (sessizce kapıyı atlamaz).
   - `options` boş/tek string değilse veya `verdict_input` boş string/fan-out içindeyse `FAILED`; "kapı görünüp çalışmaması" engellenir.
   - Çıktı `{"message","options","on_reject","choice"}`; `choice` kalıcı checkpoint'e yazılır.

4. **Paket çakışma raporu (`bundles/conflict.py:1-139`):**
   - `ConflictReport { integration_clash, version_clashes, overlaps }`; `has_blocking_conflict` = integration_clash veya version_clashes.
   - Aynı `kind:id` başka bir kurulu paketçe isteniyorsa: sürüm farklı → **version clash** (bloklar), aynı → **overlap** (bilgi).
   - `component_differences` yükleme davranışını etkileyen `source/priority/strategy` alanlarını `effective_setting` ile normalize eder; sürüm `same_version()` ile (`v1.0.0 == 1.0.0`).
   - Ofis `yetenekler/` kataloğunda "aynı kimlik, iki sürüm" kurulumunu önceden bloklar.

5. **Fail-closed devam (`workflows/_command_resume_state.py:1-49`):**
   - `installed_registry_root` yalnız iş akışı **başka projeye** aitse kalıcılaşır; yoksa `None` → mevcut `project_root` kullanılır (proje taşınması boolean olarak takip edilir).
   - Kalıcı kök mutlak değil, symlink bileşeni içeriyor veya dizin değilse `ValueError("Installed workflow owner is unavailable; cannot safely resume")` — yanlış projenin `runs/` dizinine düşmez.
   - `_path_has_symlink_component` her bileşeni tek tek `is_symlink()` ile kontrol eder.

6. **SDD analiz raporu: anayasa otoritesi ve önem dereceleri (`templates/commands/analyze.md:160-218`):**
   - `CRITICAL`: anayasa MUST ihlali, çekirdek artefakt eksik, sıfır kapsamlı gereksinim; `HIGH`: çelişki/belirsiz güvenlik-performans, test edilemez kabul ölçütü; `MEDIUM`: terminoloji kayması, eksik NFR kapsamı; `LOW`: üslup.
   - Anayasa (`/memory/constitution.md`) "pazarlık dışı"; çelişki otomatik CRITICAL ve **seyreltme/yeniden yorumlama yasak** — değişiklik ayrı ve açık bir anayasa güncellemesi ister.
   - Bulgu tavanı 50; fazlası "overflow summary"; çıktı tablosu `ID | Category | Severity | Location(s) | Summary | Recommendation`.
   - Kapsam metriği: `Coverage % (requirements with >=1 task)`; `Constrained-Field Coverage` ayrı tablo; sonuç "CRITICAL varsa implement'ten önce çöz" önerisine bağlanır.

7. **Görev şablonu: paralel işaret ve faz kapıları (`templates/tasks-template.md:12-61,163-169`):**
   - Biçim `[ID] [P?] [Story] Description`; `[P]` = "farklı dosyalar, bağımlılık yok, paralel çalışabilir".
   - Faz 1 Setup bağımsız; Faz 2 Foundational **tüm** kullanıcı hikâyelerini bloklar; Faz 3+ hikâyeler Foundational bitmeden başlamaz.
   - Her hikâye "bağımsız uygulanabilir/test edilebilir/MVP olarak teslim edilebilir"; testler açıkça istenmedikçe opsiyonel, istendiyse önce yazılıp **FAIL** görülmeli.
   - Ofis görev grafı için: `[P]` + faz kapısı, "paralel worktree" planlamasının LLM'siz ön koşulu.

## 3. Hasat Kimlikleri
- `R44-001`..`R44-007` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-069` (`approval-gate-paused`), `BA-070` (`extension-manifest-hooks`)
