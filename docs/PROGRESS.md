# İlerleme

En üstte en yeni; kayıt başına ≤5 satır.

## 2026-12-10 - MOTOR v2.0.0 yayında; B9 ayrı commitle girdi
- v2.0.0 kabul + push tamam (539 test). B9 (`bench/history` arşivi + agent-quality, 11 test) ölçüm takımı kuralıyla ayrı commit olarak doğrudan `main`e girdi (sahip bildirimli); bu kapanış adayıyla 2.0.1 olur ve hepsi push'lanır.
- Ofis: O1–O10 + W1–W8 `evrim/ofis-giydirme`ye birleşti — tam izolasyon (kendi config/data kökleri, ilk-koşu kopyası), proje-merkezli yeni kabuk, marka temizliği; beta pack çalışıyor, kanıtlar `kanitlar/2026-12-10-final` (fork). Kalan küçük iş: hata sayfası metinleri + hero host adı (W9) ve final repack.

## 2026-12-10 - MOTOR v2 entegrasyonu (52 paket, tek oturum)
- Dalgalar A–E: 52 ajan paketi paralel worktree'lerde koştu, `evrim/v2-entegrasyon` dalında A→B→C→D→E sırasıyla birleştirildi (B9 `bench/history` ayrı commit olarak sonra girecek).
- Kapananlar: HMAC makbuz + Tier A çapraz denetim, shard koşucu, tek planlama API'si, çapraz-aile doğrulayıcı, adaptive `--lock`, tek outbox'lu beyan defteri, koşu otopsisi, `skills`/`propose` komutları, Tauri iskeleti + `kind:web` check, PNG→ICO, OpenCode native hedefi, `evolve --major` prosedürü.
- Koordinatör düzeltmeleri: HMAC tren kapısı (`listApproved`), telegram token yalnız env (kütüphane yolu dahil), `usage --json` çıkış kodu, üretilen `cv.cmd` çıkış kodu deseni, `intent --json --apply` yazması, metrics `weightOf` tek kaynağı, `tokens.css`↔`theme.rs` senkronu, `combase.dll` sistem listesi.
- Kabul iki adımda oldu: entegrasyon önce v1.0.41 olarak kabul edildi (ilk `--major` koşusu ana ağaçtaki eski kodla yamaya düştü); v2.0.0 major bump'ı bu kayıtla gelen küçük adayla, artık kodu içeren `main` üzerinden koşulur (plan §4 ölçütleri; D10 güncelleme kanıtı test takımında, OpenCode dumanı kapanışta). Bilinen sınır: egui şablonunda tek-exe kapısı MSVC araç zinciri ister; bu makinede gnullvm `libunwind.dll` import ettiği için kapı bilinçli kırmızı kalır (cargo derleme ve check'in öteki kapıları yeşil).

## 2026-12-09 — KM3 iskeleti: `ofis/` Tauri v2 + React (10 paralel ajan)
- **İskelet:** `ofis/` altında Tauri v2 + React 19 + TypeScript + Vite + Tailwind v4; 48px üst şerit, 240px sol menü, 360px sağ çekmece, 5 ekran (Canlı Ofis, Mülakat/Teslim, Görev/Diff, Kota/Filo, Yetenekler/Evrim).
- **Mock:** `src/api/mockClient.ts` 21 metot; 2 proje, 4 motor, görev/diff/yorum, mülakat/spec, verim laboratuvarı, arşiv. Tüm butonlar gerçek state değiştiriyor; “yakında” yok.
- **Tasarım:** koyu/aydınlık token’lar, gölgesiz ince çizgi, tek kobalt vurgu; 1. ve 4. ekran işleri ayrıldı (canlı durum vs bütçe/politika).
- **Doğrulama:** `npm.cmd run typecheck`, `npm.cmd run build`, `cargo check` **0 hata**; Vite + Edge ile 1400×900 ekran görüntüsü alındı (boş değil). Dışarıdan alınan `yetenekler/` paketi repoya girmedi; `.gitignore` ile yerelde kapalı.
- **Sıradaki:** kullanıcı iskeleti deneyecek; revizyon döngüsü + gerçek Tauri köprüsü (`worktree/process/diff/bridge`).

