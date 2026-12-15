# V3 Yol Haritası — sorunlar adım adım, tek execute ajanı

## Güncel hedef ve sıra (16 Aralık 2026)

**Bankai eşiği** en zor senaryoların her birinde kanıtlı verimin %90'ı aşmasıdır. Genel ortalama tek bir zayıf senaryoyu örtemez. Karşılaştırılabilir gerçek ürün denemeleri ve bağımsız kabul kanıtı elde edilene kadar sürüm Shikai olarak kalır.

### Denetimden çıkan çalışma sırası

v3.0.14'te bir sürüm seçicinin altı bozuk çeşidinden ikisini proje testi yakaladı. Dördü `2/2` göründü. Karttaki ön sürüm kararı testte yoktu. Testi elle genişletince altısı da yakalandı. Aynı küçük web kontrolü v3.0.8'de 529 ms, v3.0.14'te 401 ms, doğrudan 108 ms sürdü (dört tur ortalaması). Bu verilerden genel ürün verimi hesaplanamaz.

- [x] **1. Eksik kararı göster.** `core/intent/scope.js` etkin kart ile ayarları karşılaştırıyor. Eski iki testle `2/2` yerine `2/4` ve iki denenmemiş karar görüldü. `tests/delivered.test.js` taslak, değişen ölçüt ve eski kanıtı sınar.
- [x] **2. Sonucu doğrudan ölç.** Proje testini değiştirmeden yürütücü dört yeni girdi ve beklenen sonuç hazırladı. `check.cases` ile altı hatanın altısı yakalandı, doğru program geçti. Örnek seçimi hâlâ yürütücünün sorumluluğunda.
- [x] **3. İmzayı ayrı doğrula.** İki hayalî isimle %100 alan sentetik kayıt imzasızken `--strict` eşiğini geçemiyor. `tests/cli-misc.test.js` raporları ve listeyi değiştirerek sınar. Güvenilen inceleyenin kimliği ve sahibin gerçek kararı dışarıdan doğrulanmalı.
- [ ] **4. İlk gerçek karşılaştırma.** Daha önce kullanılmamış bir depoda aynı değişikliği düz ve Shikai ile ayrı başlangıçlardan uygula. Mevcut bileşen, lisans, ilk çalışan sonuç, düzeltmeler, toplam süre ve sahibin kararını kaydet. Sürüm, senaryo, tekrar sayısı, en zayıf sonuç ve eksik kanıtı birlikte yayımla. Sonra görsel ürün ve hedef cihaz görevlerine geç.

### İlk ürün pilotu

| Sürüm ve senaryo | Çift | İlk çalışan (düz / Shikai) | Teslim (düz / Shikai) | Ortalama ve en düşük |
|---|---:|---:|---:|---|
| v3.0.15 · kütüphaneye IEC birimleri ekleme | 1 pilot | 142,355 / 89,645 sn | 144,941 / 140,990 sn | Ölçülemedi |

MIT lisanslı kütüphanenin `9ddc13b` sürümünde `1.5 MiB` girdisi 1 bayt veriyordu. İki ayrı kopyada mevcut çarpan tablosu kullanıldı. İki paket de 1.572.864 bayt verdi, eski 30 testi geçti ve ayrı bir ajan iki paketi teknik olarak kabul etti. Ürün kodu ilk denemede çalıştı. Shikai küçük iş için kurulum önermedi, kaynak seçimi ve örnek doğrulaması kullanıldı.

Ön hazırlıkta test aracı Node 26'da açılmadı. Her iki tarafta Node 22.16.0 kullanıldı. Önce Shikai çalıştı. Mocha'nın 11 başarısızlık için döndürdüğü 11 kodunu ölçüm aracı tanımadı. Aracın düzeltilmesi Shikai süresine girdi. İki çalışma aynı konuşmadaydı. Sahibin kararı ve güvenilen inceleyenin imzası eksik. Bu pilot hız kazancı göstermez.

