# R86 İnceleme Notu: `claude-task-master`

- **Kaynak:** `refs/yenirefs/claude-task-master` (1.252 dosya — npm `task-master-ai`, pnpm/turbo monorepo: `apps/{cli,mcp,extension,docs}` + `packages/{tm-core,tm-profiles,claude-code-plugin,tm-bridge,ai-sdk-provider-grok-cli,build-config}` + eski `src/` (74 `.js`))
- **Lisans:** **`MIT + Commons Clause v1.0`** (`LICENSE:1-3` "Task Master License / MIT License", `LICENSE:5` `Copyright (c) 2025 - Eyal Toledano, Ralph Khreish`, `LICENSE:19-31` Commons Clause: "the License does not grant to you, the right to **Sell** the Software") — **YALNIZ DESEN.** Kod kopyalanmaz, yalnız kavramsal mimari deseni tarif edilir.
- **Akıllı Ofis Rolü:** `tasks.json` bağımlılık grafı + "sıradaki görev" seçimi + TDD faz kapıları. `ofis/` için desen değeri: **çok anahtarlı deterministik sıralama** (öncelik → bağımlılık sayısı → id), **`<loop-complete>` sentinel'i ile biter-döngü**, ve **RED fazında en az bir başarısız test zorunluluğu** (sahte "bitti" engeli).

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `packages/tm-core/src/modules/tasks/services/task-service.ts` | 817 | `getNextTask()`: tamamlanmış-id kümesi, alt-görev önceliği, çok anahtarlı sıralama; `getTaskStats` | **desen (MIT+Commons-Clause)** |
| `packages/tm-core/src/modules/tasks/entities/task.entity.ts` | 278 | `TaskEntity`: 7 durum, `canComplete()` alt-görev kapısı, `updateStatus()` "done→pending yasak" | **desen (MIT+Commons-Clause)** |
| `packages/tm-core/src/common/schemas/task-id.schema.ts` | 217 | `normalizeDisplayId()`: dosya depolama `1`/`1.1`, API depolama `HAM-1`; izin verici girdi → kanonik çıktı | **desen (MIT+Commons-Clause)** |
| `packages/tm-core/src/modules/tasks/validation/task-id.ts` | 174 | `TASK_ID_PATTERN`, `isValidTaskIdFormat`, `taskIdsSchema`, `parseTaskIds`, `extractParentId`, `isSubtaskId` | **desen (MIT+Commons-Clause)** |
| `packages/tm-core/src/modules/loop/services/loop.service.ts` | 643 | `LoopService.run()`: `for (i=1; i<=config.iterations && _isRunning; i++)`, erken çıkış, `parseCompletion`, `stop()` | **desen (MIT+Commons-Clause)** |
| `packages/tm-core/src/modules/loop/presets/{duplication,entropy,linting,test-coverage}.ts` | 26–52 | "oturum başına TEK düzeltme" ilkeleri + `<loop-complete>REASON</loop-complete>` | **desen (MIT+Commons-Clause)** |
| `packages/tm-core/src/modules/workflow/services/test-result-validator.ts` | 268 | `TestResultValidator`: `validate`, `validateRedPhase`, `validateGreenPhase`, `validateCoverage` | **desen (MIT+Commons-Clause)** |
| `packages/tm-core/src/modules/tasks/services/preflight-checker.service.ts` | 395 | `PreflightChecker`: git çalışma ağacı, proje tipi sezgisi, gerekli araçlar, varsayılan dal | **desen (MIT+Commons-Clause)** |
| `packages/tm-core/src/modules/tasks/services/task-loader.service.ts` | 383 | Etiket (tag) bazlı yükleme | **atla** — açılmadı, `doğrulanamadı` |
| `packages/tm-core/src/modules/{auth,storage,briefs,reports,integration,config,git,execution}` | — | Kimlik, depolama, brief, rapor, entegrasyon, yapılandırma, git, yürütücü | **atla (kapsam dışı)** — bu turda açılmadı |
| `packages/tm-core/src/modules/dependencies/` | 8 | Yalnız `index.ts` yeniden dışa aktarım — **bağımlılık mantığı burada değil** | **atla** |
| `apps/cli/src/commands/*.ts` (~40 komut) | 47–1207 | CLI sunumu (`list`, `next`, `set-status`, `autopilot/*`, `export`) | **atla (sunum katmanı)** |
| `apps/mcp/src/tools/**` (~12+ araç) | 90–239 | MCP araç sarmalayıcıları (`tasks/*`, `autopilot/*`) | **desen** — yalnız yol adları doğrulandı |
| `src/` (eski sürüm, 74 `.js`), `mcp-server/`, `tests/`, `docs/`, `.taskmaster/` | — | Eski uygulama, test, doküman, yerel durum | **atla** |

