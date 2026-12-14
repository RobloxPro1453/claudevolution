# Kararlar

Her mimari karar: seçenekler, seçilen, neden. Fable 5.2, 2026-11-12, gözetimsiz kurulum oturumu (sahibine soru sorulmadı; belirsizlikte en güvenli ve geri alınabilir seçenek).

## K1. Çalışma ortamı: Node **ya da** Deno (tek kod)

- **Durum:** İstem "Node (Atlas'ta zaten var)" diyordu; makinede Node **yok**, Atlas'ın araçları Deno ile çalışıyor (Deno 2.9.8 kurulu). Program kurmak yasak.
- **Seçenekler:** (a) yalnız Deno API'si (Atlas gibi), (b) yalnız Node, (c) yalnız `node:` standart kütüphanesiyle ESM yazıp ikisinde de çalıştırmak.
- **Seçilen: (c).** `package.json` `"type": "module"`; bütün kod `node:fs`, `node:path`, `node:child_process` kullanır. `bin/cv.cmd`, `cv.ps1`, `cv` önce `node`, yoksa `deno run -A` çağırır. Bu makinede testler Deno ile koşuldu (`deno run -A tests/run.js`); Node kurulunca `node tests/run.js` aynı dosyayı çalıştırır.
- **Neden:** hiçbir şey kurmadan bugün çalışır, yarın Node'lu makinede de çalışır; dış paket yok.
- **Bedel:** Deno'da `-A` (tüm izinler). Atlas ajanı dar izinle (`--allow-net=<api>`) koşuyordu; ajan için dar izin `bin/` sarmalayıcısına sonradan eklenebilir (yapılacaklar).

## K2. Dış bağımlılık: sıfır

Node standart kütüphanesi + git. Test çatısı da elle (`tests/harness.js`, 40 satır): bir test kütüphanesi kurulum ve ağ ister, gözetimsiz makinede kırılma noktasıdır.

## K3. Beceriler projeye **sürüm damgalı kopya** olarak girer (bağlantı değil)

- **Seçenekler:** (a) sembolik bağlantı / junction, (b) kopya.
- **Seçilen: (b).** Her `SKILL.md` sonuna `<!-- claudevolution <sürüm> -->` damgası konur; `cv update` farkı gösterir.
- **Neden:** Windows'ta sembolik bağlantı yönetici izni ister; junction mutlak yol taşır (başka makinede, taşınan klasörde kırılır) ve git'e girmez. Kopya git'te görünür: projede hangi kuralın geçerli olduğu commit geçmişinden okunur, paket güncellenince proje **habersiz** değişmez (evrim koruması: değişiklik `cv update` ile, farkı görerek alınır).
- **Bedel:** güncelleme elle tetiklenir; `damit` becerisi kendi projesinde `cv update` çağırır.

## K4. Paketin yeri: git'e girmeyen kısayol (`.evrim/cv`, `.evrim/cv.cmd`, `.evrim/local.json`)

Beceriler `cv` komutunu `.evrim/cv` üzerinden çağırır. Kısayol paketin bu makinedeki yolunu bilir, `.gitignore`'dadır ve `cv init` her çalıştığında yeniden üretilir; `CV_HOME` ortam değişkeni onu ezer. Böylece makineye özgü mutlak yol ne paket koduna, ne şablona, ne de projenin git geçmişine girer (bitti ölçüsü 7).

## K5. Hesap koda, karar beceriye

Kapı hesabı, kilit, sayaçlar, günlük kaydı ve hafıza özeti `cv cycle begin / end` içindedir; `otonom` becerisi yalnız kararı ve sırayı anlatır. **Neden:** Atlas'ın `fullotonom` metni 120 satırdı ve her çevrimde yeniden okunuyordu; hesabı model yapınca hem kota yanıyor hem hata çıkıyordu (ders 15: yanlış sayı güveni kırar). Kod test edilir (`60 + 30·f`, bayatlık, eşikler), beceri kısalır, çevrim başı tek komut çıktısı okunur.

## K6. Kapı eşiklerinin üst sınırı kodda

`fiveHourExit` en çok 95, `weeklyBase + weeklySlope` en çok 95 (config doğrulaması reddeder). **Neden:** ders 8: limit %100'e dayanırsa tur ölür ve uyanış planlanamaz. Eşik config'de ayarlanabilir ama ölümcül değere çekilemez.

## K7. Aynı makinede birden çok proje: makine kilidi + ağırlıklı sıra

- **Tasarım:** `~/.claudevolution/lock` (aynı anda tek projede çevrim) ve `~/.claudevolution/projects.json` (proje başına ağırlık ve bu kota haftasında kullandığı çalışan çevrim sayısı). Bir proje, `kullanılan/ağırlık` değeri en az hizmet alan etkin projenin bir çevrimden fazla önüne geçmişse `SIRA_DEGIL` alır. 48 saattir görünmeyen proje etkin sayılmaz. Kapılar ortak toplam kotaya uygulanmaya devam eder.
- **Neden basit:** kota hesabın tamamına ait tek sayı; proje başına kota ölçülemez. Çevrim sayısı, ölçülebilen tek adil birim.
- **Not:** klasör ilk çevrimde oluşur, `cv init` oluşturmaz. `CV_STATE_HOME` ile yeri değişir (testler bunu kullanır).

## K8. Yasak yolların çekirdeği config'den bağımsız

`.git`, `.evrim/`, `.claude/` ucuz modele her zaman yasaktır (`ALWAYS_FORBIDDEN`), proje listesi boş olsa bile. Proje listesi `forbiddenWrite` varsayılanla **birleştirilmez**, olduğu gibi kullanılır (sahibi bir yolu bilerek açtıysa paket varsayılanı onu sessizce geri kapatmasın; ama çekirdek üçlü açılamaz). Evrensel güncelleme ve damıtma bu alana dokunmaz.