- [x] Test komutuyla Node kütüphanesini tanı, mevcut sürümü sınamayı ve paket tüketicisini öner. Pilot işaretli denemeleri puanlama.
- [ ] Yeni görevde önce düz çalışmayı yap. Her taraf için aynı yürütücüyü temiz bağlamda başlat. Zamanlayıcıyı ilk çalışmadan önce çoklu test hatasıyla doğrula. Kabul ve imza tamamlanana kadar 4. madde açık.

## Bankai yol haritası

Başarıyı kullanıcının işini bitirmesiyle ölç. İlk isteği, kabul örneğini ve kısıtları sakla. İlk çalışan sürümü, düzeltmeler dahil teslim süresini, bağımsız incelemeyi ve kullanıcının kararını ayrı kaydet. Her turda en çok kayba yol açan sorunu seç. Bir yürütücüyle 3–4 bağlantılı değişiklik yap, aynı işi yeniden ölç ve sonucu burada güncelle.

| Sıra | Geliştirme | Ne zaman tamamlanır? |
|---|---|---|
| 1 | Ürün kabulü ve ölçüm | Ret, eksik inceleme ve kabul ayrı görünür. Hız veya test sayısı reddi örtemez. İnceleme güncel çıktıya bağlıdır. |
| 2 | İsteği anlama ve kapsam | Kullanıcının amacı, ana akış, örnek girdi ve sonuç, kapsam dışı işler, teslim biçimi ve süre tek görev kaydından yürütmeye ve doğrulamaya taşınır. Çelişki varsa yalnız kararı değiştiren soru sorulur. Kapsam değişikliği eski kabulü yeniden açar. |
| 3 | Bağlama göre karar ve yeniden kullanım | Bilinmeyen bir depoda mevcut arayüzler, araçlar, lisans ve dağıtım koşulları incelenir. Hazır çözüm, uyarlama ve yeni kodun maliyeti ilk gerçek örnekle sınanır. Tür tahmini yanlış çıktığında işi baştan kurmadan yön değiştirilebilir. |
| 4 | İlk çalışan sürüm ve maliyet | Küçük düzeltmede gereksiz kurulum ve tekrar yok. Büyük işte kesintiden sonra aynı kararla devam edilir. İlk faydalı sonuç, yeniden çalışma, bekleme, komut ve bağlam maliyetleri ayrı ölçülür. Kesin sınır aşılırsa teslim başarısızdır. |
| 5 | Kullanım ve tasarım | Uygun yüzeyde olgun bir referansla gerçek içeriği karşılaştır. Ana eylem, gezinme, ayarlar, tipografi, renk, odak, boş ve hatalı durumları dene. Yeni kullanıcı yardımsız tamamlayabilmeli. Ret gerekçesi düzeltilip aynı akış yeniden incelenir. |
| 6 | Mimari ve güvenilirlik | İkinci bir değişiklikte mevcut sözleşmeler korunur. Temiz kurulum, yükseltme, veri bütünlüğü, hata sonrası toparlanma ve geri alma ilgili projede denenir. Dağıtılan çıktı hedef ortamında çalışır. |
| 7 | Geri bildirim ve öğrenme | İlk kabul, sonradan ortaya çıkan sorun ve tekrar kullanım ayrı kaydedilir. Tercih proje kapsamında kalır. Bir ders ancak başka görevde tekrarlanan hatayı veya süreyi azaltıp kaliteyi korursa genellenir. Gerileten ders geri alınır. |
| 8 | Bağımsız sınav | Önceden ayrılmış, geliştirmede görülmemiş görevlerde sıfırdan üretim, mevcut sistemi değiştirme, belirsizlik, arıza ve dar kaynak koşullarını karıştır. Aynı model, başlangıç, ortam, önbellek ve süreyle düz ve Shikai sırasını değiştirerek tekrarla. Mümkünse yöntem bilgisini inceleyenden gizle. |

### İlk tur ve kanıt