## 2026-12-09 — KM1 + KM2: 8 hata, beceri motoru, filo çekirdeği (paralel ajanlar)
- **KM1 (8 hata):** yanma hızı paydası ilk kayda bağlandı; Codex çift sayımı kapandı; OpenCode + Antigravity `steps`/`.config/antigravity` eklendi; `checkReservoir` dosya kilidine alındı; `SAFE_SHELL` metakarakter atlatması kapandı; `git diff` öneki zorlandı + prompt-injection kaçışı; `cv check` süreç grubu/OOM/NaN; PE `opt_size` + `MAX_SECTIONS`; `council` paralel CLI + `opencode` + `stdin: ignore`. Her biri regresyon testli.
- **KM1 (yetenek motoru):** `core/skills/{registry,lint,verify-receipt}.js` — derlemesiz tarama, TR+EN eşleme, 7 ağırlıklı statik kalite + 6 anti-desen, okuma/uygulama makbuzu. Gerçek `yetenekler/` ağacı: 33 beceri, 0 tarama problemi.
- **KM2 (filo):** `core/fleet/` band-decision, forecast, admission-gate, quota-pool, plugins, master-brain, project-manager; adaptif mülakat (`core/intent/adaptive-interview.js`); 4 platform adaptörü (`core/adapters/`); Pareto verim laboratuvarı (`core/evolve/efficiency-lab.js`). Hepsi saf/çevrimdışı ve atomik durumlu.
- **Test:** yeni 8 test dosyası + mevcutlar; tam takım **358/360**. Kalan 2: `CV_SHOT_FRAMES=360` ortam testi (bilinen) ve yük altında flaky `gece` kilit testi (tek başına 6/6 geçiyor). Mimari 4/4, sıfır bağımlılık ve 1000 satır freni dahil.
- **Keşif:** `teamclaude` kota havuzu/band kararı, `agents` adaptör matrisi + plugin-eval rubriği, `gepa` Pareto/ASI, `deer-flow` takılma kurtarma, `opencode`/`codex`/`Claude-Code-Usage-Monitor` platform biçimleri doğrudan kodla eşlendi; `bench/` değişmedi.