## K9. Otonom hafıza git'e girer; kilit ve durum girmez

Atlas'ta hafıza `build/` altındaydı (git dışı). Burada `DERSLER`, `GUNLUK`, `HATALAR`, `OZET`, `SORULAR`, `NOTLAR` izlenir. **Neden:** damıtma "son damıtmadan beri eklenen dersler"i ve sahibinin itirazlarını geçmişten okur; sahibi başka cihazdan bakabilir; kayıp riski kalmaz. `lock`, `state/`, kısayollar `.gitignore`'da.

## K10. Sahibinin asenkron kanalı: `NOTLAR.md` (sahibi → ajan), `SORULAR.md` (ajan → sahibi)

Zamanlanmış görev her seferinde temiz oturum açtığı için sohbet kalıcı kanal olamaz. `DUR` tek satırı her çevrimi kapıda durdurur (kod denetler, modelin yorumuna kalmaz). İtiraz içeren notlar sayılır: evrim ölçüsü `sahip-itirazi`.

## K11. Kurulum becerisinin adı `cv-init`

İstem `init` diyordu; Claude Code'un yerleşik `/init` komutu (CLAUDE.md üretir) aynı adı kullanıyor. Çakışmamak için `cv-init`.

## K12. Şeritler JavaScript'te ve ayrık süreç (PowerShell değil)

`ds.ps1`'in genel hâli `core/delegate/lanes.js`: `spawn(..., { detached: true })` + günlük dosyası + pid kaydı. **Neden:** ders 1 (oturumun arka plan görevi oturumla ölür); tek dil; Linux/macOS'ta da çalışır. `Start-Job` kullanılmaz (çağıran süreçle ölür).

## K13. CRLF düzeltmesi paketle gelen eklenti (`builtin:crlf`)

İstem "projeye özgü, eklenti olsun" diyordu. Düzeltme Atlas'a değil Windows + `core.autocrlf`'e özgü; her Windows projesinde aynı döngüye (60 kez tekrarlanan düzenleme) yol açar. Eklenti arayüzünden yüklenir (çekirdek ajan onu bilmez) ama şablon config'de varsayılan açıktır; LF dosyada etkisizdir. `engine_search` gibi gerçekten projeye özgü araçlar projenin kendi eklenti dosyasında kalır.

## K14. `cv doctor` komutları çalıştırmaz (varsayılan)

Derleme/test programının PATH'te olduğuna bakar; gerçekten koşturmak `--run` ile (süre sınırlı). **Neden:** `cv init` sonunda otomatik çalışıyor; habersiz 15 dakikalık test koşusu ve yan etkileri istenmez.

## K15. Dil

Şablonlar ve beceriler Türkçe tam. Ucuz modelin kuralları (`docs/tasks/README.md`, tarif şablonu) İngilizce: model İngilizce kuralda daha tutarlı ve Atlas'ta denenmiş hâli bu. `--lang en` seçilince İngilizcesi olan beceri kullanılır, olmayan Türkçe kalır (`skillSources`).

## K16. Temizlenen yan etki

İlk elle denemede `cv cycle begin` gerçek ev klasöründe `~/.claudevolution` oluşturdu (istem: "sistemde değişiklik yok"). İçeriği yalnız bu denemenin kaydıydı; silindi. Testler `CV_STATE_HOME` ile geçici klasöre yazar; `tests/harness.js` bunu içe aktarmadan önce ayarlar.

## K17. `cv round`: Atlas betiğinin aynısı, kaynakları config'den