- [x] `tests/bench.test.js` ve `tests/cli-misc.test.js` ile hızlı ama reddedilen teslim, eksik inceleme ve kabul edilen arayüzsüz iş ayrıldı. İlk örnek eski hesapta %100, yeni hesapta sıfır. Bu bir regresyon testidir.
- [x] `core/check/` ve `core/autonomy/office.js` teknik sonucu, incelemeyi ve güncel çıktı bağını denetliyor. `tests/checkdrift.test.js` değiştirilmiş görüntü ve çıktıyı sınıyor. `design-qa` ve `R11-001` yöntemlerinden ana eylem, dar görünüm ve eksik durum kontrolleri uygulandı.
- [x] İki dilde `cv-init` ile `desktop-design` yönergeleri güncellendi. Temiz OpenCode kurulumunda iki beceri de geldi. Örnek çiftte %100 kabul ve tam %90 süre oranı eşiği geçmedi.
- [ ] Gerçek görevlerde başarısız ve eksik çiftleri de yayımla. Her senaryo için örnek sayısı, dağılım, en düşük değer, kullanıcı geri bildirimi ve belirsizliği göster. Zorluk seçimini ve tekrar sayısını sonuçları görmeden belirle. Yeterli temsil ve bağımsız doğrulama sağlanınca README'ye ölçüm ekle.

### İkinci tur ve kanıt

- [x] `intent --apply` görüşmedeki amaç, teslim biçimi, kapsam dışı işler ve metin örneğini karta taşır. Ajan ve görev tarifi etkin kararı alır. `tests/delegate.test.js` kapsam dışı işlemi ve kesin süreyi ilk mesajda sınar.
- [x] `tests/intent-adaptive.test.js` ile eski kapsamın makbuzu, kilitle çelişen değişiklik, etkin olmayan taslak ve uyuşmayan örnek sınandı. `R44-006` karar çelişkisini yazmadan durdurmaya, `R44-007` kabul örneğini görevden teslim raporuna kadar aynı kimlikle izlemeye uygulandı.
- [x] `check.exampleCmd` ile projenin gerçek çıktısı sınanır. Komut eksikse örnek açık kalır. Yanlış çıktı, işlem sıfırla çıksa bile teslimi durdurur.
- [x] Temiz kurulumda tekrarları silme örneğiyle kart sonuna eklenen bir kararın atlandığı görüldü. Kilitsiz işte kartın tamamı görev tarifine ve denetim özetine girer. `tests/intent-adaptive.test.js` kaynak listesinin altına yazılan kararı sınar.
- [ ] Tanınmayan depolarda kullanıcı örneğini mevcut test veya kullanım akışıyla eşleştir. Açık soruları sonraki düzeltme sayısı ve ilk kabul sonucuyla değerlendir. Gerçek arayüz ve arayüzsüz teslimler için bağımsız kanıt topla.

### Üçüncü tur ve kanıt

- [x] Etkin karttaki veya kilitteki örnek değiştiğinde eski girdinin yeniden çalışması teslimi kapatamaz. `.new` önerisi etkin değildir. `tests/intent-adaptive.test.js` ile sınandı.
- [x] `check.testSteps` ile mevcut `test` komutu ölçülen akışları `[E:id]` üzerinden raporlar. `tests/delivered.test.js` aynı komutun tek çalışmasını, eksik gözlemi, çelişkili ve başarısız sonuçları sınar. `R44-006` ve `R44-007` yöntemleri etkin örneğe ve ölçüt takibine uygulandı.
- [x] Bağımsız görev kontrolü seçilen test adımlarını yeniden ölçer. Ölçüt değişikliği makbuzu geçersiz kılar. Web test ve doğrulama komutları aynıysa sunucu açıldıktan sonra birlikte çalışır. `tests/night.test.js` ve `tests/check.test.js` bu davranışları sınar.
- [x] `semver` 7.8.5 (ISC) kullanan deneme projesinde `npm test` bulunduğu halde teknoloji önerisi boştu. `scripts.test` içindeki doğrudan Node çağrısı artık mevcut ortamı gösterir. `tests/target.test.js` açık teknoloji seçimine öncelik verildiğini de sınar.
- [ ] Gerçek ürünlerde ilk kabul, tekrar çalışma ve bağımsız kullanıcı gözlemini eş koşullarda ölç. Deneme projesinin başarılı olması tek başına verim ölçümü sağlamaz.

