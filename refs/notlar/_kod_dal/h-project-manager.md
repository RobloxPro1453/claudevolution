# h-project-manager raporu (`evrim/km1-km2`)

## Değişen dosyalar

- `core/fleet/project-manager.js` (YENİ, 804 satır) — saf çoklu proje yöneticisi; ağ/CLI yok.
- `tests/project-manager.test.js` (YENİ, 362 satır) — **25 test**.
- Bu rapor.

Başka dosyaya dokunulmadı; git komutu çalıştırılmadı, yeni npm bağımlılığı yok.

## Export sözleşmeleri

### Sabitler
- `STATE_REL = ".evrim/projects.state.json"`, `STATE_VERSION = 1`
- `SCOPES = { PROJECT: "project", UNIVERSAL: "universal" }`
- `DEFAULT_PRIORITY = 0`, `PRIORITY_MAX = 9`
- `DEFAULT_SLICE_MS = 5 dk`, `DEFAULT_CONTEXT_BUDGET = 1200`, `COMPACT_KEEP = 6`
- `STARVE_AFTER = 3`, `DEFAULT_SESSION_TIMEOUT_MS = 30 dk`
- `PROJECT_ID_RE = /^[a-z0-9][a-z0-9._-]*$/i`, `MAX_PROJECT_ID = 128`