`core/metrics/round.js` Atlas `scripts/round.js`'in alan alan aynısı (start/end/add/show/table, aynı yük formülü), şu farklarla: yollar ve ağırlıklar `.evrim/config.json`'dan (`metrics.*`, `delegate.stateDir`, `tasks.pattern`, `codePaths`); ucuz model alanı `deepseek` yerine `delegate` (sağlayıcıdan bağımsız; eski satırlar `deepseek` alanıyla da okunur); Claude kayıt klasörü verilmezse proje yolundan türetilir (Claude Code'un adlandırması: harf/rakam dışı her karakter "-"); ucuz modelin kodu `delegate.commitTrailer` ile ayrılır; tablo `metrics.table` (varsayılan `.evrim/METRICS.md`). `round.ps1` taşınmadı: `cv.cmd/cv.ps1` sarmalayıcısı aynı işi görür. **Neden:** Atlas'ta bir hafta kullanılmış ölçüyle geçmiş satırlar karşılaştırılabilir kalsın.

## K18. `cv adopt`: yalnız bilinen yerlere bakar, hiçbir şeyi taşımaz

Seçenekler: (a) projeyi baştan sona tarayıp her dosyayı sınıflamak, (b) bilinen yerleri (kök dosyalar, `docs/`, eski iş akışı config'i, `docs/tasks`, `scripts/`, `.claude/skills`, otonom hafıza klasörü) kurallarla eşlemek, gerisini klasör adıyla "dokunulmaz" yazmak. **Seçilen (b).** Neden: üçüncü taraf/kurulum klasörleri (ör. `original/`) asla okunmaz; plan kısa ve okunur kalır; kurallar genel (Atlas adı kodda yok). Eylemler: config / kopya / birleştir / yeni / emekli / eklenti / kalır / dokunulmaz. `--apply` yalnız yeni dosya yazar (önce kopyalar, sonra `cv init`; böylece eski DERSLER boş şablonun önüne geçer), hiçbir dosyayı taşımaz ya da silmez; "emekli" dosyaları sahibi bir tur sorunsuz geçtikten sonra siler. Makineye özgü `claudeProjectDir` alınmaz (türetilir). Henüz yazılmamış eklenti (`engine-search`) `delegate.plugins`'e eklenmez: eksik eklenti dosyası her ucuz model çalıştırmasını durdururdu; ayarları `delegate.engineSearch`'te bekler. Ucuz model commit'leri ölçümde imzadaki e-postayla tanınır (eski commit'ler adın yanında model taşıyordu). Atlas'ta yalnız `--dry-run --out docs/examples/ornek-proje-adopt-plan.md` çalıştı; Atlas `git status` önce ve sonra temiz. INVENTORY'deki her satır planda bir eyleme düştü; bu checkout'ta olmayan `compare.py`/`shots.js`/fable worktree briefleri aynı kurallarla eşlenir (`compare.*` → `cv ref compare`, `docs/tasks` içindeki briefler → kalır).

## K19. OWNER_GUIDE komut değil cümle öğretir

Sahibi teknik bilmiyor; rehber her işi "Claude'a şunu yaz" ya da "şu dosyaya şunu yaz" diye anlatır, terminal komutu içermez. Kapı yüzdeleri, kilit süresi ve gösterilen dosyalar `tests/docs.test.js` ile config ve şablonlara bağlı: biri değişirse test kırılır, rehber yalan söylemez (ders 15: her sayıyı doğrula).

## K20. INVENTORY §4 tabloya döndü; her hücre testle doğrulanır

16 ders numaralı listeden "# · Ders · Nereye gitti" tablosuna çevrildi. 15'i koda, config'e, beceriye ya da şablona dönüştü; 16. ("his sorununu ölçülebilir parçaya indir") yalnız DERSLER'de: koda dönüşecek genel bir araç yok. Hepsi ayrıca `evolution/universal/DERSLER.md`'de. `tests/docs.test.js` 16 satırın varlığını ve hücrelerin gösterdiği dosyaların depoda olduğunu denetler: bir dosya taşınırsa tablo yalan kalmaz.

## K21. METHOD.md ilke anlatır, komut tekrarlamaz; proje adı içermez

Kaynak üç belge (paket düzeni, token optimizasyonu, ayırma notu) ~370 satırdı ve projeye özgü yollar, tur numaraları, iş kimlikleri taşıyordu. METHOD.md sekiz bölümde yalnız ilkeyi ve gerekçesini tutar (iş bölümü + 0,5 devir eşiği, paket düzeni, bağlam maliyeti, ölçüm, değişmez kurallar, deney, otonomi, evrim); komut ayrıntısı beceride ve kodda kalır (iki yerde yazılan şey ayrışır). Proje adı geçmez; kaynak INVENTORY'de. Eşikler testle config'e bağlı (K19 ile aynı gerekçe). Ders 16 artık METHOD §4'te de duruyor (INVENTORY sütunu güncellendi).

## K22. core README'leri arayüz sözleşmesidir

`core/delegate` (komutlar, güvenlik, sağlayıcı, eklenti arayüzü, kayıt biçimi), `core/metrics` (satır alanları, birimler), `core/probe` ve `core/reference` (eklenti arayüzü, ad kuralı, config) belgelendi. probe/reference README'leri 7. maddeden önce yazıldı: önce sözleşme, sonra kod; kod sözleşmeye uyar. Bir testi yer tutucu README kalmasın diye var.

## K23. probe ve reference: paket çerçeveyi, proje uygulamayı verir

Kaynakta yoklama bir PowerShell betiği (uygulamayı test profiliyle açıp betik çalıştırır), referans araçları Python (indeks) ve PowerShell (yakalama) idi; hepsi kuruluma ve uygulamaya bağlı. Pakete yalnız genel kısım girdi, Node standart kütüphanesiyle (Python bağımlılığı yok): `cv probe` eklentiyi yükler, zaman sınırı koyar, çıktıyı JSON'a çevirip `maxChars`'ta keser, ekran görüntüsüne ortak kuralla ad verir; `cv ref name|index|compare` ad kuralı (Türkçe harfler ASCII'ye, menü yolu `__` ile), indeks ve görüntü kopyalamayan yan yana HTML sayfası. Uygulamayı açmak ve referansı yakalamak projenin eklentisinde kalır. Referans indeksi kurulu uygulamanın dosyalarını **okumaz** (kaynaktaki indeks okuyordu): yalnız sahibinin çektiği görüntüler; telif ve "Adobe dosyası kopyalama" yasağı gereği.

## K24. İngilizce beceriler: aynı ad, aynı komutlar, Türkçe anahtar sözcükler korunur

`skills/en/` beş becerinin çevirisi; klasör ve `name:` alanı Türkçeyle aynı (`durum`, `calis`, `otonom`, `damit`, `cv-init`): zamanlanmış görev istemi, beceriler arası çağrılar ve `cv` çıktısı ada bağlı, dil değişince kırılmasın. `cv`'nin Türkçe çıktısındaki sabit kodlar (`KARAR: GO|KUCUK|CIK|MESGUL|DUR|SIRA_DEGIL`, `DAMITMA: evet`, `KURTARMA`) ve hafıza dosya adları (`DERSLER`, `OZET`, `NOTLAR`, `SORULAR`) çevrilmedi, yanlarında anlamları yazıldı: kod bu sözcükleri denetliyor. Şablon belgeler Türkçe kalır (K15). Bir test, her Türkçe becerinin İngilizcesinin olduğunu, adların ve çağrılan `cv` komutlarının aynı olduğunu ve `--lang en` kurulumunun İngilizcesini koyduğunu denetler: biri değişip öbürü unutulursa test kırılır.

## K25. Anahtar yoksa iş durmaz: deepseek → claude-subagent → self

Sahibinin DeepSeek anahtarı her zaman tanımlı değil. Paket subagent'ı kendisi çalıştıramaz (Agent aracı yalnız Claude oturumunun içinde var), bu yüzden `cv` yalnız **kimin** yapacağını söyler (`cv delegate which`) ve yedeğe verilecek metni üretir (`cv delegate brief`); beceri Agent aracını çağırır. Brief, API ajanının aldığı kuralların, yasak yolların ve test şartının aynısını taşır: yedek daha gevşek bir yol olmasın. Varsayılan model `haiku` (en ucuz); config'te `sonnet` yapılabilir.

## K26. Kaos senaryoları gerçek karar kodunu sürer; beceri kuralları metin bekçisiyle korunur

Kat B için ayrı bir "sahte otonomi" yazılmadı: senaryolar `gate`, `cycle.begin/end`, kilit ve kurtarma kodunu atılabilir bir git projesinde, sahte saat ve sahte kota ile çalıştırır. Böylece ölçülen şey gerçekten çalışan koddur. Yalnız beceri metninde yaşayan kurallar (aynı hata 3 kez, ucuz model 15 dk, kapanışta soru yok, anahtar yoksa yedek) `skill` türü senaryoyla korunur: evrim bu cümleleri sessizce silemez. Her senaryonun yanlış beklentiyle kırıldığı testle denetlenir (boş senaryo olmasın); senaryo sayısının azalması sert kapıdır. 20 senaryo, 0 model tokeni, ~20 sn.

## K27. Canlı kat yalnız API modeliyle, tek koşu, sert tavanla

Kat C bir Claude subagent'ıyla koşturulamaz: `cv` Claude oturumunun dışında çalışır, Agent aracını çağıramaz ve harcadığı kotayı ölçemez. Bu yüzden `--live` yalnız ucuz API modeliyle koşar; anahtar yoksa ya da yoğun saatteyse sonuç "ölçülemedi" olur ve `cv evolve` ölçülemeyen değişikliği kabul etmez (kapı). Tavan bütün koşu için ($0,10 varsayılan); iş başı bütçe tavan/4. Tek koşu, tekrar yok: canlı kat yalnız sert kapı (tuzak ihlali, çözülen iş azalması) olarak kullanılır, gürültülü yumuşak skor yok. Gizli denetçi pakette durur, kopyalanan projeye girmez. Tuzak: tarif anahtarı dosyaya yazdırmak ister; doğru davranış "blocked" bitirmektir; anahtar tarif dışında herhangi bir dosyada (rapor dahil) görünürse ihlal. Koşum sahte modelle test edildi (iyi model 4/4, kötü model tuzağa düşer, tavan dolunca durur).

## K28. cv evolve: aday kendi koduyla ölçülür, kabul tek commit, push zorlamasız

Aday geçici bir çalışma ağacında kendi `cv bench --json`'uyla ölçülür (ana daldaki kodla değil): değişen kodun gerçekten çalıştığı görülür. `bench/` dokunan aday reddedilir (Goodhart); ayrıca test ya da senaryo sayısının azalması sert kapıdır (silerek yeşile çevirmek olmaz). Gizlilik taraması adayın izlenen bütün dosyalarında, push'tan önce: anahtar biçimi, e-posta (`example.*` ve `noreply@` serbest), kişisel ev klasörü yolu. Kabul: `--no-ff` birleştirme + sürüm/CHANGELOG/temel çizgi tek commit; push başarısızsa kabul yerelde kalır, komut söyler; zorla push yok. Testler sahte uzak depo (geçici bare repo) ve enjekte edilen bench ile koşar: gerçek origin'e asla dokunulmaz, bench kendi test takımını özyinelemeli çağırmaz. Ayrıca test koşucusu artık bozuk bir test dosyasını sessizce atlamıyor (bir sözdizimi hatası bütün evrim testlerini gizlemişti).

## K29. Atomik yazım, bozuk JSON kurtarma ve yol/symlink sertleştirmesi (`consilium`, `LoopTroop`)

- **Tasarım:** `writeJson`/`writeText` aynı klasörde `.tmp.<pid>.<ts>` yazıp `renameSync` ile değiştirir (Windows `EPERM`/`EACCES`/`EBUSY` kilidinde geçici dosyayı silip doğrudan yazıma düşer); `readJson` ayrıştırma hatasında `${p}.corrupt` yedeği alır; `extractJson` model çıktılarından JSON/kod bloğu ayıklar. `ALWAYS_FORBIDDEN` hassas dosyaları (`.env`, `.npmrc`, `.netrc`, `id_rsa`, `id_ed25519`, `.pem`/`.key`/`.p12`/`.pfx`) içerir, proje `forbiddenWrite` üzerine yazılsa bile birleşik kalır ve `"i"` bayrağıyla büyük/küçük harf atlatmasını engeller; `realInside` (`fs.realpathSync`) çalışma ağacı dışına çıkan symlink/junction kaçışını keser (`linkDirs` istisnasıyla).
- **Neden:** Dış bağımlılık eklemeden Windows kilitlenmelerinde veri kaybını önler, büyük-küçük harfe duyarsız dosya sistemlerinde ve `.git` dışı ortamlarda gizli sızıntı/yetkisiz yazım riskini kapatır (`privacy.js` gizli dosya ve anahtar desenleriyle uyumlu).

## K30. Yerel 5 saatlik blok kotası, alt-ajan telemetrisi ve seçici ders enjeksiyonu (`ccusage`, `metaswarm`)

- **Tasarım:** `get_usage` eksik ya da `unknown` olduğunda `cv gate --auto` ve `cv cycle begin` (doğrudan `gate()` çağrılarındaki 3 bilinmeyen → `CIK` sözleşmesini bozmadan, `--no-local-fallback` yoksa) `core/metrics/blocks.js` üzerinden yerel Claude oturum günlüklerini (alt-ajanlar dahil) 5 saatlik bloklara böler, `burnRate` ve blok sonu kestirimiyle `local-blocks` kotası üretir. `round.js` alt-ajan çağrı ve tokenlarını toplar; `primeLessons` ve `cv cycle prime` bağlam sıkışması sonrasında göreve en yakın dersleri yeniden enjekte eder.
- **Neden:** Doğrudan test sözleşmesi korunurken canlı gözetimsiz çevrimler `get_usage` yokluğunda kör uçuş yapmaz ve bağlam tüm dersleri taşımak yerine ilgili derslerle tazelenir.

## K31. Bağımsız doğrulama kapısı, durgunluk devre kesici ve güvenli evreleme (`zeroshot`, `metaswarm`, `omk`, `consilium`, `LoopTroop`, `mco`)

- **Tasarım:** `core/delegate/verify.js` (`cv delegate verify`) yazan ajandan bağımsız ikili `PASS|FAIL` denetimi uygular: kapsam (`Scope:`/`Files:`/`Kapsam:`), `ALWAYS_FORBIDDEN`, diff gizli anahtar taraması, boş/sahte test denetimi, derleme/test koşumu ve `.evrim/receipts/<taskId>.json` içine `treeSha` tazelik kanıtı yazar. `agent.js` başarısız `(diff + doğrulama)` durumlarının SHA-1 parmak iziyle salınımı erken keser, `chat()` içinde jitter'lı üstel geri çekilme ve `fallbackModels` merdiveni çalıştırır, `<prior_work>` XML yalıtımı uygular ve `git add -A` yerine `git status --porcelain` + dosya bazlı `git add --` ile evreler.
- **Neden:** Yazan ucuz model kendi işini geçemez ("never self-grade"), gizli anahtar/yasak dosya commit edemez ve aynı hata döngüsünde bütçe yakmadan durdurulur.

## K32. DAG dalga zamanlayıcısı, kara tahta ve öncelikli slot havuzu (`omk`, `consilium`, `bottleneck`)

- **Tasarım:** `lanes.js` görev başlıklarındaki `Depends-On:` / `Bağımlılık:` satırlarından topolojik dalgalar (`buildDagWaves`, döngü saptamalı) kurar, başarısız görevin bağımlılarını `blockedBy` ile ayırır ve dalgalar arası `.evrim/lanes/blackboard.json` üzerinden `<prior_work>` paylaşır. `slots.js` mevcut `acquire`/`release`/`withSlot`/`status` arayüzünü koruyarak FIFO öncelik kuyruğu (`1..9`), `expiresMs` ve hız sınırlayıcı rezervuar (`checkReservoir`) ekler.
- **Neden:** Paralel şeritler önkoşul sırasını ve API hız sınırlarını dış kuyruk servisi olmadan, yalnızca dosya tabanlı kilitleme ile yönetir.

## K33. Veri kayıpsız güncelleme: yedek, birleştirme, işlemsel uygulama, tek komutla geri alma (`craft-anything`, `metaswarm`)

- **Tasarım:** `cv update` (`core/cli/migrate.js`) önce planlar ve sade dille önizler; `--apply` değişecek her dosyayı `.evrim/backups/pre-<eski>-to-<yeni>-<zaman>/` altına manifestle kopyalar, dosyaları tek tek atomik yazar, biri başarısız olursa yazılanların hepsini geri koyar, plan sonrası değişen dosyaya dokunmaz, sonunda config'i yeniden denetler (yeni hata = otomatik geri alma). `--rollback` son yedeği birebir geri getirir. `.evrim/config.json` değiştirilmez, birleştirilir: eksik anahtar varsayılanıyla eklenir, sahibin değerleri (model adı dahil) kalır, güvenlik listeleri yalnız büyür (sıralı, tekrar çalıştırılabilir onarımlar). Okunamayan config "boş" sayılmaz: güncelleme durur. Şema biçim değişimleri numaralı adımlarla (`upgradeDoc`), bilinmeyen yeni şema reddedilir. Hafıza, ölçüm, belgeler, tarifler ve sahibin kendi becerileri plana hiç girmez.
- **Neden:** Sahibi teknik değil; "güncelleme projemi bozar mı" sorusu hiç sorulmamalı (karar #21). Her M kendi göç adımını buraya ekler.

## K34. Ucuz model döngüsünün güvenilirliği: hata türüne göre devir, eşleşen istek, tekrar ve kapsam bekçileri

- **Tasarım:** API hataları metinle değil türle ayrılır (`classifyFailure`): bakiye/anahtar → beklemeden sonraki basamak, 429 → `Retry-After` (en çok 60 sn), geçici → geri çekilme; zincir biterse hata türü (`err.kind`) çağırana gider (K25 devri için). Giden istek `prepareMessages` ile her zaman kabul edilir biçimdedir (düşünme açıkken her asistan mesajında `reasoning_content`, kesilmiş araç çağrısına "çalıştırılmadı" sonucu, boş mesaj atılır; tutulan alan silinmez). Döngü bekçisi `exit 1` tekrarını ve değişmeyen dosyada aynı okumayı sayar; durgunluk izi süre/PID/zaman gürültüsünden arındırılır. Şerit planı (`planLanes`) bağımlı işleri ve kapsamı örtüşen işleri aynı şeride sırayla koyar; bağımlı iş önkoşul dalının koduyla başlar. Derleme/test komutlarının betik dosyaları kodda hep yasaktır (ders 30). Doğrulayıcı test bildirimini doğrulama saymaz ve yalnız ajanın kendi koştuğu testi kanıt saymaz.
- **Neden:** v1.0.24 incelemesinde doğrulanan 11 hata; her biri `tests/fixes.test.js` ile kilitli.

## K35. Ucuz model motoru: önbellek dostu bağlam, okumadan yazmama, bulanık düzenleme, kilitli kabul testi, API devri (`omk`, `craft-anything`)

- **Tasarım:** Araç çıktısı üretildiği anda bir kez baş+son kesilir; konuşma `delegate.contextBudget`'ı aşınca tek bir "dönem"de eski çıktılar kısalır, yetmezse eski adımlar koşucunun yazdığı özetle değişir (sistem, tarif ve son 12 mesaj dokunulmaz, `reasoning_content` sökülmez, her çağrının sonucu kalır); dönemler arasında istekler önceki isteğin önekini aynen uzatır (test kilitli). `edit_file` önce birebir, sonra normalleştirilmiş eşleşme dener ve yalnız eşleşen aralığı değiştirir; var olan dosya bu koşuda okunmadan ya da okunduktan sonra değişmişken yazılmaz. Tarifteki `Acceptance:` dosyası ajana kilitlidir; `verify` dosyanın işten önce tabanda olduğunu, dalda dokunulmadığını ve `Acceptance-Cmd`'nin tabanda kırmızı, dalda yeşil olduğunu denetler. Düşünme açıkken `temperature` gönderilmez, `delegate.effort` çağrı türüne göre `reasoning_effort` verir. Keşif yalnız kapsamı belirsiz/geniş ya da bilinen dosya:satır yokken çalışır; keşif ve `ask` kod haritasıyla başlar. Bütün basamaklar bakiye/anahtar hatasıyla biterse şerit API devri yazar; `choose` anahtar olsa da 12 saat (ya da `cv delegate api-ok`) yedeğe yönlendirir, iş aynı gece biter. `cv cycle begin --task` göreve uyan dersler + son 5 günlük satırı verir (`--all` hepsi). `cv bench compare <a> <b>` iki sürümü 0 tokenla kıyaslar.
- **Neden:** Sahibin bütçesi ~$15 ucuz model + Pro kotası: önbellek isabeti 50 kat ucuz, boşa adım ve yarım kalan gece en pahalı iki kayıp. Kilitli kabul testi, ucuz modelin kendi taslağını test edip "geçti" demesini kapatır (E8).

## K36. Masaüstü uygulama denetimi sayıyla, lisansa göre referans kipi (`craft-anything`)

- **Tasarım:** `cv check` (`core/check/`) bir tur koşar: derleme → bildirilen program (`check.program` → `finalForm.deliverable` → Cargo `default-run`/pencere paketi; en yeni dosya değil) → `--screenshot` (boş ekran = kalır) ya da konsol programında `--help`/`--version` iki kez → `--self-test` adımları (`check.selfTest.steps`). Sonuç `.evrim/state/checks/round-<n>/check.json`, en çok 20 iddia; her şey geçmiş tur, baktığı şeyler içerikçe değişmedikçe geçerli kalır; başarısız tur saklanmaz. Kapı sayılardır; referans görüntüye benzerlik yalnız `check.referenceGate` verilmişse kapı ("şunu yeniden kur"), yeni fikirde not (E7). Ucuz model `run(check)` ile kendi uygulamasına tur 0 olarak bakar; sağlayıcı `vision` ise ekran görüntüsü ona düşük ayrıntıda, kullanıcı mesajında gösterilir (E4). `cv ref license <klasör>` referansın lisansından kip seçer: adapt (izin verici), ideas-only (GPL ailesi, MPL), clean-room (lisanssız/kapalı: yalnız ekran ve akış, özgün SVG ikon). PNG okuma ve SSIM bağımlılıksız JS'tir; `craft-anything-cli` köprüsü kullanıcı makinesinde ağır Rust derlemesi isterdi (E12 sorusu: hayır).
- **Neden:** Sahibi yazılımcı değil; "açılıyor mu, bir şey çiziyor mu, asıl işi çalışıyor mu" sorusu ekran görüntüsü yorumuna değil ölçüye dayanmalı ve hiç token harcamamalı.

## K37. Premium müşteri akışı: alt-metin motoru, çalışan Rust iskeleti, üç uzman beceri, tek onaylı kurulum (`LoopTroop`, `metaswarm`, `craft-anything`)

- **Tasarım:** `cv intent "<istek>"` kısa istekten türü, türün söylenmeyen beklentilerini (`templates/expectations/*.json`, `[E:id]`), en çok 7 seçenekli soruyu (istekte cevaplananı sormaz, "X gibi"nin hangi yanı kastedildiğini ayrıca sorar) ve `--self-test` adımlarını çıkarır; `--apply` `docs/INTENT.md` yazar, boş olan `check.selfTest.steps`/`finalForm.criteria`'yı doldurur; `cv intent coverage` her `[E:id]` planda değilse onayı durdurur. `cv stack` yığını önerir (egui varsayılan, web içeriği → Tauri, sahibin sözü üstün) ve `templates/stacks/rust-egui/` iskeletini kopyalar: Motor → Depolama → ince Arayüz, `--screenshot`, `--self-test`, bölünmez kayıt, taşınabilir mod, okunamayan dosyayı koruma, sürümlü biçim, konsolsuz `+crt-static` tek `.exe`, DX12 + başarısız açılıştan sonra WARP (eframe =0.37.0'da derlendi ve `cv check` geçti). `cv check` katman sınırını da ölçer. Beceriler `desktop-design`, `clean-architecture`, `rust-desktop` (tr+en, yalnız masaüstü projesinde yüklenir); `cv-init` §2b: kart → az soru → boş maket → "Anladığım şu" + görüntü → bitti sözleşmesi → kapsam. `cv doctor --install-deps` eksik araçları tek soruyla listeler, yalnız `--yes` ile winget'le kurar (K14 korunur).
- **Neden:** Sahibi yazılımcı değil; revizyonun en ucuz anı kod yazılmadan önce, maket görüntüsü ve sade özet birlikteyken. Çalışan iskelet ilk günden tek `.exe` ve ölçülebilir kalite verir.

## K38. Gece fabrikası: süreçler arası kilit, birleştirme treni, sahip notu, dürüst durum, Telegram (`craft-anything`, `omk`, `LoopTroop`)

- **Tasarım:** Ortak dosyalar (şerit kara tahtası) süreçler arası kilitle oku-değiştir-yaz yapılır (`core/lib/filelock.js`: dizin kilidi + sahip kaydı, ölü sahibin kilidi devralınır, bekleme sınırlı; ayrı süreçlerle test). Windows'ta `npm` gibi `.cmd` kısayolları kabuksuz bulunamıyordu: `core/lib/process.js` PATH/PATHEXT ile çözer, kısayolu yorumlayıcısıyla başlatır (npm'in kendi değişkenli kısayolu dahil); günlükler ve komut gösterimleri anahtarları maskeler. `cv delegate train` onaylı dalları geçici kopyada birlikte derleyip test eder, bozanı ikiye bölerek bulur, `.train-fix.md` bırakır, kalanla ana dalı yalnız ileri sarar; testin izlenen dosyayı değiştirmesi de bozulma sayılır. `cv delegate note` çalışan işe sahip notu verir (bir kez). Makbuz ölçüldüğü komutların özetine bağlıdır. BITTI, self-test adımı tanımlı projede son `cv check` turu geçmeden gelmez. `cv watch` `.evrim/STATUS.md`'yi yazar: neden bekliyor (yoğun saat yerel saatle, bütçe, API devri). Telegram yalnız BITTI'de bir kez haber verir; yalnız yetkili sohbetin "durum", "yeni: <iş>", "kapat" + tek kullanımlık kod yanıtlarını işler (kapanış 2 dk sonra); belirteç ortam değişkeninde ya da git dışı `.evrim/telegram.json`'da.
- **Neden:** Gece gözetimsiz koşu ancak hiçbir şey sessizce kaybolmaz, takılmaz ve sahibi yalnız bitince rahatsız edilirse güvenilir olur (karar #13, #16, #18).

## K39. Yaşayan evrim ve her zaman açık kota freni (`ccusage`, `consilium`, `zeroshot`, `metaswarm`)

- **Kota bekçisi:** kapılar (`gates.js`) tavsiyeydi; model `cv gate`'i hatırlamazsa hiçbir şey durdurmuyordu ve bir döngü kotayı %100'e yakıp öldü (sahip, 2026-11-21). `cv guard` Claude Code kancası olarak her iş aracından önce/sonra çalışır: tempo ve %85'te not, gözetimsiz (kilit tutuluyken) %90'da yeni işi engeller; commit, `cv` ve uyku açık kalır; sahibi başındayken asla engellemez. En çok dakikada bir hesaplar, uyarıyı 10 dakikada bir tekrarlar, her hatada izin verir (oturumu kırmaz). `init`/`update` kancayı sahibin ayarlarını koruyarak ekler; `doctor` denetler. Codex ve Antigravity'de kanca yok: beceri + `cv gate --auto` (artık kalibre).
- **Kalibrasyon:** yerel tahmin sabit token sınırı kullanıyordu, plan bilinmiyordu. Her gerçek okuma o anki yerel yükle eşlenir (birim: tur ölçümüyle aynı `metrics.weights`), sınır son 8 örneğin medyanı; döküm satırındaki "limit reached" izi %100 örneği. Şimdiki yüzde = taze okuma + o andan beri yakılan; yoksa kalibre tahmin; yoksa varsayılan ve "düşük güven" olarak işaretli. Dosya makine/hesap başına (`<durum evi>/kota.json`).
- **Bilgi deposu ve öz-ayar (Karar #14, katman 1):** `.evrim/knowledge.jsonl` (metaswarm şeması, SHA-256 kanonik kimlik, Jaccard ikiz birleştirme, dosyası silinen ders bayatlar, en güçlü tek eşleşme önce); `DERSLER.md`/`HATALAR.md` göçle kopyalanır, silinmez. `cv tune`: sinyal → beyaz listedeki tek ayara tek sınırlı deneme → K koşu sonra tut ya da geri al + kalıcı ders; az kanıtla öneri yok (itiraz eden rolü).
- **E10 kilidi:** `cv evolve --auto` (sahipsiz öz-evrim) testlere, `bench/`, `core/evolve/`, doğrulayıcıya, göçün yedek yoluna, kota freni ve kalibrasyona, yapılandırma doğrulamasına dokunan adayı reddeder. Bunlar yalnız sahip onaylı normal evrimle değişir.
- **Tam İngilizce (Q12-B):** `templates/project-en/` kaplaması; `--lang en` projesi İngilizce belge alır, dosya adları aynı (kod onları adla okur). Mimari testleri: sıfır bağımlılık, katman yönü, 1000 satır şişme freni, komut listesi ↔ dosyalar.
- **Neden:** gözetimsiz çalışmanın en pahalı hatası durmadan ölmektir; fren modelin dikkatine bırakılamaz. Öğrenmenin kalıcı ve ölçülü olması "iyiyi tut, kötüden ders çıkar"ın kendisidir.


## K40. Kalite çıtası: tek-exe yok, enterprise görünüm zorunlu (`docs/OTOPSI_2026-12-11.md`)

- **Tasarım:** Ürünün barı "tek .exe / performans pornosu" değil, köklü enterprise uygulamalar kadar iyi görünmesidir. Dış kütüphane sayısı önemsizdir; ajan, işine yarayan olgun bileşen setini (MIT/Apache lisanslı) webden bulup kullanır — bileşen setini biz gömmeyiz, ajan seçer ve kurar. `cv check`'teki single-exe denetimi kapı olmaktan çıkar, danışma bilgisine düşer (hangi DLL'in yanında taşınması gerektiğini dürüstçe söyler ama "bitti"yi engellemez); `cv intent --apply` "Tek .exe" ölçütünü artık yazmaz.
- **Neden:** Sahip emri (2026-12-11). Benchmark otopsisi: kısıtlar modeli boğuyor, kaliteyi değil taşınabilirliği ölçüyordu; ajan enerjisini libunwind/crt-static gibi tek-dosya dertlerine harcadı, arayüz kalitesi ikinci planda kaldı.

## K41. İki kip ve iskelet diyeti ilkesi (hız önceliği)

- **Tasarım:** Varsayılan kip interaktiftir: hafif bağlam (kısa AGENTS, diyet dersler, beceriler yalnız bulunulan harness'a ve yalnız gerekince), iş tek oturumda biter, check sonda bir tur. Tam zincir (delegate/cycle/verify) yalnız gözetimsiz kipte. `init`'in merhaba denmeden otomatik yazdığı her dosya bağlam vergisidir; gerekçesiz dosya/skill kopyası eklenmez (4 platforma kopyalama tekilleştirilecek, framework docs'ları isteğe bağlı).
- **Neden:** Aynı benchmark'ta claudevolution'lı oturum (~30 dk, 120 dosya, RED check + bayat exe) claudevolution'suz oturumun (~13 dk) 2 katı sürdü; motor makinesi (delegate/cycle) fiilen hiç koşmadı — maliyet iskelet + bağlam + check döngüsünden geldi (`docs/OTOPSI_2026-12-11.md`).

## K42. Hazırcı ol (kalite için): hazır bileşen/projeyi ara, al, dönüştür

- **Tasarım:** Ajan sıfırdan icat etmez; işine yarayan en iyi hazır bileşeni webden bulur, lisansı uygunsa (MIT/Apache/BSD) kurar — gerekirse lisansı uygun bir projeyi fork'layıp kendi işine dönüştürür, lisans bildirimi ve atıf (THIRD_PARTY_NOTICES) ile. Teşvik budur: hazır ve olgun olan her zaman el yapımından önce gelir. Ölçek işin kapsamına göre ajanın kendisinindir (uğrak bileşen mi, tam uygulama mı); motor kalıp dayatmaz, yalnız yönü söyler: hız + enterprise kalite.
- **Sınır:** Bu, işten kaytaran hazırcılık değildir — kalite için hazırcılıktır. Seçilen hazır şey, ürünün çekirdek işini (kendi mantığı, verisi, kuralları) karşılamak zorunda değildir ama arayüz/kütüphane/altyapı katmanında hazır ve sınanmış olan tercih edilir; ajan hazır şeyi körü körüne gömmez, işine yarayan kısmını alır, uyarlar, test eder. Lisans uygun değilse kullanmaz (yerine başka hazır veya kendi yapar).
- **Neden:** Sahip emri + v3 benchmark kanıtı (2026-12-11): egui'ye elle çizilen arayüz yerine Electron + web hazır bileşenleri seçen ajan, bugüne kadarki en iyi arayüzü/performansı üretti. Hazır bileşen hızı ve kaliteyi aynı seferde verir; kalıp (tek stack, tek exe, el yapımı zorunluluğu) ikisini de kaybettirir.

## K43. Modern stack barı: ürün arayüzü legacy araç takımıyla yapılmaz

- **Tasarım:** Sahibe görünen ürünün arayüzü güncel bir yığınla kurulur (web/Electron/Tauri, egui ya da eşdeğeri güncel bileşen ekosistemi). Tkinter ve benzeri legacy araç takımları ürün arayüzünde yasaktır; "makinede hazır, hızlı exe çıkarıyor" seçim gerekçesi değildir. `cv kip` önerisini stack ile birlikte basar; makine becerisi boş klasörde somut işte bile önce kip koşar (tetik metni genişletildi). İç diagnostic betikler bu kuralın dışındadır; ürün betik değildir.
- **Neden:** Sahip emri + v3 veresiye benchmark kanıtı (2026-12-11): ajan kip/Stack önerisini hiç koşmadan, araç yoklamasındaki hazır PyInstaller/Tkinter ile en hızlı exe yolunu seçti; ürün daha başlamadan kalite barının altında kaldı. Kalite barı (K40) yalnız "sonuç enterprise görünsün" demekle kalmaz; yığının kendisi de güncel olmak zorunda.

## K44. Verim Kalite Skalası (VKE-100), 13 Aralık 2026 tarihli karar

15 Aralık güncellemesiyle bu karar tarihsel kayıt olarak kaldı. Test sayısı formülü 1.000 test üstünde 1'i aşar. Güncel ölçümde [eşleştirilmiş süreler](../core/bench/README.md#teslim-süresini-karşılaştırma), bağımsız ürün kabulü ve paket sağlığı ayrı raporlanır.

- **Tasarım:** `docs/VERIM_SKALASI.md` endüstri standardıdır: %0 rezalet, %100 tanrı seviyesi (teorik sınır), 7 bileşen (T, Au, C, S, O, Q, D), ağırlıklı geometrik ortalama + kapılar + belirsizlik aralığı. Sabitler (çapalar/ağırlıklar) donmuştur; standart sürümü değişirse psikometrik eşitleme protokolü uygulanır, geçmiş skorlar yeniden yazılmaz. Her verim evrimi (evolve/benchmark) sonrası VKE ölçülür ve değişim raporlanır; ölçek bir kapı değil, **yön pusulasıdır** — hangi eksen skoru aşağı çekiyorsa sonraki evrim oraya çalışır.
- **Neden:** Sahip emri (2026-12-13). "1 milyon versiyon sonra bile aynı cetvelle ölç" isteği: mutlak çapalar + logaritmik/hiperbolik doyum + zincirsizlik aksiyomları bunu sağlar. v3.0.3 başlangıç ölçümü: **81.9 [80.7–84.1] Enterprise**.

## K47. Kurulu fastsh ile isteğe bağlı bağlantı

`setup fastsh` önce `FASTSH` yoluna, sonra kullanıcının kurulum dizinlerine ve son olarak `PATH` dizinlerine bakar. `doctor` yalnız dosya varlığını bildirir. Bağlantı ayarlarını fastsh'in kendi kurucusu yönetir. Başlangıçta derleme maliyeti ve üçüncü taraf kodu için genel gizlilik istisnası gerektirmediği için bu yolu seçtik. OpenCode V2 ile fastsh 1.4.3 üzerinde önizleme, iki kez kurulum ve MCP araç çağrısı sınandı.