### Önceki ölçümler ve altyapı

- [x] Aynı turdaki özdeş test ve doğrulama komutları tek çağrıya indi. Farklı argümanlar ayrı çalışır. Beş turda 10 çağrı 5'e, ortalama 267,2 ms'den 123,6 ms'ye indi.
- [x] Paket ve cihaz için aynı komut ve çalıştırıcı takma adları reddedilir. Eski cihaz onayı yenilenir. Aşama süreleri ve eksik kanıt görünür.
- [x] `bench efficiency` eksik, yarım ve kesin süreyi aşan denemeleri, iki tarafın durumunu ve en zayıf sonucu gösterir. Tam %90 geçmez. [Ölçüm biçimi](../core/bench/README.md#teslim-süresini-karşılaştırma).
- [x] Dosya okumaları 16'lı gruplarda yürür. Altışar turda 1.200 kaynaklı örnekte ortalama denetim 265 → 190,2 ms, test dışı süre 127,5 → 66,2 ms. Küçük örnekte 128,5 → 125,7 ms, 32 MiB pakette 263,3 → 255 ms. Üçünde SHA-256 aynı kaldı. Bu süreler yalnız denetim maliyetini ölçer.
- [x] Kat A hatasının adı ve kısa tanısı yerel raporda saklanır. `tests/bench.test.js` başarısız örneği sınar.
- [x] VitaSDK ile ARM çıktısı ve VPK üretildi. Doğrulayıcı bozuk kopyayı reddetti. Dört karşılıklı turda `eboot.bin` ve `param.sfo` içerikleri eşleşti. v3.0.10 ile derleme ve paket kontrolü düz çalışmada ortalama 750,75 ms, Shikai ile 1.015,25 ms sürdü. 264,5 ms ek sürenin 152,5 ms'si `check` zamanlayıcısının dışında kaldı. Bu yalnız paket deneyi. Gerçek cihazda çizim ve tuş tepkisi henüz sınanmadı.
- [x] Önceki fastsh dalında kalan test gerçek kullanıcı klasöründen etkileniyordu. Yalıtılmış kullanıcı klasöründe OpenCode V2 kurulumu iki kez uygulandı, ayarlar ikinci turda değişmedi. MCP üzerinden `run` dizin listesini döndürdü.
- [ ] Gerçek derleyici, cihaz ve arayüz görevlerinde aynı koşulları tekrarla. Geçerli ve hatalı girdiyi, cihazdaki çalışmayı ve gerçek etkileşimi bağımsız kabul kayıtlarına bağla. Tüm zor denemeler tamamlanınca ortalamayı ve en zayıf sonucu yayımla.

**Hedef** günlük kullanıma hazır bir ürün teslim etmek. Varsayılan olarak süre sınırı yok. “Bi saatte yapsan iyi olur” esnek bir hedeftir. Aşılırsa ana akışı ve görsel kaliteyi koruyarak devam et. Yalnız açıkça kesin bir sınır konduğunda o sınırda dur. Küçük işte tek yürütücü doğrudan çalışır. Birden fazla oturuma yayılan işte kararlar, seçilen yöntemler ve kabul kanıtları sonraki oturuma taşınır. Paket testleri ile ürün kabulü ayrı izlenir. Önceki v3 kapanışı aşağıda tarihsel kayıt olarak duruyor.

**Hedefe göre teslim** için açık istek ve proje ayarları önceliklidir. Tür tahmini yalnız öneri sağlar. Yeni bir hedef, kendi komutları ve çıktı yoluyla doğrulanabilir. Ortak sözleşme sayesinde her platform için ayrı bir eklenti gerekmiyor.

- [x] `intent`, `kip` ve `stack` ortak hedef önerisi kullanıyor. `node tests/run.js --child target` derleyici, CLI, kitaplık, servis, oyun portu, masaüstü ve serbest hedefi karşılaştırır.
- [x] Görüşme, kurulum ve kaynak seçimi hedefe uyar. Cargo, CMake ve Python bağımlılıklarının adı istekte geçiyorsa yerel aday olarak gösterilir.
- [x] `check` derleme, test, çıktı, doğrulama ve gerektiğinde hedefte çalışmayı ayrı ölçer. Kaynak veya paket değişirse önceki onay düşer. `target` testleri komut sözleşmesini ve başarısızlıkları kapsar.
- [ ] Gerçek bir çapraz derlemede paket doğrulayıcısını ve cihaz testini ayrı çalıştır. Denemenin ortamını, süreyi ve sonucu kaydet. Birden çok proje türünde eşleştirilmiş koşular tamamlandığında örnek sayısını ve ortalamayı README'ye ekle.

| Sıra | Yapılacak iş | Kabul ve doğrulama |
|---|---|---|
| 1 · Kaynak kullanımı | `kip`, `intent`, görev tarifi ve kod yazan model aynı seçiciden yararlanır. Önce uygun bileşeni veya yöntemi değerlendir, işi çözen kısmı uyarla. | `node tests/run.js --child skills-registry` ile grafik, fotoğraf, Markdown, veresiye, taşıma ve boş eşleşmeyi dene. `factory` ile kurulum gerektirmeyen yolu, `delegate` ile modelin ilk mesajını kontrol et. |
| 2a · Kaynak izi, uygulandı | `kip --apply`, `intent --apply`, kurulu projede `select` ve görev ajanı `.evrim/state/selections/` içinde görev özetiyle seçim saklar. Aynı metinde önerileri güncel kaynaktan okur. | `skills-registry` boş dizini, ilgisiz görevi, değişmiş beceriyi, lisans değişimini ve bozuk kaydı sınar. `delegate` aynı tarifin modele ulaştığını denetler. |
| 2b · Uygulama kaydı, ürün doğrulaması açık | `select --used` dosya değişikliğini, beceri makbuzunu ve gözlem beyanını kaydeder. `--reject` eleme gerekçesini tutar. | `factory` değişmemiş dosyayı ve gerekçesiz elemeyi reddeder. Sırada gerçek üründe aynı davranışı bağımsız gözlemle doğrulamak var. |
| 3a · İstek ve süre | Mevcut teknoloji, esnek hedef ve kesin sınır ilk karara girdi. Sırada ana akışı, kapsam dışını ve teslim biçimini netleştirmek var. | `factory` boş dizin ve Electron projesini, işletme boyutunu, rica biçimlerini ve yenileme aralıklarını sınar. Tek exe yalnız istenirse. |
| 3b · Bileşen seçimi | Markdown, grafik, fotoğraf ve yerel veri işlerinde JS adayları ve kurulu sürümlerin lisansları görünür. | `factory` kurulu ve eksik bileşeni ayırır. Sırada diğer ekosistemler, proje uyumu ve ölçülmüş entegrasyon maliyeti var. |
| 4 · İlk çalışan ürün | `check --task` kayıtlı seçimden başarılı ilk çalıştırma kontrolüne geçen süreyi ve derleme süresini tutar. Kayıt yoksa ölçüm ilk denetimde başlar. | `checkdrift` başarısız derlemeyi, önbelleği ve görev ayrımını sınar. Sırada gerçek ana akış kanıtı, ilk istek ve teslim zamanını ayrı kaydetmek var. |
| 5 · Arayüz ve kullanım | Geniş ve 800×560 görüntüler, kararlılık ve en yakın referans denetlenir. `ready-for-review` aşamasında hiyerarşi, yazı, renk, ayarlar ve etkileşim elle karşılaştırılır. | `checkdrift` aynı görüntünün tekrarını ve eksik referansı ayırır. Gerçek üründe fotoğrafta gezinme ve zoom, Markdown'da uzun belge, aynı adlı dosyaların ayırt edilebilmesi ve tema, grafikte sürükleme ve etiket okunurluğu sınanacak. |
| 6 · Geliştirme maliyeti | Değişen alanı hedefle. Tam ölçümü yayın aşamasında bir kez çalıştır. Başarısız testin adını ve kısa tanısını geçici çalışma dizini silinmeden sakla. | Kurulu fastsh ile bağlantı isteğe bağlıdır. Gizlilik taraması tüm izlenen dosyaları kapsar. Sıradaki ölçümde komut başlangıcını, araç aramasını ve derleme maliyetini ayrı izle. |
| 7 · Ölçüm ve öğrenme | Aynı görev, model, başlangıç klasörü, derleme önbelleği ve bütçeyle düz ve destekli çalışmayı karşılaştır. Kabul edilen iş başına süre, maliyet, düzeltme sayısı ve ek yükü raporla. | Başarısız ve yarım denemeleri de paydada tut. Kullanıcı kabulü, görsel inceleme ve süreç sağlığı ayrı gösterilir. Ölçülmeyen maliyet boş kalır. VKE revizyonunda 0, 1.000 ve 5.000 test sınırlarını ve bozuk teslimi sına. |

İlk aşamanın kanıtı seçilen kaynağın gerçek içeriğinin görev bağlamına ulaşmasıdır. Sonraki ürün denemesinde aynı isteği tekrar ederek hangi kaynağın hangi kullanıcı sorununu çözdüğünü ayrıca işaretle. Sık elenen kayıtları inceleyip yönlendirmeyi düzelt. Yararı ölçülmeden ek kayıt veya yeni bir ajan katmanı ekleme.

Tarih: 2026-12-11. Kaynak: `docs/OTOPSI_2026-12-11.md` (§0-10) + sahibi emirleri
(K40 tek-exe kalktı, K41 iki kip + hız). Kural: her adım küçük, kanıtı segment
testiyle; uzun tam takım yalnız sonda bir kez. Sapma olursa adım atlanır,
yoluna devam edilir.

## Sorun listesi (otopsiden)

| # | Sorun | Kanıt |
|---|-------|-------|
| P1 | İskelet şişkin: init 98 dosya, beceriler 4 platform × 18 kopya | OTOPSI §2 |
| P2 | `cv check` ilk turda garantili FAIL (işleyici yoksa) + bayat exe görünmez | §5.4, §4.1 |
| P3 | single-exe kapısı kaliteyi boğuyor (libunwind turları) | §4 + K40 |
| P4 | INTENT «» şablonları boş kalabiliyor, coverage bunu saymıyor | §10 |
| P5 | İki kip yok: interaktif oturum gözetimsiz yükü ödüyor | §5, §7.1 |
| P6 | Kurulum `bekliyor`'da takılı kalıyor, akış tamamlanmış işaretlenmiyor | §3, §10 |
| P7 | Beceri bulma kırılgan (grafik→yanlış eşleşme) | §6 |
| P8 | Şablona dikey dilim yok (grafik tuvali örneği) | §6 |
| P9 | Ana oturum ölçümü yok (tur/token kaydı sıfır) | §8.6 |

## Adımlar

- [x] **S1** K40'ı ana hatta al (`evrim/kalite-vizyon` cherry-pick): single-exe
  danışma, intent "Tek .exe" yazmaz. Kanıt: check+factory segmenti.
- [x] **S2** P1+P5: `cv init --platform <claude|codex|agent|opencode|all>` +
  CLI'da ortamdan tek-platform otomatik algılama (OPENCODE/CLAUDECODE/CODEX
  ortamı veya projede var olan beceri dizini); varsayılan kütüphane davranışı
  (init() fonksiyonu) tüm platformlar (geriye uyum). Kanıt: boş klasöre init
  dosya sayısı ölçümü + ilgili segment.
