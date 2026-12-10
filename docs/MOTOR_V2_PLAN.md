# MOTOR v2.0.0 PLANI — fabrika gibi motor

> Amaç: claudevolution motorunu (paket çekirdeği) v2.0.0'a çıkarmak — kusursuz, ölçülü,
> kendi kendini kandıramayan bir fabrika. Ofis (egui) bu planın **dışındadır**; Ofis v3,
> motor v2 kabul ölçütleri tutunca başlar. Bu dosya sahibin isteğiyle açılan plan kaydıdır;
> paket kuralı ("yeni plan dosyası açılmaz") bu dosya için sahip kararıyla istisnadır.
> Bu plan `evrim/motor-v2-plan` dalında commit'lidir; ilk dalga paketleriyle birlikte evolve edilecektir.

> **Üstüne yazıldı 10.12.2026 (sahip emri "başla"):** Sıra değişti — Ofis v3 artık motor v2
> bitmeden beklenmeyecek; Ofis işleri motor dalgalarıyla **paralel** koşar (ayrı repo/fork,
> dosya çakışması yok). Ofis için **tek-exe kısıtı kalktı** (paketli klasör kurulumu kabul;
> motor tarafında tek-exe/üretim kapıları aynen geçerlidir). Kalan B–E dalgaları A bitince
> aynı oturumda sıralı açılır; amaç tek oturumda v2.0.0 + Ofis giydirme kapanışıdır.

## 0. Şu anki durum (v1.0.40)

- Sürüm 1.0.40 yayında; test sayısı 401 (Tier A) + 20 kaos (Tier B); baseline yeşil.
- Bitti: temizlik/blokajlar, yol aşımı, makbuz fail-closed, parser/sync güvenliği,
  güvenilir evolve ölçümü, kilit/kapı/bekçi/paylaşım sertleştirme, filelock yarış düzeltmesi,
  token bağlam taşıma + toleranslı ledger + repomap'in coder'a verilmesi, filo adım-0 + veto,
  adaptive intent, beyan defteri, stack config kablolama, ui-kit tokenları, health şablonu,
  3 yeni library becerisi, komut listesi tek kaynağı, ölü export temizliği, council maliyeti,
  doküman uyumu.
- Repo: tracked ~5 MB / 616 dosya; çalışma ağacı (yerel arşiv hariç) ~14 MB.

## 1. Nasıl deneyeceksin? (kullanıcı yolu)

1. Paketi güncelle: `claudevrim guncelle` (makine paketi senkronlanır, makine becerileri tazelenir).
2. Projede uygula: proje klasöründe ` .evrim/cv.cmd update --apply` (yedek önce alınır;
   geri alma `cv update --rollback`). Veri/ayar kaybolmaz; yeni beceri, komut ve config
   anahtarları eklenir.
3. OpenCode'da dene: proje klasörünü aç, **"merhaba"** de. Proje `AGENTS.md`'si native okunur;
   beceriler `.claude/skills` altından Claude-uyumluluk yoluyla görünmelidir (doğrulama adımı Dala E1).
4. Kısa duman listesi (token yakmaz):
   - `cv status` — tur/kota/şerit özeti
   - `cv delegate which` — SAGLAYICI satırı + yeni FILO satırı
   - `cv statement list` — beyan defteri (boşken boş döner)
   - `cv intent "küçük bir not uygulaması" --adaptive --json` — karmaşıklık + ilk soru partisi
   - `cv doctor` — kurulum denetimi
   - `cv check` / `cv bench` — uzun sürer; yalnız bilinçli koş (Tier A tek başına ~10 dk)

### Native platform desteği gerçeği

| Platform | Makine becerisi (setup) | Proje becerileri (init/update) | Kota bekçisi | Not |
|---|---|---|---|---|
| Claude Code | Var | `.claude/skills` | Var (kanca) | Tam destek |
| Codex | Var | `.codex/skills` | Yok (guard yalnız Claude kancası) | E2'de eşdeğer aranacak |
| Antigravity | Var | `.agent/skills` + workflow | Yok | `/goal`/`/schedule` akışı var |
| **OpenCode** | **Yok** | **Native hedef yok** (`.claude/skills` uyumluluğu bekleniyor) | Yok | **Eksik E1: `.opencode/skills` hedefi eklenecek; o zamana dek AGENTS.md + CLI yolu çalışır** |