### Yardımcılar
- `stateFile(root) -> <root>/.evrim/projects.state.json`
- `estimateTokens(value) -> number` (~4 karakter = 1 token, en az 1)
- `emptyState()`, `normalizeState(raw)` (bozuk/eksik alanları güvenli normalize eder)
- `loadState(root) -> state` (bozuk JSON'da `.corrupt` yedeği + `state.problems`)
- `canonicalLesson(text) -> { id, text, digest }` (NFKC + küçük harf + boşluk/punkt normalizasyonu + sha256; kimlik ilk 16 hex)

### `assignSlots(projects, slotsEnum, opts) -> plan` (saf)
- `slotsEnum`: slot kimliği dizisi, `{slots:[...]}`, `{list:[...]}` veya sayı (`n` → `slot-1..n`).
- `opts`: `{ mode:"priority"|"equal", primaryShare:0..1 (vars. 0.5), starveAfter:3 }`.
- `plan`: `{ mode, primary, slots:{pid:[slot]}, counts:{pid:n}, unassigned, order, served, starved, slotCount }`.
- `priority`: birincil proje ilk `ceil(n·primaryShare)` slotu alır; kalanlar diğer projelere sırayla dağıtılır.
- `equal`: slotlar sırayla eşit bölünür (fark en çok 1).
- Açlık: `starved >= starveAfter` olan alıcı kalan slotlarda öne alınır; birincil proje tüm slotları alacaksa son slot açlık çekene bırakılır. Fonksiyon `projects` girdisini değiştirmez.

### `ProjectManager`
Kurucu: `new ProjectManager({ root?, now?, sliceMs?, budget?, sessionTimeoutMs?, agentId? })`
- `root` yoksa yalnız bellek içi çalışır; varsa her mutasyon `withFileLock` altında oku-değiştir-yaz + atomik `writeJson` yapar.
- Varsayılanlar: 5 dk dilim, 1200 token bütçe, 30 dk oturum bayatlığı.

Metotlar:
- `addProject({id,name?,path,priority?}) -> project` — geçersiz/çift kayıtta Türkçe hata fırlatır; öncelik 0-9'a kırpılır.
- `removeProject(id, {reason?}) -> {ok,id,archivedAt}` — **sıfır silme**: kayıt `archive` altına taşınır, hiçbir alan atılmaz.
- `select(id) -> {ok,id,session?}` — aktif projeyi seçer, oturumu garanti eder; başkasının taze kilidi varsa `reason:"locked"`.
- `snapshot() -> {version,active,updatedAt,order,projects,lessons,archive,problems,stats}` — dışarıya jeton sızdırmaz; `projects[].session = {active,mine,since}`.
- `tick(now?) -> {project,switched,from,reason,session,context,compacted}` — dilim dolmadıkça aynı projede sürer; dilim dolunca/devirde yeni projeyi seçer. `reason`: `selected|continue|switch|starvation|empty|all-locked`. Taşan bağlamı kendiliğinden sıkıştırır. Eski oturum arka planda kapanmaz (1 proje = 1 kesintisiz süreç).
- `acquireSession(id, now?) -> {acquired,id,token?,reason?}` — aynı projede ikinci oturum vermez (`already-held`/`locked`).
- `releaseSession(id, token?) -> boolean` — yalnız kendi oturumunu bırakır.
- `addContext(id, entry|string) -> {ok,added,tokens,compacted,budget}` — `entry={text,tokens?,kind?}`; bütçe aşılınca otomatik sıkıştırır.
- `contextBudget(id) -> {limit,used,free,pct(0-100),over,items,inherited,hasSummary}|null`
- `compactContext(id, {force?,keep?,now?}) -> {compacted,reason,...}` — deterministik özet: atılan kayıt sayısı, token toplamı, ilk/son metin kırpıntısı, `sha256` kısa izi. LLM yok.
- `handoffContext(fromId,toId,{reason?,now?}) -> {ok,from,to,tokens,summary,budget}` — kaynağın bağlamı korunur, hedefe damıtılmış özet eklenir. Hata `reason`: `same-project|from-not-found|to-not-found`.
- `shareLesson(lesson, {scope?,project?}) -> {added,id,scope,text,projects,hits}` — ortak havuz; aynı kanonik ders ikinci kez yazılmaz. `scope:"project"` proje ister; sonradan `universal` çağrısı kapsamı yükseltir, proje listesi birleşir.
- `assignSlots(slots, opts) -> plan` — saf fonksiyonu projelerle çağırır; sunulanın `starved`'ını sıfırlar, sunulmayanı artırır.

Durum dosyası şeması: `{version,active,projects{id:{id,name,path,priority,status,createdAt,updatedAt,lastServedAt,starved,servedTicks,sliceUntil,context,session}},order,lessons{canonicalId:{...}},archive[],problems[],stats,updatedAt}`.

## Testler ve sonuç

Komut: `node -e "import('./tests/project-manager.test.js').then(async()=>{const {runAll}=await import('./tests/harness.js');process.exit((await runAll())?1:0)})"`

- **25/25 test geçti** (~0.2 sn, ağ yok, `tmpDir` + sahte saat).
- Kapsam: ekle/seç/arşivle/yeniden ekle, öncelik kırpma, dilim içi süreklilik, dilim sonu devri + bağlam koruma, tek oturum kilidi, yabancı kilit/`all-locked`, bayat kilit devralma, açlık devri, bütçe hesabı, no-op/zorunlu/tick sıkıştırma + deterministik özet, `handoffContext`, ders tekilleştirme/kapsam yükseltme, atomik durum + yeni yönetici okuması, sıralı oku-değiştir-yaz, bozuk JSON yedeği + `problems`, yanlış kök tipi, öncelik/eşit böl/tek proje/boş slot, saf ve yönetici açlık sayaçları.

## Bilinen eksikler / notlar

- `tests/architecture.test.js` **3/4** verdi: tek hata `core/fleet/master-brain.js` dosyasının **1005 satır** olması (başka ajanın dosyası; bu ajanın dosyaları 804/362 satır). Ana ajanın ilgili ajanla bölmesi gerekir.
- `snapshot()` ve `contextBudget()` son bilinen bellek durumunu verir; mutasyonlar (`addProject`, `tick`, ...) kilit altında dosyadan taze okur. Canlı çok-süreçli görünüm gerekiyorsa `loadState(root)` ile yeniden okunmalı.
- Oturum bayatlığı yalnız `sessionTimeoutMs` ile ölçülür; `pidAlive` ile erken ölü-oturum temizliği bilinçli olarak eklenmedi (Windows `tasklist` maliyeti). Gerekirse `releaseSession`/kısa timeout yeterli.
- `snapshot().archive` özet alanları verir; tam arşiv kaydı durum dosyasındadır (GUI dilerse genişletilebilir).
- `tests/run.js` zaten `project-manager` içeriyor; ortak dosyaya dokunulmadı. `core/fleet/README.md` bu modülü ikinci dalga olarak anıyor; yeni klasör açılmadığı için ek README gerekmedi.