- [x] **S3** P2: check'te işleyici yoksa (screenshot/self-test dosyası oluşmadı
  VE program bu seçenekleri desteklemiyor) sonuç FAIL yerine
  `setup-needed` danışması; ayrıca bayat exe kapısı: kaynaklar exe'den yeniyse
  FAIL `stale-exe` (nedeniyle). Kanıt: check segmenti.
- [x] **S4** P4: `cv intent coverage` boş «» şablon sayısını da raporlasın;
  INT​ENT'te kalan şablon coverage'ı eksik sayar (exit 1). Kanıt: factory/intent segmenti.
- [x] **S5** P7: beceri eşleşmesinde kategori (`tasarim-becerileri`) puana
  katılsın + `gösterici/görünüm/ekran/pencere` eşanlamlıları; grafik tuvali
  sorgusu tasarım becerisi getirsin. Kanıt: `cv skills find` çıktısı.
- [x] **S6** P6: `cv init` sonrası kurulum görüşmesi tamamlanınca
  `kurulum: "tamam"` yazan yolu denetle; yoksa `cv setup` akışına ekle.
  (Önce mevcut akışı oku; gerek yoksa "zaten var" kanıtıyla kapat.)
- [x] **S7** P8: rust-egui şablonuna hazır grafik tuvali dikey dilimi
  (sürükle/zoom/düğüm tıklama iskeleti + README notu). Kanıt: şablon dosyaları + cargo check (varsa).