OpenCode adapter modülü (core/adapters/opencode.js) motor içi araç/izin çevirisi içindir;
kullanıcıya beceri kurulumu yapmaz. Bu ayrım bilinerek E1 planlandı.

## 2. Kalan eksikler (motor açısından, numaralı)

### Bütünlük ve güvenlik
- **B1.** Makbuz HMAC imzası yok (fail-closed var, imza yok; elle hesaplanmış imzasız/geçersiz
  makbuz hâlâ reddedilmeli — 2a yapıldı, 2b duruyor). Anahtar yeri kararı: makine yerel dosyası.
- **B2.** Tier A, adayın `tests/run.js` çıktısındaki sayımı okur; sahibi onaylı modda aday
  test koşucusunu sahte satır basacak şekle sokabilir (artık risk). Çapraz denetim yok.
- **B3.** `cv lesson` `source` etiketi gizlilik taramasından geçmiyor (alan serbest metin).
- **B4.** `knowledge.jsonl` bozuk satırları bir sonraki yazımda sessizce düşüyor.
- **B5.** `efficiency-lab` üç-yönlü birleştirmede tip zorlaması farklı nesneleri "aynı" sanıyor.
- **B6.** Gizlilik desenleri dar: önek siz anahtarlar, Bearer/parola atamaları,
  tek-etiketli alan adları, UNC yolları kaçıyor.
- **B7.** `saveState` kilitsiz oku-değiştir-yaz (foreground + şerit aynı göreve yazarsa ezilme).
- **B8.** `claudevrim` sync davranış testi yok (kaynak-metin denetimi var, alt-süreç testi yok).
- **B9.** Doctor çıkış sözleşmesi dağınık (çoğu bulgu exit 0; `--run` bozuk config ile koşuyordu — düzeltildi, genel sözleşme merkezileşecek). Ayrıca `init --lang en` ara mesajları Türkçe kalıyor; kullanım hataları stdout/stderr ve doğrulama sırası açısından komuttan komuta değişiyor (cycle/ref).

### Test altyapısı
- **T1.** Tam koşu evolveda 15-25 dk sürüyor; shard/paralel koşucu yok (segment koşmak pratik yol).
- **T2.** `core/cli/*` sarmalayıcılarının çoğu doğrudan `run()` testine sahip değil.
- **T3.** Zamanlama testi (council paralel) yük altında hâlâ hassas; deterministik tasarım yok.
- **T4.** Gerçek şablon derleme kanıtı (`CV_TEMPLATE_BUILD=1`) bu turda koşulmadı; `theme.rs` derlemesiz.
- **T5.** `bench/history` arşivi ve `tests/agent-quality.test.js` yok (bench/ değişikliği ayrıca bildirilir).
- **T6.** Canlı katman (Kat C) baseline'da yok; canlı davranış iddiası senaryo modele dayanıyor.
- **T7.** `core/lib/secrets.js` doğrudan testsiz (dolaylı sınanıyor).

### Motor bağlama
- **M1.** Üç zamanlayıcı ayrı yaşıyor: filo `planTasks`, şerit `planLanes`, proje yöneticisi.
  Tek karar verilmeden birleştirilemez; kopya `scopesOverlap` iki yerde.
- **M2.** Doğrulayıcı aynı aileden modeli kullanıyor; çapraz-aile doğrulama parametresi yok.
- **M3.** Filo 429 sınıfları agent retry yoluna bağlı değil.
- **M4.** Council Anthropic maliyeti tahmini; ledger'a bilinçli yazılmıyor (çift sayım riski) — karar + telemetri eksik.
- **M5.** Epoch/compact sayacı var ama run kaydına alan olarak işlenmiyor (ölçüm eksik).
- **M6.** `autotune` epoch bütçesini büyüten kural gözden geçirilmedi.