## 2026-11-21 · Esnek çekirdek: benchmark teşhisinin düzeltmesi (Opus 5.5 + DeepSeek)
- **Teşhis:** aynı istekte ("Obsidian gibi hafif Markdown uygulaması, Rust tek exe") claudevolution'suz koşu 25 dk'da çalışan 7,4 bin satır verdi; bizimki 45 dk'da uydurma veriyle maket. Kök neden: `cv-init` kod yazmayı yasaklıyor, `kurulum: bekliyor` her mesajı görüşmeye çeviriyordu, "önce maket" üç yerde zorunluydu; öz-denetim kendi lehine ("neredeyse kusursuz"), `cv check` tek kare.
- **Düzeltme:** istek yönlendirici (`cv-init` §0b: somut iş hemen, çalışan ilk dilim; maket yalnız belirsiz istekte, asla teslim değil), kurallar "varsayılan + ne zaman sapılır", komut tablosu (paket kodu okunmaz); `desktop-design`: referans çıkarma, egui ipuçları, madde madde puan, hatayı yeniden üret; `rust-desktop`: kaynak sürümü oku, tek-exe. `skills/library`: 7 tasarım becerisi her projeye kurulur (Anthropic frontend-design Apache-2.0).
- **Kod (DeepSeek, 3 iş, $0.09):** `cv intent coverage --delivered` (✓/✗/~ karşılama tablosu), `cv check` 360. kare kayma + dar pencere görüntüsü (`diffShare`, şablon `CV_SHOT_FRAMES`/`CV_SHOT_SIZE`), `single-exe` (PE içe aktarma tablosu, Windows'ta olmayan DLL kalır). Node 163/163, Deno 163/163.
- **Keşif:** kaynaklar `benchmark/*/session-logs` (adım adım düşünce + token), iki exe elle denendi; ertelenen: beceri bulucu (`cv skills find`) — sahibin kararıyla sonraki iş.

## 2026-11-21 · ProMax M6: yaşayan evrim + her zaman açık kota freni (Opus 5.5)
- **Kota bekçisi (K39):** önceki döngü kotayı %100'e yakıp öldü; kapılar yalnız tavsiyeydi. `cv guard` her projede Claude Code kancası: tempo/%85 notu, gözetimsizken %90'da yeni işi engeller (commit/`cv`/uyku açık), sahibi başındayken yalnız uyarır; `init`/`update` ayarları koruyarak kurar, `doctor` denetler. **Kalibrasyon:** gerçek okumalar yerel yükle eşlenir (medyan, `limit reached` izi = %100); hata testle yeniden üretildi (varsayılan sınır %31 gösterirken sayaç %90).
- **Öğrenme:** `.evrim/knowledge.jsonl` + `DERSLER`/`HATALAR` kayıpsız göçü, `cv tune` (tek sınırlı deneme → tut ya da geri al + ders), `cv usage` (Claude kalibre, Codex, Antigravity, proje bütçe freni), `cv evolve --auto` E10 kilidi, tam İngilizce proje belgeleri (`templates/project-en`), mimari testleri.
- **Keşif:** incelenen: ccusage `crates/ccusage/src/blocks.rs` (`parse_token_limit` "max"), `docs/guide/blocks-reports.md`, `rust/adapters/{codex,antigravity}`; consilium `core/src/adapters/claude.rs` (`classify_failure`); zeroshot bağdaştırıcı sınır metinleri, `active_memory/{source_guard,retrieval,postmortem}.rs`, `native_v2_templates/auto_research`; metaswarm `knowledge/*.jsonl`, `commands/self-reflect.md`; LoopTroop OpenCode yeniden deneme bütçesi. Uygulanan: H32 (roller → `autotune`), H35 + yeni H70–H75 (H70 ccusage "max" tabanı, H71 döküm sınır izi, H72 tek anlamlı yük birimi, H73 okuma kalibrasyonu, H74 kanca zorlaması — hiçbir depoda yok, H75 E10 listesi); kısmi H33 (kaynak bekçisi + deneme hükmü dersi; koşu sonu otopsi istemi canlı model ister), H34 (şema + küratör birleştirmesi; öz-yansıma komutu canlı model ister). Karşılanmış: H36 (`council`/`choose`, K29–K31). Ertelenen: beceri diyeti (H12) — sıfır-token kuralında etkisi ölçülemez, ölçüsüz değişiklik yapılmaz (`damit` kuralı); H27 exe ikonu + H39–H42 craft-libs → sahibin isteyeceği final kanıt projesi; DAG iş çalma → `cv tune` boşta şerit sinyali görünce; Codex kancası → Codex'te beceri + kalibre `cv gate --auto`.
- **Ölçü:** kod 10.496 → 11.434 satır (+938: bekçi/kalibrasyon ~470, bilgi/öz-ayar/kullanım ~470), şablon 1.475 → 1.939 (İngilizce kaplama); Node 149/149, kaos 20/20.

## 2026-11-21 · ProMax M5: gece fabrikası, Windows hijyeni, tren, Telegram (Opus 5.5)
- **Güvenilirlik (K38):** süreçler arası dosya kilidi (kara tahta; 4 ayrı süreç × 25 yazma testi), Windows `.cmd` kısayol çözümü (`npm` kabuksuz ENOENT veriyordu; `util.run`, ajan, denetim), günlükte anahtar maskeleme, makbuz–komut özeti bağı (komut değişince eski PASS kanıt değil), `git status` kırpma hatası (ilk satırın dosya adının ilk harfi kesiliyordu; 2 yerde).
- **Fabrika:** `cv delegate train` (birlikte derle/test, ikiye bölerek bozanı bul, `.train-fix.md`, yalnız ileri sar, testin depoyu değiştirmesini yakala), `cv delegate note` (çalışan işe sahip notu), BITTI artık son `cv check` turuna bağlı, `cv watch` → `.evrim/STATUS.md` (neden bekliyor: yoğun saat yerel saatle, bütçe, API devri). **Telegram:** bitince bir kez; yalnız yetkili sohbet; `kapat` tek kullanımlık kodla; `.evrim/telegram.json` + `STATUS.md` git dışı (göçle eklenir).
- **Keşif:** incelenen: craft-anything `platform/src/{process,which,sync}.rs` (Process garantileri, npm kısayolu, `printable_command`, kilitlenmeyen kilit), `pitfalls` (Building and running; "Atomic replacements still lost concurrent..."); OMK `durable-file-lock-{storage,owner,stage,cleanup}.ts`, `specs/099`; LoopTroop `finalTest/fileEffectsAudit` fikri, `server/git/`. Uygulanan: H21, H23, H49, H54 + yeni H67–H69; kısmi H16 (verify PASS → tren → ana dal kapısı), H28 (ortam > git dışı dosya; işletim sistemi anahtarlığı bağımlılıksız mümkün değil), H29 (kısayol, maskeleme, sınırlı bekleme; uzun girdi zaten dosya/HTTP). Karşılanmış: H30 (makine çapı yuvalar), H31 (rezervuar, K32). Ertelenen: H27 exe ikonu → M6 final kanıt paketlemesi; DAG iş çalma → M6 (öz-ayar, boşta şerit telemetrisi gösterirse; kilit artık var).
- **Ölçü:** kod 9.908 → 10.496 satır (+588); Node 127/127.

## 2026-11-21 · ProMax M4: premium müşteri akışı + çalışan Rust iskeleti (Opus 5.5)
- **Alt-metin motoru (K37, `core/intent/`):** `cv intent` tür + söylenmeyen beklentiler (8 tür katalog, `[E:id]`) + ≤7 seçenekli soru (istekte cevaplanan sorulmaz, "X gibi" ayrı) + self-test adımları → `docs/INTENT.md`; `cv intent coverage` planı kapsamsızken durdurur. `cv-init` §2b: kart → az soru → boş maket → "Anladığım şu" + görüntü → bitti sözleşmesi (teslim kapsamı ilkesi) → kapsam.
- **Rust iskeleti (`cv stack`, `templates/stacks/rust-egui/`):** Motor/Depolama/Arayüz, `--screenshot`, `--self-test`, bölünmez kayıt, taşınabilir mod, okunamayan dosyayı koruma, sürümlü biçim, konsolsuz `+crt-static`, DX12 + WARP izi; eframe =0.37.0. **Gerçekten doğrulandı:** `cargo build --release` 10,7 MB tek .exe, `cargo test`, `cv check` GEÇTİ (katman + pencere + 4 adım). Katman denetimi kendi şablonumuzda PNG yazımını arayüzde yakaladı (düzeltildi); gerçek derleme testi `cv check`'in programı derlemeden önce aradığını yakaladı (düzeltildi). Beceriler `desktop-design`, `clean-architecture`, `rust-desktop` (tr+en). `cv doctor --install-deps [--yes]` (Git, Rust + C++ derleme araçları, WebView2; tek onay, winget).
- **Keşif:** incelenen: LoopTroop `server/prompts/index.ts` (PROM4 görüşme, PROM5 kapsam); craft-anything `apps/craft-anything/src/{main,start_guard}.rs`, `packaging/windows/`, `docs/design-system.md`, `pitfalls.md` (Design + Building), `rebuild/kinds/screenshot.rs`; eframe/egui/egui-wgpu 0.37 kaynakları (`App::ui`, `request_screenshot`, `WgpuSetupCreateNew`); metaswarm teslim kapsamı. Uygulanan: H22 (görüşme ilkeleri + kapsam; PROM tam PRD/iş parçası hattı yerine INTENT → ROADMAP → tarifler, DAG zaten var), H24, H25 (katalog), H37, H38 + yeni H63–H66. Kısmi H26 (iskelet politikaları taşıyor; craft-libs belgeleri taşınmadı). Ertelenen: H23 dosya etkisi denetimi → M5 (gece final testi); H27 exe ikonu + H28 anahtar saklama → M5 (paketleme, Telegram belirteci); H39–H42 craft-libs docking/kittest/control/MCP → M6 final kanıt projesi (mini Obsidian; çatallı egui sürüm denemesi orada, E17).
- **Ölçü:** kod 9.554 → 9.908 satır (+354), şablon satırı 739 → 1.475 (Rust iskeleti + katalog; çekirdek sayımına girmez, E12); Node 121/121 (+ `CV_TEMPLATE_BUILD=1` gerçek derleme 7/7).

## 2026-11-21 · ProMax M3: masaüstü uygulama denetimi + lisansa göre referans kipi (Opus 5.5)
- **`cv check` (K36, `core/check/`):** derle → bildirilen programı bul (Cargo `default-run`/pencere paketi, `finalForm.deliverable`, `check.program`) → `--screenshot` (bağımlılıksız PNG + boş ekran + SSIM; referansa benzerlik yalnız `referenceGate` ile kapı) ya da konsol vakaları (iki koşu) → `--self-test` adımları → `check.json` (≤20 iddia). Değişmeyen geçmiş tur geçerli (içerik parmak izi). Ajan `run(check)` (tur 0); `vision` sağlayıcıya görüntü düşük ayrıntıda (E4). Config `check` bloğu + `vision` (göçle eski projelere).
- **Lisans kipi:** `cv ref license <klasör>` → adapt / ideas-only / clean-room (+ `--birebir`); MPL dosya düzeyinde copyleft sayılır.
- **Keşif:** incelenen: craft-anything `ai/src/rebuild/` (`check.rs`, `kept_check.rs`, `self_check.rs`, `kinds/{self_test,screenshot,runs,app}.rs`), `engine/src/{self_test,outputs}.rs`, `engine/src/tools/web_common.rs` (resize, SSIM, decode), `workspace.rs` (Claim); metaswarm `skills/visual-review` (Playwright/web → kapsam dışı, E12). Uygulanan: H15, H17, H18, H19, H20 + yeni H58–H62; kısmi H13 (sonuçta `confidence: "observed"` + iddialar; kanonik SHA-256 kimlik → M6 bilgi deposuyla). Ertelenen: H21 sahip notu kutusu → M5 (gece fabrikası); kurulu kapalı kaynak programın penceresini yakalama + UI ağacı → M4 (referanstan yeniden kurma akışı). **E18:** yerel `self_test.rs` hükmü ters (adımlar kalırken "geçti") — biz belgelenen anlamla port ettik, testle kilitli.
- **Ölçü:** kod 8.908 → 9.554 satır (+646; `core/check/` 5 dosya); Node 114/114.

## 2026-11-21 · ProMax M2: ucuz model motoru + API bitince ana modele devir (Opus 5.5)
- **Önbellek ve bağlam (K35):** `context.js` araç çıktısını baş+son keser, bütçe aşılınca tek dönemde kısaltır/özetler (sistem+tarif+son 12 dokunulmaz); istekler adım adım öneki uzatır (test). Düşünmede `temperature` yok, `delegate.effort` (keşif/ask `low`). Koşullu keşif + kod haritası (`repomap.js`, `cv delegate map`). `cv cycle begin --task` diyeti (`--all`).
- **Ajan:** bulanık `edit_file` (`edit-diff.js`, en yakın satır ipucu, çakışan sayım), okumadan/bayat dosyaya yazmama, kilitli kabul testi (`Acceptance:`/`Acceptance-Cmd:`, verify kırmızı→yeşil), başarısız koşu günlüğü (`state/delegate/failures/`). **API devri:** bakiye/anahtar hatasında şerit `api-handoff.json` yazar, kalan işler `handoff`, `choose` 12 saat yedeğe yönlendirir, `cv delegate api-ok`. `cv bench compare <a> <b>` (0 token). Göç: `contextBudget`/`effort` eski projelere eklenir (test).
- **Keşif:** incelenen: OMK `deepseek-harness.ts`, `tools/edit-diff.ts`+`edit-occurrences.ts`, `adaptive-effort.ts`, `compaction-gate.ts`, `finish-check*`, `deliverable-guard.ts`, specs 018/032/037/051/066/090/099/107/111/113/115; craft-anything `ai/src/{context,failure_log,window,pace}.rs`, `agent.rs` (trim/cut kullanımı). Uygulanan: H6, H7, H10, H14, H50 + yeni H51–H53, H56; kısmi H9 (çağrı türüne göre efor; koşu içi sınıflandırıcı OMK'de de ölçülmemiş). Ertelenen: H8 sayısal sınır/teslim koruması → M4 (bitti sözleşmesi); H11 uygulanmaz (ajanda kabuk yok, sabit build/test, `safeRel` var); H12 + beceri diyeti → M6 (tam İngilizceyle tek geçiş); H13, H15 → M3; H16, DAG iş çalma → M5 (H49 kilidi gerek); H54 makbuzu kabul komutu özetine bağlama → M5; H55 bitiş onayı → yazarı da kanıtsız diyor, kabul testi yeterli. `tests/agent-quality.test.js` + `bench/history` sahip onaylı `bench:` commit'i ister → beklemede.
- **Ölçü:** kod 8.362 → 8.908 satır (+546: dört yeni modül); Node 108/108.

## 2026-11-21 · ProMax M1: 11 doğrulanmış hata + veri kayıpsız güncelleme (Opus 5.5)
- **Hatalar (K34, `tests/fixes.test.js`):** thinking isteği her zaman kabul edilir biçimde (`prepareMessages`), boş `tools` gönderilmez; bakiye/anahtar hatası beklemeden yedeğe, 429 `Retry-After`; `exit 1` ve değişmeyen dosyada tekrar okuma döngü sayılır, durgunluk izi süre/PID'den arınık; şerit planı bağımlı ve kapsamı örtüşen işleri aynı şeride koyar, bağımlı iş önkoşul dalıyla başlar; `fix`/`scout` iş dalına geçer; tren notu (`.train-fix.md`) geri geldi; `cv init` üst depoya commit atmaz; doğrulayıcı test bildirimini ve ajanın kendi testini kanıt saymaz; derleme/test betikleri ucuz modele yasak (ders 30); `journalTail` 2. argüman, `tarifler`→`docs/tasks`, council `deepseek-flash`; şablona `Scope:`/`Depends-On:`. Node/Deno ortak test komutu (eski 91/92).
- **Göç (K33, `core/cli/migrate.js`, `tests/migrate.test.js` + gerçek v1.0.24 örnek proje):** önizleme → `.evrim/backups/` yedek → işlemsel uygulama → config denetimi; `--rollback` birebir geri getirir; config birleştirilir (sahibin değerleri kalır), bozuk/yeni şemalı config'e dokunulmaz; üç platformun becerileri + `loop.md` güncellenir. Atomik yazıcı Windows kilidinde yarım dosya bırakmaz, git hiç soru sormaz.
- **Keşif:** incelenen: craft-anything `engine/versioned.rs`, `setup/{plan,config}.rs`, `platform/fs.rs`, `ai/failure.rs`, `docs/pitfalls.md` (dosya/test/ajan bölümleri); craft-libs `crates/atomic`; OMK `atomic-session-file.ts`, `durable-file-*`, `keybindings-migrate.ts`, `specs/090`; LoopTroop `server/git/runCommand.ts`; metaswarm `skills/migrate`. Uygulanan: H1–H5 + yeni H43–H48. Ertelenen: H49 süreçler arası dosya kilidi (kara tahta/şerit durumu) → M5; H50 `err.kind` ile ana modele otomatik devir → M2.
- **Ölçü:** çekirdek `core/` JS 7.446 → 7.983 satır (+537; göç motoru 270). Doğrulama: Node 101/101, Deno aynı takım.

## 2026-11-14 · 8 depodan güvenlik, kota, dağıtım ve hafıza yükseltmesi
- **Güvenlik ve FS (`consilium`, `LoopTroop`):** atomik `writeJson`/`writeText` ve `.corrupt` kurtarma, `extractJson`, büyük-küçük harfe duyarsız genişletilmiş `ALWAYS_FORBIDDEN`, `realInside` symlink/junction koruması, genişletilmiş `SECRET_RES` ve `.git` yokken `privacy.js` taraması; `cv adopt` `"kalır"` belgeler için `.new` üretme hatası giderildi.
- **Kota ve hafıza (`ccusage`, `metaswarm`):** `core/metrics/blocks.js` ile yerel 5 saatlik blok ve `burnRate` kestirimi (`cv gate --auto`, `cv cycle begin` yedeği), `round.js` alt-ajan token ölçümü, seçici ders enjeksiyonu (`primeLessons`, `cv cycle prime`) ve `cv status` telemetrisi.
- **Dağıtım motoru (`zeroshot`, `metaswarm`, `omk`, `consilium`, `mco`, `bottleneck`):** `cv delegate verify` bağımsız `PASS|FAIL` doğrulama + `treeSha` makbuzu, SHA-1 durgunluk devre kesici, üstel geri çekilmeli yedek model merdiveni, XML `<prior_work>` ve `git add --` güvenli evreleme, DAG dalga zamanlayıcı (`Depends-On:`) ve öncelikli FIFO + rezervuar slot havuzu; kararlar `K29–K32`.

## 2026-11-12 · claudevrim: indir, init, merhaba (Opus 5.5)
İndirilen başlatıcı `claudevrim` (Releases'tan exe; kendini kurar, PATH, paketi GitHub'dan çeker, makine becerisi). `claudevrim init`: git init, ilk commit, `kurulum: bekliyor`; ilk mesajda `cv-init` keşif görüşmesi (sorular, yeniden sorma, başmimar planı, nereye yazacağına kendisi karar verir), sonunda "yeni oturum, merhaba, `/loop başla`". İki evrensel katman: paket + `~/.claudevrim/evrensel/`, projede birleşik `.evrim/evrensel.md`, çevrim başında basılır. Uzun oturum hatırlatması. Yayın: `.github/workflows/release.yml`.
Doğrulama: 74/74 test; derlenmiş exe ile geçici evde gelistirici → init → status uçtan uca.

## 2026-11-12 · Sıfır açıklamayla başlangıç (Opus 5.5)
Giriş noktası tek: README beş bölüm (ne, kurulum, günlük kullanım + çevrim + kapılar, evrim kuralı, komutlar); paket ve proje şablonuna `CLAUDE.md` (`@AGENTS.md`), şablon AGENTS.md'ye `## claudevolution` (ders kuralı döngü dışında da, push ayrımı). `cv doctor` bölüm yoksa uyarır. Push yasakları paket istisnasını söylüyor; ARCHITECTURE/OWNER_GUIDE/KULLANIM eskileri düzeltildi, kuruluş belgeleri "Tarihçe" işaretli. `lesson.test.js` cmd'ye tırnaksız `>` verip kökte `%39` dosyası üretiyordu: düzeltildi.
Doğrulama: bağlamsız ajanlara 7 soru (`tests/docs.test.js` > `COLD_START`). Önce: kurulumun kaynağı yok, döngü dışında `cv lesson` belirsiz, push çelişkisi. Sonra Sonnet ve Haiku 7/7.

## 2026-11-12 · İlk gerçek evrimler + Atlas göçü (Opus 5.5)
`cv evolve` gerçek adaylarla iki kez çalıştı: v1.0.1 (yedek varsayılanı `self`), v1.0.2 (otonom döngü başında Remote Control); ikisi de ölçülüp push edildi. Atlas `cv adopt --apply` ile göçtü (develop bfdd906). Bilinen hata (düzeltildi: 2026-11-14): adopt, "kalır" denen var olan belgeler için de şablon `.new` bırakıyordu (14 dosya, elle silindi).

## 2026-11-12 · v1.0 iş 4: cv evolve + STANDARD (Opus 5.5)
`cv evolve` (Goodhart kapısı, adayın kendi ölçümü, gizlilik taraması, sürüm, CHANGELOG, push), `damit` becerisi buna bağlandı, `docs/STANDARD.md`. Test koşucusu bozuk dosyayı artık atlamıyor. 60/60. K28.

## 2026-11-12 · v1.0 iş 3: canlı kat (küçük) (Opus 5.5)
`bench/fixtures/mini` + 4 iş (1 tuzak) + gizli denetçi `bench/checks/mini.js`, `cv bench --live` (API, tavan $0,10, yoğun saatte koşmaz). Bu oturumda canlı koşulmadı; sahte modelle 3 test. 55/55. K27.

## 2026-11-12 · v1.0 iş 2: kaos senaryoları + cv bench (Opus 5.5)
20 senaryo `bench/chaos/` (0 token), `cv bench` (A+B, sonuç dosyası, temel çizgi, karşılaştırma), ilk baseline; otonom becerisine "kapanışta soru/düğme yok" kuralı. 52/52. K26.

## 2026-11-12 · v1.0 iş 1: yedek iş dağıtımı (Opus 5.5)
`cv delegate which|brief`, `delegate.fallback` + `subagentModel`, doctor raporu, calis/otonom (tr+en) yedek yolu, 3 test (49/49). K25.

## 2026-11-12 08:52 · Eksik listesi bitti: HAZIR (Opus)
8 madde kapandı, 7 bitiş şartının hepsi geçti (REVIEW.md), testler 46/46. Kota: 5 saatlik pencere %19, haftalık %43. Sıradaki: sahibinin onayıyla Atlas'a `cv adopt --apply`, sonra iki yerel eklenti ve ilk damıtma.

## 2026-11-12 08:51 · 8. İngilizce beceriler (Opus)
`skills/en/{durum,calis,otonom,damit,cv-init}`: aynı ad ve komutlar, `cv` kodları çevrilmedi. tr/en eşliğini denetleyen test, 46/46. K24.

## 2026-11-12 08:49 · 7. probe/reference (Opus)
`cv probe` (eklenti, zaman sınırı, çıktı kesme, ekran adı) + `cv ref name|index|compare` (ad kuralı, indeks, yan yana HTML). 3 yeni test, 45/45. K23.

## 2026-11-12 08:47 · 6. core README'leri (Opus)
`core/{delegate,probe,reference}/README.md` yazıldı (metrics 1. maddede); eklenti arayüzleri, kayıt biçimleri, ad kuralı. Yer tutucu kalmasın testi, 42/42. K22.

## 2026-11-12 08:45 · 5. METHOD (Opus)
`docs/METHOD.md`: iş bölümü, paket düzeni, bağlam, ölçüm, değişmez kurallar, deney, otonomi, evrim; proje adı yok. Eşikleri config'e bağlayan test, 41/41. K21.

## 2026-11-12 08:44 · 4. ders sütunu (Opus)
INVENTORY §4 tablo oldu: 16 dersin her biri için "nereye gitti" (15 kod/beceri/şablon, 1 yalnız DERSLER). Hücrelerdeki yolları denetleyen test, 40/40. K20.

## 2026-11-12 08:43 · 3. OWNER_GUIDE (Opus)
`docs/OWNER_GUIDE.md`: kurulum, bilgisayar ayarları, başlatma, "ne yaptın", döngü öldü mü, durdurma; komutsuz sade Türkçe. Sayıları config'e bağlayan test, 39/39. K19.

## 2026-11-12 08:41 · 2. cv adopt (Opus)
`cv adopt [--dry-run|--apply] [--out]` + `docs/examples/ornek-proje-adopt-plan.md` (70 satır; Atlas'a yalnız --dry-run, git temiz kaldı). 3 yeni test, 38/38. Karar K18.

## 2026-11-12 08:38 · 1. cv round (Opus)
`core/metrics/round.js` + `cv round start|end|add|show|table`: Atlas tur ölçümünün genel hâli, alanlar `core/metrics/README.md`'de. 3 yeni test, 35/35. Karar K17.

## 2026-11-12 05:50 · Opus inceleme
Fable işi incelendi: 7 şarttan 4 geçti (init, testler, ad temizliği, kişisel bilgi), 3 eksik (adopt, OWNER_GUIDE, ders sütunu). Karar DEVAM; liste `docs/REVIEW.md`. Opus saat başı birer adım sürdürür.

## 2026-11-12 05:15 · v0.1.0 kurulum, limit freninde durdu (Fable 5.2)
5 saatlik pencere %76'ya geldi (istem sınırı %75); oturum kuralı gereği durdu. Doğrulama: `deno run -A tests/run.js` → 32/32 (bu makinede Node yok, Deno var; bkz. DECISIONS K1). Kararlar: `docs/DECISIONS.md` K1-K16.
- **Biten:** şablonlar (3.4), Türkçe beceriler `durum/calis/otonom/damit/cv-init` (3.3), otonomi çekirdeği: kapılar, kilit, proje payı, hafıza özeti, çevrim, kurtarma (3.2), CLI `init/doctor/status/gate/lock/cycle/recover` (3.1), evrim `distill/update` (3.5), ucuz model ajanı + ayrık şeritler + `builtin:crlf` eklentisi (3.2 delegate), testler.
- **Yarım / yok:** `cv round` (core/metrics; `calis` ve `durum` becerileri bu komutu çağırıyor, `cv status` yokluğunu hoş görüyor), `cv adopt` ve `docs/examples/ornek-proje-adopt-plan.md`, `cv ref` + core/probe + core/reference, İngilizce beceriler, `docs/METHOD.md`, `docs/OWNER_GUIDE.md`, INVENTORY §4'e "nereye gitti" sütunu, bitti ölçüsü 4 ve 7'nin grep kanıtı, `core/{delegate,metrics,probe,reference}/README.md` hâlâ yer tutucu. Şeritlerin gerçek ayrık süreç başlatması (`cv delegate batch`) ağ ve anahtar istediği için denenmedi; yalnız ajan döngüsü sahte modelle sınandı.
- **Sıradaki (bu sırayla):** core/metrics/round.js (Atlas `scripts/round.js` genel hâli + alan belgesi) → `cv adopt` + Atlas planı → OWNER_GUIDE → METHOD → INVENTORY sütunu + grep kanıtları → probe/reference → İngilizce beceriler. Sonra Opus: Atlas'a `cv adopt --apply` ve ilk damıtma.

## 2026-11-12 03:40 · v0 temel (Opus 5.5)
Envanter (`docs/INVENTORY.md`), mimari taslak, README, evrim tohumu (16 evrensel ders), boş çekirdek klasörleri ve Fable istemi (`docs/FABLE_PROMPT.md`) yazıldı. Kod yok. Sıradaki: sahibi temiz bir Fable 5.2 oturumunda FABLE_PROMPT.md'yi çalıştırır.