- [x] **S8** P9: check turu zaten `check.json`'a yazılıyor — ana oturum için
  `cv round` özetine tur sayısı/süre ekle (varsa "zaten var" kanıtıyla kapat).
- [x] **S9** CodeRabbit hakkı 1/3: değişen çekirdek dosyalar üzerinde review.
- [x] **S10** Benchmark: boş klasör + tek ajan + aynı prompt (Obsidian grafik).
  Ölç: süre, dosya sayısı, check turları, exe tazeliği. Bitiremezse dürüst rapor.
- [x] **S11** CodeRabbit hakkı 2/3 (benchmark düzeltmeleri), gerekli düzeltmeler.
- [x] **S10b** `cv kip` öz-farkındalık danışmanı (ölçer, düz/hafif/tam seçer; makine becerisi önce onu koşar) — benchmark bulgusunun çözümü.
- [x] **S12** Hedefli segmentler yeşil → `cv evolve evrim/v3 --major` (v3.0.0).
  RED olursa tek test kanıtıyla yeniden koş (flake geçmişi var: 549/550 ×2).
- [x] **S13** CodeRabbit hakkı 3/3: son kontrol. Kapanış notu.

## Sapma kuralları

- Bir adım 2 denemede geçmezse: atla, roadmap'e "ertelendi + neden" yaz, devam et.
- Uzun tam test yalnız S12'de bir kez.
- Hiçbir adımda başka execute ajanı yok; araştırma gerekirse en fazla 3-5 ajan.

## Kapanış (2026-12-11)

- v3.0.0 kabul (major), v3.0.1 (CodeRabbit-3 düzeltmeleri), v3.0.2 (K43 modern stack barı) — hepsi evolve ile main'de ve push'lu.
- CodeRabbit hakları 3/3 kullanıldı; bulguların tamamı düzeltildi (son turda kip negatif tavanı, kayıtlı platform önceliği, json-apply, fingerprint sözleşme sürümü).
- CV'li veresiye benchmark'ı: ilk koşu Tkinter seçti (tetik + bar eksikliği) → K43 + kip-stack + genişletilmiş tetik sonrası tekrar: kip koşuldu, rust-egui, ~6 dk, exe taze, cargo test 3/3 (bkz. OTOSPI §11 devamı).
- Evolve'un 553/554 RED kök nedeni: agent-quality tohum testi baseline eşitliği istiyordu; tohum tarihsel, baseline her sürümde ilerler. Düzeltildi (tarihsel gerçek doğrulanır).