### Anlama ve hafıza
- **A1.** Adaptive `--lock` fazı yok (spec yan dosyası + SHA kilidi).
- **A2.** Beyan outbox yok: yazma başarısızsa ajan "biliyorum" diyemez kuralı beceride var ama replay yok.
- **A3.** VISION.md otomatik türetme yok (beyanlar yalnız cycle özetinde görünür).
- **A4.** Harness `statement.candidate` olayı yok (UI/SDK tarafı Ofis fazı).

### Ürün ve arayüz
- **P1.** Tauri iskeleti yok (`template:false`); öneri Tauri deyip scaffold hata veriyor.
- **P2.** `cv check` Tauri'yi bulamıyor (src-tauri yolu), WebView2Loader tek-exe kapısında yok, katman taraması yanlış dizinde.
- **P3.** `kind:"web"` yok; health.js şablonu BITTI kapısında çalışır ama check turuna girmez.
- **P4.** PNG→ICO paketleyici (H27) yok.
- **P5.** craft-libs docking/control/MCP/testkit bağımlılıkları katalogda duruyor, iskelette yok.
- **P6.** Tauri screenshot sözleşmesi tanımsız (spike gerekli; olmazsa plan B: self-test + istemci ping'i).

### Platform, dağıtım, doküman
- **D1.** OpenCode native hedefi yok (bkz. bölüm 1).
- **D2.** Codex/Antigravity kota bekçisi eşdeğeri yok.
- **D3.** Başlatıcı yol çözümleme: symlink/küçük-büyük harf duyarlılığı, cmd shim `%` genişlemesi sınırları belgeli değil.
- **D4.** Komut listesi eşitliğini denetleyen test yok (tek kaynak var, kilit yok).
- **D5.** `docs/STANDARD.md` donmuş v1.0 etiketi taşıyor; kapı sayıları çok yerde tekrarlanıyor.
- **D6.** `v2.0.0` major sürüm prosedürü evolve'da yok (yalnız patch bump); şema adımı gerekirse `SCHEMA_STEPS` iskeleti boş.
- **D7.** Eski projede gerçek `guncelle` uyumluluk kanıtı (canlı koşu) yapılmadı; migrate testleri var ama uçtan uca duman yok.
- **D8.** Proje-içi eski paket kopyası uyarısı yok (`doctor` bayat kopyayı söylemez).

## 3. 50+ paketlik dalma haritası (çakışmasız) — denetim düzeltmesi: sayı 50+

> Denetim notu (v2 planı gözden geçirme): İlk hâli "40 paket" diyordu ama tablolar zaten
> 5 dalga × 10 = 50 paket içeriyordu. Denetimde bulunan ek işlerle gerçek harita **54 pakettir**
> (B11 walk tekelleştirme, C11 skills CLI, C12 propose, E11 şablon yol değişkenleri eklendi;
> B10 flaky tarama ajan paketi olmaktan çıkıp koordinatör görevine indi). Sayı simetrisi değil
> kapsama esas alındı; paralellik dalga içi ~10-12 ile sınırlı kalır (ağır test yalnız entegrasyonda).

Kural: her paket = tek worktree + tek `evrim/<ad>` dalı + **münhasır dosya sahipliği**.
Aynı dosyaya dokunan paketler aynı dalgada **paralel koşmaz**. Her dalga ~10 paket,
sonunda tek entegrasyon dalı + tek evolve. Ağır koşu yalnız entegrasyonda (koordinatör).

### Dalga A — Bütünlük (10)
| Paket | Dosya sahipliği | Bağımlılık |
|---|---|---|
| A1 HMAC makbuz | core/delegate/verify.js, tests/upgrade+night | yok |
| A2 Tier A çapraz denetim | core/bench/bench.js, core/evolve/evolve.js | yok |
| A3 lesson source tarama | core/evolve/lesson.js, core/cli/lesson.js | yok |
| A4 knowledge bozuk satır yedeği | core/autonomy/knowledge.js | yok |
| A5 efficiency-lab derin eşitlik | core/evolve/efficiency-lab.js | yok |
| A6 privacy desen genişletme | core/lib/secrets.js, core/evolve/privacy.js | A3 ile dosya ayrık |
| A7 saveState kilidi | core/delegate/agent.js (saveState bölgesi) | yok |
| A8 claudevrim sync davranışı | tests/claudevrim.test.js (+gerekirse bin/claudevrim.js) | yok |
| A9 doctor çıkış sözleşmesi + init dili + kullanım hatası | core/cli/doctor.js, core/cli/init.js (dönüş kodu + dil tablosu), bin/cv.js (usage-error tipi), core/cli/ref.js, core/cli/cycle.js (doğrulama sırası) | yok (cycle.js C6/C10 ile sıra) |
| A10 telegram token env-only | core/cli/telegram.js, core/cli/watch.js | yok |

### Dalga B — Test altyapısı (10)
| Paket | Dosya sahipliği | Bağımlılık |
|---|---|---|
| B1 shard koşucu | tests/run.js, tests/harness.js | yok |
| B2 cli testleri-1 (delegate/intent/gate) | tests/cli-delegate.test.js (yeni) | yok |
| B3 cli testleri-2 (bench/status/usage/watch/telegram) | tests/cli-*.test.js (yeni) | yok |
| B4 council zamanlama deterministik | tests/km1-verify-check-council.test.js | yok |
| B5 kilit soak testi | tests/night.test.js (ek) | Dalga A kilit işleri sonrası |
| B6 şablon derleme kanıtı | tests/factory.test.js (CV_TEMPLATE_BUILD koşusu + düzeltme) | P1 sonrası anlamlı |
| B7 bench süre telemetrisi + --json sözleşmesi | core/bench/bench.js, core/cli/bench.js (`--json` ile `--baseline`/save akışı aynı sözleşmede) | A2 ile aynı dosya → A sonrası |
| B8 secrets doğrudan test | tests/fixes.test.js (ek) | A6 sonrası |
| B9 bench/history + agent-quality | bench/ + tests/agent-quality.test.js | **ayrı commit + sahip bildirimi** |
| B10 flaky tarama koşusu (3x aynı ortam) | **koordinatör görevi** (bkz. §10) — migrate ENOENT gözlemi + council gece kilidi tekrarları burada izlenir | B1 sonrası |
| B11 walk/clamp tekelleştirme | core/lib/util.js'e tek `walkFiles`/`clamp` + init/stack/bench/usage/agent/privacy çağrılarının taşınması | **dalga içi tek başına, paralel değil** (çok dosya) |

### Dalga C — Motor bağlama (10)
| Paket | Dosya sahipliği | Bağımlılık |
|---|---|---|
| C1 planTasks/planLanes tek API | core/delegate/lanes.js, core/fleet/master-brain.js | yok |
| C2 çapraz-aile doğrulayıcı | core/delegate/verify.js | A1 sonrası (aynı dosya) |
| C3 429 köprüsü | core/delegate/agent.js (chat bölgesi) | A7 ile aynı dosya → sıra |
| C4 tek zamanlayıcı kararı | core/autonomy/cycle.js, share.js, core/fleet/project-manager.js | tasarım kararı gerekir |
| C5 adaptive --lock | core/cli/intent.js, core/intent/adaptive-interview.js | yok |
| C6 statement outbox+VISION | core/autonomy/statements.js, cycle.js, templates VISION | yok |
| C7 candidate olayı+replay | core/autonomy/cycle.js (C6 sonrası aynı dosya) | C6 |
| C8 koşu sonu otopsisi + öz-yansıtma (H33/H34) | core/autonomy/knowledge.js (kaynak bekçisi zaten var), core/autonomy/autotune.js, cycle prime istemi | yok |
| C9 autotune epoch kuralı | core/delegate/context.js, core/autonomy/autotune.js | yok |
| C10 cycle diyeti varsayılanı | core/autonomy/cycle.js | C6/C7 ile aynı dosya → sıra |
| C11 skills CLI (find/list/lint) | core/cli/skills.js (yeni), core/skills/registry.js+lint.js bağlantısı, bin/cv.js kaydı | yok |
| C12 yapısal evrim önericisi (propose) | core/evolve/propose.js (yeni), core/cli/evolve.js (yalnız alt-komut) | A5 efficiency-lab sonrası anlamlı |

### Dalga D — Ürün ve arayüz (10)
| Paket | Dosya sahipliği | Bağımlılık |
|---|---|---|
| D1 Tauri minimal iskelet | templates/stacks/rust-tauri/, templates/stacks.json | scaffold binary düzeltmesi (butunluk4'te var) |
| D2 check Tauri uyarlama | core/check/check.js, pe.js, program.js | D1 sonrası |
| D3 check kind:web | core/check/check.js, core/lib/config.js (kind validate) | D2 ile aynı dosya → sıra |
| D4 health verifyCmd kablolama | core/cli/intent.js (web kolu) | yok |
| D5 PNG→ICO (H27) | core/check/png.js (+cli entegrasyon) | yok |
| D6 craft-libs paketleme kararı | templates/stacks.json, templates/stacks/rust-egui/Cargo.toml | D1 ile çakışma kontrolü |
| D7 egui theme uygulama | templates/stacks/rust-egui/src/ui.rs, theme.rs | B6 kanıtı sonrası |
| D8 Tauri screenshot spike | araştırma + core/check/selftest.js sözleşme metni | D1/D2 sonrası |
| D9 doctor bayat kopya uyarısı | core/cli/doctor.js | A9 ile aynı dosya → sıra |
| D10 guncelle uyumluluk kanıtı | tests/migrate.test.js (genişletme) + duman koşusu | yok |

### Dalga E — Platform ve doküman (10)
| Paket | Dosya sahipliği | Bağımlılık |
|---|---|---|
| E1 OpenCode native hedef | core/cli/setup.js, init.js, migrate.js (SKILL_DIRS), tests/office+claudevrim | yok |
| E2 Codex bekçi eşdeğeri | araştırma + ilgili kanca/beceri dosyaları | yok |
| E3 başlatıcı yol çözümleme | bin/cv.js, bin/cv | yok |
| E4 cmd shim sınırı | bin/cv.cmd, bin/cv.ps1,__docs__ | yok |
| E5 komut listesi eşitlik testi | tests/docs.test.js | yok |
| E6 STANDARD/KULLANIM tek kaynak + TUZAKLAR | docs/STANDARD.md, KULLANIM.md, docs/TUZAKLAR.md (yeni: pitfall derslerinin tek evi) | yok |
| E7 şema v2 iskeleti | core/lib/config.js, core/cli/migrate.js | A9/D9 sonrası |
| E8 major sürüm prosedürü | core/evolve/evolve.js | A2 sonrası |
| E9 kullanıcı kitabı v2 bölümü | docs/OWNER_GUIDE.md, KULLANIM.md | E6 ile aynı dosyalar → sıra |
| E10 Ofis v3 giriş ölçütleri | bu planın Ofis bölümü (dosya açılmaz) | motor v2 kabulü |
| E11 şablon yol değişkenleri | templates/project/AGENTS.md, docs/WORKER.md, .evrim/config.json (docs yolları config'ten), core/lib/config.js ALWAYS_FORBIDDEN | E7 ile sıra |

## 4. v2.0.0 kabul ölçütleri (hepsi şart)

1. Tier A + B, boş makinede art arda 3 kez tam yeşil (flaky yok).
2. Eski proje fixture'ında gerçek `guncelle` koşusu kanıtı (B10/D10 çıktısı).
3. OpenCode içinde duman: `merhaba` → durum becerisi, `delegate which` FILO satırı,
   `statement list`, `intent --adaptive --json` (bölüm 1 listesi).
4. En az bir ürün yolu uçtan uca kanıtlı: egui şablon derleme (B6) veya Tauri (D1+D2).
5. Makbuzlar HMAC'li; imzasız makbuz reddediliyor (A1 testi).
6. Komut listesi eşitlik testi yeşil (E5); dokümanlar tek kaynak (E6/E9).
7. `propose` + `skills` komutları çalışır durumda (C11/C12 dumanı); `docs/TUZAKLAR.md` yayında (E6).
8. Metrics ağırlık hesabı tek kaynaktan (`weightOf` ortak yardımı, koordinatör işi §10).

## 5. Sıra ve ritim

A → B → C → D → E. Her dalga: 10 worktree (münhasır dosyalar) → koordinatör entegrasyon
(tricky dosyalar: core/cli/delegate.js, core/cli/intent.js, core/autonomy/cycle.js,
core/delegate/verify.js, core/delegate/agent.js, tests/run.js, tests/core.test.js —
bunlara aynı dalgada tek sahip) → segment doğrulaması → tek `cv evolve` (bench dokunulmaz,
A/B katları; B9 ayrı commit + bildirim). Test süresi yönetimi: yalnız entegrasyonda tam koşu;
paketler hafif segment koşar. Evolve çakışan ölçümler için Tier A 25 dk / dış 35 dk (v1.0.40).

## 6. Ofis v3 notu (motor dışı)

Motor v2 kabulünden sonra: egui tabanlı Ofis, OpenCode fork'u üstünde ince katman
(BUYUK_RESIM kararları). Bu plan Ofis'e kod eklemez; Ofis'in dayanacağı motor garantilerini
(beyan defteri, adaptive intent, filo, check kapıları) hazırlar.

## 7. Kapsam sınırı — bilinçli olarak v2.0.0 DIŞI olanlar

"Eksiksiz v2.0.0" iddiası bu sınırla geçerlidir; aşağıdaki maddeler geri dönüş işi değil,
kayıtlı karardır (sahip onayıyla değişir):

- **H11 komut güvenliği ayrıştırıcısı** — bilinçli ret (ajanda kabuk yok, sabit build/test + safeRel var).
- **E12 web/CDP + `cv study`** — kapsam dışı (sahip açıkça isterse ayrı evrim; D3 kind:web kapısı bundan ayrıdır, server yaşam döngüsü ürün içindir, keşif aracı değildir).
- **Final kıyas + mini-Obsidian** — sahip kararıyla atlandı.
- **H55 ilk "bitti"de onay iletisi** — bilinçli erteleme (BITTI kapısı + coverage zaten var; ayrı ileti v2 dışı).
- **Council ledger kaydı** — bilinçli yazılmıyor (API koltukları zaten ledger'da; Anthropic tahmini çift sayım olur — token-council kararı, sonuç alanlarında görünür).
- **BA/Manus/yetenekler havuzu** — triyaj kapandı (92a9791): seçilen 3 beceri library'de;
  kalanlar gerekçesiyle elendi (çekirdek kodu işi olanlar C/B paketlerinde, lisanssızlar/çakışanlar kayıtlı ret).
  Yeni beceri alımı v2 sonrası tek tek istekle olur.
- **H8 finish-check** — ayrı modül olarak kapanış sayılmaz; check kapıları (B-dalgası T6 dahil) +
  BITTI + intent coverage birlikte "bitti sözleşmesi"ni oluşturur. Bu bir tasarım kararıdır;
  ayrı `finish-check` komutu v2 kapsamı dışıdır.

## 8. Hasat kapanış tablosu (H1–H75 denetimi)

- **57 uygulandı (v1.0.25–1.0.40 içinde):** M1 H1-H5,H43-H50; M2 H6,H7,H10,H14,H15,H51-H54,H56;
  M3 H17-H21,H58-H62; M4 H22(hattın daraltılmış hâli),H24,H25,H37,H38,H63-H66; M5 H30,H31,H67-H69;
  M6 H32,H35,H36,H70-H75. (Liste `docs/PROGRESS.md` M1-M6 "Keşif" satırlarından.)
- **8 kısmi → bu plandaki karşılığı:** H9 (efor aşaması: C9 + bütçe kapıları), H13 (kanıt SHA: A1 ile
  birlikte makbuz bütünlüğü), H16 (kabul+inceleme grafı: C2 çapraz-aile), H26 (craft politika belgeleri: E6),
  H28 (önkoşul/anahtar: prereq + A10), H29 (süreç katmanı kuralları: C1), H33/H34 (C8 otopsi/öz-yansıtma).
- **9 yapılmadı:** bilinçli ret/erteleme H11, H55 (bkz. §7); paket karşılığı olanlar H27 (D5),
  H39, H40, H41, H42 (D6 craft-libs paketleme kararı — bağımlılıklar katalogdan iskelete hangi
  yolla girer, D6'da kesinleşir), H12 (skills CLI ile birlikte C11'de `skill_search` karşılığı:
  registry taraması komutla; diyet ölçümü B-dalgasında ayrıca tanımlanır).
- **1 belirsiz H57** (kabul komutu yolunda boşluk ayrıştırma): koordinatör Dalga B öncesi
  kodda doğrular; eksikse B2 cli testlerine regresyon olarak ekler (§10).
- **Kod-dışı ertelenenler:** DAG iş-çalma (C1'in konusu; tam iş-çalma kuyruğu C1 tasarım
  kararında seçilirse pakete girer, seçilmezse §7'ye işlenir), Codex kancası (E2),
  `tests/agent-quality` + `bench/history` (B9), kapalı-kaynak pencere yakalama (D8 spike'ı).

## 9. CodeRabbit kalanları eşlemesi

- Gönderilen 54 bulgunun kritik 18'i v1.0.34-1.0.40 + Dalga A ile kapanır (A1-A10).
- Önemli/öneri kalanlar: init dili + kullanım hatası (A9), bench --json sözleşmesi (B7),
  metrics ağırlık tek kaynağı (**koordinatör entegrasyon işi**, §10 — blocks/round `weightOf`
  ortak yardımı), kopya yardımcılar (B11), şablon sabit yollar (E11), STANDARD donması (E6),
  komut listesi kilidi (E5). Doküman drift'i (E6/E9) ve EN tutarlılığı butunluk4'te kapandı.
- Kalan risk notu: güvenlik bulgularının bir kısmı tasarım kararı gerektirir (A1 anahtar yeri,
  C4 tek zamanlayıcı, D8 screenshot plan B) — paketler kararı gerekçeyle kapatır veya §7'ye işler.

## 10. Koordinatör görevleri (ajan paketi DEĞİL)

1. Her dalga sonu: entegrasyon worktree'si, tricky dosya çakışmaları (run.js listesi,
   core.test.js eklemeleri, delegate/intent/cycle ana dosyaları), metrics `weightOf` tek kaynağı.
2. Her dalga: segment doğrulama → tek `cv evolve` (B9 bench değişikliği hariç bench'e dokunulmaz).
3. Dalga başı: `docs/PROGRESS.md` güncellemesi (kısa kayıt) + checkpoint tag.
4. B-dalgası başı: H57 doğrulaması, B10 flaky taraması (3 koşu aynı ortamda, rapor dosyaya değil özetle).
5. Final: v2.0.0 major bump (E8 prosedürü) + CHANGELOG v2 bölümü + README sürüm başlığı +
   `v2.0.0` tag'i + eski proje `guncelle` canlı kanıtı (D10) + OpenCode dumanı (§1 listesi).
6. Final güvenlik denetimi: tam repo gizlilik taraması + `bench/baseline.json` tutarlılığı +
   sürüm alanlarının senkronu (package.json, BUNDLE_VERSION, baseline).

## 11. Riskler ve geri dönüş

- Her dalga tek evolve ile girer; reddedilirse dal geri alınır, main kirli kalmaz (evolve garantisi).
- Worktree'ler dalga işi bitince kaldırılır; dallar entegrasyon evolve'undan sonra silinir
  (tarihçe main'de kalır). Checkpoint tag'i dalga başında atılır, push `main` ile birlikte evolve'dan gelir;
  ayrıca elle push yok (yalnız sahip emriyle yedek amaçlı istisna, v1.0.33'teki gibi kayıtlı kararla).
- Sıra bağımlılıkları: A1→C2, A2→B7/E8, A6→B8, C6→C7, D1→D2/D8, D6→D7, E6→E9: aynı dosyaya
  dokunan paketler dalga içinde seri koşar, paralel değil.
- Test süresi: suite evolveda 15-25 dk sürüyor; B1 shard sonrası hedef <10 dk. Shard, test
  dosyaları arası durumu (paylaşılan sandbox) koruyarak tasarlanır; izolasyon bozulursa B1 geri alınır.

## 12. Roadmap'te kalan tek şey: Ofis v3

Bu plan tamamlandığında motor v2.0.0 fabrika kurallariyla eksiksizdir ve geriye yalnız
Ofis (egui) kalır. Ofis v3 motor v2 kabul ölçütleri (§4) sağlandıktan sonra ayrı planla başlar;
o zamana dek Ofis fork'una (../opencode-ofis) bu plandan kod girmez.