*(1.252 dosyanın tamamı okunmadı; yönerge gereği büyük depoda görev grafı + döngü + TDD kapısı alanlarından örneklendi. `auth/`, `storage/`, `git/`, `execution/` alanları `doğrulanamadı`.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **"Sıradaki Görev" Seçimi: Çok Anahtarlı Deterministik Sıralama (`task-service.ts:296-418`):**
   - `priorityValues = { critical: 4, high: 3, medium: 2, low: 1 }` (`:308`); bilinmeyen öncelik `?? 2` (`:374`, `:406`).
   - Uygunluk: durum `pending` veya `in-progress` **ve** tüm bağımlılıkları `completedIds` içinde (`:394-400`).
   - Sıralama anahtarları sırayla: **öncelik (azalan) → bağımlılık sayısı (artan) → görev id (sayısal artan)** (`:405-415`). Yani "en kritik, en az bağımlılığı kalan, en küçük numaralı" görev.
   - Hiç uygun görev yoksa `null` (`:402`).
   - Değer: `ofis/` görev kuyruğunda "hangi işi şimdi al" sorusuna **tartışmasız, test edilebilir** cevap. R80'in `Plan._update_current_task()`'ından farkı: orada topolojik sıra, burada öncelik+bağımlılık ağırlığı var.

2. **Alt-Görev Önce, Üst Görev Sonra (`task-service.ts:336-391`):**
   - Önce **`in-progress` ebeveynlerin** uygun alt-görevleri toplanır (`:339-368`); varsa ilk sıradaki döner (`:390`) ve üst-görev mantığına **hiç** inilmez.
   - Alt-görev sıralaması: öncelik → **bağımlılık sayısı** → ebeveyn id → alt id (`:372-388`).
   - Değer: yarıda kalmış bir görevi bitirmeden yeni üst göreve atlamayı yapısal olarak engeller — `claudevolution`'ın "yeni işe atlama" eğilimini kesen kural.

3. **Tamamlanmış-Id Kümesi ve Noktalı Gösterim (`task-service.ts:310-334`):**
   - `toFullSubId(parentId, maybeDotId)`: değer zaten `"."` içeriyorsa aynen, değilse `${parentId}.${maybeDotId}` (`:311-319`).
   - `completedIds` **hem** üst görev id'lerini **hem** `${t.id}.${st.id}` biçimli alt-görevleri taşır (`:321-334`).
   - `st.status` `undefined` ise `'pending'` varsayılır (`:343`).
   - Değer: iki farklı id ad alanını (düz ve noktalı) **tek kümede** birleştirmek, bağımlılık kontrolünü tek satıra indirir.

4. **`TaskEntity`: 7 Durum ve Alt-Görev Kapısı (`task.entity.ts:124-235`):**
   - Durumlar: `pending`, `in-progress`, `done`, `deferred`, `cancelled`, `blocked`, `review` (`:125-133`). Öncelikler: `low`, `medium`, `high`, `critical` (`:140`).
   - `canComplete()`: `done`/`cancelled` → `false` (**çift tamamlama yok**); `blocked` → `false`; **tüm alt görevler** `done` veya `cancelled` olmalı (`:146-163`).
   - `markAsComplete()` başarısızsa `TaskMasterError` içine `{taskId, currentStatus, hasIncompleteSubtasks}` **tanı verisi** koyar (`:168-181`).
   - `updateStatus()`: **`done` → `pending` yasak** (`:225-231`); her değişiklikte `updatedAt` ISO damgası (`:234`).
   - Değer: "bitti" iddiasının makine tarafından reddedilebilmesi; `ofis/` teslim kapısı için durum makinesi.

5. **İki Depolama, Tek Normalizasyon (`task-id.schema.ts:1-90`):**
   - Dosya depolama: ana `1`, `2`; alt görev **tek seviye** `1.1` ("no `1.2.3`") (`:7-9`).
   - API depolama: yalnız ana görev, `HAM-1` (3 harf + tire + sayı); alt görev **yok** (`:11-15`).
   - `normalizeDisplayId()`: `/^\d+(\.\d+)?$/` → aynen; `^([a-zA-Z]{3})-?(\d+)$` → `PREFIX-N` **büyük harf + tire** (`:41-54`).
   - Değer: "kullanıcı `ham1` yazar, sistem `HAM-1` saklar" — **girdi hoşgörülü, çıktı kanonik**. `ofis/` görev kimliklerinde birebir.

6. **Tek Doğrulama Regex'i + Toplu Ayrıştırma (`validation/task-id.ts:31-130`):**
   - `TASK_ID_PATTERN = /^(\d+(\.\d+)*|[A-Za-z]+-?\d+)$/` (`:31`) — **çok seviyeli** `1.2.3` kabul, API'de alt görev yok (`HAM-1.2` red, `:47`).
   - `taskIdSchema` zod `.refine(isValidTaskIdFormat)` — "MCP araç tanımlarında transform olamaz" gerekçesiyle saf doğrulama (`:56-67`).
   - `parseTaskIds()` virgülle böler, boşluk kırpar, **geçersizleri listeleyerek** hata verir (`:120-130`).
   - Değer: aynı kuralın hem zod hem elle doğrulama yolunda tek kaynaktan gelmesi; `doğrulanamadı` kısmı: `parseTaskIds`'in tam hata metni okunmadı.

7. **Döngü: Sayaç Sınırı + Üç Erken Çıkış (`loop.service.ts:130-181`):**
   - `for (let i = 1; i <= config.iterations && this._isRunning; i++)` (`:135`) — **iki bağımsız fren**: yineleme sayısı ve `_isRunning` bayrağı.
   - `iteration.status === 'complete'` → `'all_complete'` ile bitir (`:154-161`).
   - `'blocked'` → hemen bitir (`:162-164`); `'success'` → `tasksCompleted++` ama döngü devam (`:165-167`).
   - `stop()` `_isRunning = false` yapar, **mevcut yinelemeyi kesmez** ("Stop the loop after current iteration completes", `:178-181`).
   - Yinelemeler arası `sleepSeconds` (`:169-172`); döngü sonu `finalize()` ile durum + özet yazımı (`:185-199`).
   - Değer: `ofis/` otonom döngüsünde "dışarıdan durdur" isteğinin **işi yarıda bırakmaması** — R84'ün `--dry-run`'ı ve R81'in abort'uyla aynı aile.

8. **Sentinel ile Bitiş Tespiti (`loop.service.ts:289-306`):**
   - `parseCompletion(output, exitCode)`:
     - `/<loop-complete>([^<]*)<\/loop-complete>/i` → `{status:'complete', message}` (`:293-297`).
     - `/<loop-blocked>([^<]*)<\/loop-blocked>/i` → `{status:'blocked', message}` (`:299-301`).
     - `exitCode !== 0` → `error` (`:303-304`); aksi `success` (`:305`).
   - Öncelik sırası **sentinel > çıkış kodu**; yani ajan "bitti" derse çıkış kodu 0 olmasa bile bitti sayılır.
   - `[^<]*` sınıfı sayesinde iç içe etiket enjeksiyonu sonlanır.
   - Değer: modelin "bitirdim" sinyalini **kayıp/yanlış çıkış kodundan bağımsız** okumak; `ofis/` tur sonu tespiti için sade ve sağlam.

9. **"Oturum Başına Tek Düzeltme" İlkesi (`presets/duplication.ts:4-34`, `presets/entropy.ts:5-43`):**
   - Duplication: "**ONE refactor per session**"; "Do NOT start another refactor after completing one"; eşik `<3%` altındaysa `<loop-complete>LOW_DUPLICATION</loop-complete>` (`:4-34`).
   - Entropy: somut kokular — "Long functions (>60 lines)", "Deep nesting (>3 levels)", "Large files (>500 lines)", "Magic numbers", "God classes" (`:15-20`); "ONE cleanup per session"; bitiş `<loop-complete>LOW_ENTROPY</loop-complete>` (`:40-43`).
   - Her ikisi de `@.taskmaster/loop-progress.txt` ilerleme dosyasını okur ve **sonuna ekler** (`loop.service.ts:233-236` "Append to existing progress file instead of overwriting").
   - Değer: `ofis/` otonom temizlik turlarında "tek iş, sonra dur" kuralı; ilerleme dosyası **ekleme** ile büyür (geçmiş kaybolmaz).

10. **TDD Faz Kapıları: Sahte "Bitti" Engeli (`test-result-validator.ts:38-148`):**
    - Şema: `{total, passed, failed, skipped, phase: 'RED'|'GREEN'|'REFACTOR', coverage?}` (`:22-29`); `coverage` 0–100 arası dört metrik (`:12-17`).
    - Tutarlılık: `passed + failed + skipped === total`, değilse hata (`:57-60`).
    - **`validateRedPhase`**: `failed === 0` → **hata** "RED phase must have at least one failing test" (`:84-87`); `total === 0` → "Cannot validate empty test suite" (`:90-93`).
    - **`validateGreenPhase`**: `failed > 0` → hata; `passed === 0` → hata; `previousTestCount` verilmişse `total < previous` → **uyarı** "Test count decreased" (`:119-140`).
    - Değer: "testler geçti" demek için önce **başarısız** testin kanıtlanması gerekir — `claudevolution`'ın anti-hile kuralına doğrudan girer.

11. **Kapsam Eşiklerinde Tip Bazlı Boşluk Raporu (`test-result-validator.ts:150-190`):**
    - `validateCoverage()`: kapsam verisi yoksa **doğrulamayı atlar** (`:165-168`) — "sessizce geçti" değil, açıkça atlandı.
    - Eksikler tek listede toplanır: `line coverage (72% < 80%)` biçiminde **tip adı + gerçek + eşik** (`:174-176`).
    - Değer: `core/bench/` kapsam kapılarında "hangi metrik, ne kadar eksik" tek satırda; R83'ün `rationale` zorunluluğuyla aynı ruh.

12. **Ön-Uçuş Kontrolleri (`preflight-checker.service.ts:113-360`):**
    - `checkGitWorkingTree()`: önce `isGitRepository`; sonra `git status --porcelain` **5.000 ms zaman aşımı** ile (`:125-129`); çıktı boş değilse `value: 'dirty'` + "Please commit or stash them" (`:130-137`).
    - `detectProjectTypes()`: `package.json`→node, `requirements.txt`/`setup.py`/`pyproject.toml`→python, `pom.xml`/`build.gradle`→java, `go.mod`→go, `Cargo.toml`→rust, `composer.json`→php, `Gemfile`→ruby (`:154-172`).
    - `runAllChecks()` hepsini toplar (`:349-360`); `validateRequiredTools()` araç var/yok (`:218+`).
    - Değer: otonom tur **başlamadan** ortamı doğrulama; `ofis/` turu "kirli ağaçta başlamasın" kuralı (R84 `prune`'un tersi yönü).

## 3. Uyarlama Notu (Lisans Kısıtı)

- `MIT + Commons Clause` → **"Sell" yasağı** var. Bu depodan **hiçbir kod satırı, dosya veya şablon metni kopyalanmaz**. Yukarıdaki desenler yalnız **kavramsal** olarak tarif edilir ve `claudevolution` içinde sıfırdan yazılır.
- Yukarıdaki 12 mekanizmanın hepsi "algoritma/durum makinesi" niteliğindedir; ifade (expression) değil fikir (idea) düzeyindedir. Yine de `adapt.steps` alanlarında "şu dosyadan kopyala" gibi bir ifade **yoktur**.

## 4. Hasat Kimlikleri
- `R86-001`..`R86-011` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-131` (`next-task-selection`)
