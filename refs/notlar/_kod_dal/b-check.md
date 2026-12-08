# b-check raporu (`evrim/km1-km2`)

## Değişen dosyalar

- `core/delegate/verify.js`
  - `diffArgsFor(range)` eklendi: `git -c diff.noprefix=false diff --no-ext-diff --no-color --src-prefix=a/ --dst-prefix=b/ -U3 <range>`. `verifyTask` artık bunu kullanıyor; `diff.noprefix=true` olan makinede de tarama kör kalmıyor.
  - Diff dosya adı okuyucu (`diffFileOf`) hem `+++ b/<yol>` hem öneksiz `+++ <yol>` biçimini kabul ediyor; `/dev/null` boş sayılıyor. `scanDiffSecrets` ve `inspectTestQuality` bu okuyucuyu kullanıyor.
  - `escapePromptClosers`: spec/diff metnindeki `</spec>` / `</diff>` (büyük-küçük harf duyarsız) `<\/spec>` / `<\/diff>` olarak etkisizleştiriliyor; `reviewWithLenses` kullanıcı mesajında bunu uyguluyor. Prompt injection kapandı.
- `core/check/check.js`
  - `MAX_OUTPUT_CHARS = 20000`; okuma sırasında rolling buffer (`(text + d).slice(-MAX)`), `finish` ayrıca kesmiyor.
  - `passesGate(score, gate)` eklendi: `Number.isFinite` iki tarafta da; NaN/Infinity "geçti" sayılmıyor. Referans eşiği bunu kullanıyor.
  - `killProcessTree(child, { windows, spawnSync, killGroup })` eklendi. Windows'ta `taskkill /PID <pid> /T /F` korunuyor; Unix'te `process.kill(-pid, "SIGKILL")` (süreç grubu), başarısızsa `child.kill`.
  - `runProgram` artık `detached: !windows` ile başlatıyor; test için `spawn`, `spawnSync`, `platform`, `killGroup` enjekte edilebiliyor. Varsayılan davranış aynı.
- `core/check/pe.js`
  - `MAX_SECTIONS = 96` (export). Bölüm sayısı 1..96 dışındaysa `null`.
  - `SizeOfOptionalHeader` doğrulanıyor (`optSize >= 60`, `opt + optSize <= dosya`); bölüm tablosu `opt + optSize` sonrasından okunuyor.
  - Bölüm tablosu dosya dışına taşarsa veya `PointerToRawData > dosya boyutu` ise `null`. `SizeOfRawData` dosya sonunu aşarsa kullanılabilir ham pencere dosya sonuna kırpılıyor (`rawEnd`); `offsetOf` hem sanal aralığı hem ham pencereyi kontrol ediyor. Hiçbir durumda istisna fırlamıyor.
- `core/orchestrate/council.js`
  - `COUNCIL_LOCAL_CLIS = [...LOCAL_CLIS, "opencode"]` (export); `detectPool` bunu tarıyor. `buildEngineChoices` ikincil CLI listesine `opencode` eklendi. `cliArgsFor`: `opencode` → `["run", prompt]`, `codex` → `["exec", prompt]`, diğerleri `["-p", prompt]`.
  - `runCliProcess` eklendi (async `spawn`): stdin `ignore` (+ `stdio: ["ignore","pipe","pipe"]`), `windowsHide`, Unix'te `detached` + negatif pid ile öldürme, 100k çıktı sınırı, zaman aşımı 124.
  - `cliEnv`: `CLAUDECODE` alt CLI ortamından siliniyor.
  - `executeSeat` artık `export` ve CLI koltuğu `await runCliProcess(...)`; `opts.spawn` ile mock'lanabilir. `runCouncil` zaten `Promise.all` kullandığı için CLI koltukları gerçekten paralel. Kullanılmayan `run as runCmd` importu kaldırıldı.
- `tests/km1-verify-check-council.test.js` (yeni)
  - verify: diff bayrakları, öneksiz diff'te secret/test-quality taraması, `</diff>`/`</spec>` enjeksiyonunun kaçışlanması.
  - check: 50k çıktıda 20k sınırı, NaN eşiği, Unix detached + `killGroup`, Windows `taskkill /T /F` mock'u.
  - pe: aşırı bölüm sayısı, yanlış/eksik `opt_size`, dosya dışına taşan bölüm; geçerli PE32+ hâlâ okunuyor.
  - council: `opencode` tanınması, iki CLI koltuğunun aynı anda başlaması (~80 ms, seri ~160 ms değil), sonuç sırası, `stdin` ignore, `CLAUDECODE` temizliği ve `KEEP` korunması.

## Test sonuçları

- Yeni test: **4/4 geçti** (0.2 sn).
- Regresyon (mevcut testler): `pe` 3/3, `check` 6/6, `office_orchestrator` 6/6, `fixes` 6/6, `upgrade` 8/8, `architecture` 4/4.

## Arayüz sözleşmeleri (ana ajan için)

- `verify.js`: `diffArgsFor(range) -> string[]` (yeni export).
- `check.js`: `MAX_OUTPUT_CHARS`, `passesGate(score, gate)`, `killProcessTree(child, opts)`, `runProgram(..., { spawn, spawnSync, platform, killGroup })` (yeni/genişletilmiş export).
- `pe.js`: `MAX_SECTIONS` (yeni export).
- `council.js`: `COUNCIL_LOCAL_CLIS`, `runCliProcess(engine, args, opts)`, `executeSeat(cfg, seat, plan, opts)` artık export; `opts.spawn` CLI mock'u için.

## Bilinen eksikler / doğrulanamadı

- Gerçek bir `diff.noprefix=true` git deposuyla uçtan uca `verifyTask` koşulmadı (kural gereği git komutu çalıştırılmadı). Kanıt: bayrak listesi + öneksiz diff ayrıştırıcı testi.
- `SizeOfRawData` dosya sonunu aşan bölüm **null yerine kırpılıyor**; mevcut `pe.test.js` fixture'ı (raw 0x200 + size 0x200 > 0x300 dosya) bunu gerektiriyor. `PointerToRawData` dosya dışındaysa `null`.
- `core/delegate/choose.js` sahipliğimde olmadığı için `LOCAL_CLIS` orada değiştirilmedi; `opencode` council içinde `COUNCIL_LOCAL_CLIS` ile tanınıyor. `choose.js`/`workerPool` tarafında opencode desteği ana ajanın kararına bırakıldı.
- Council CLI zaman aşımında Windows'ta yalnız doğrudan çocuk öldürülüyor (`taskkill /T` check.js'te var); council için süreç ağacı mock regresyonu istenmedi.
