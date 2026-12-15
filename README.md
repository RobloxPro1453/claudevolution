# claudevolution shikai edition

**Kod ajanının bir sonraki oturumda kaldığı yerden devam etmesi için.**

claudevolution, geliştirme kararlarını, kullanılan kaynakları ve test sonuçlarını projenin yanında tutar. Küçük bir düzeltmede kurulum yapmadan öneri alabilir, uzun bir projede hangi işin neden yapıldığını ve hangi kabul ölçütlerinin hâlâ açık olduğunu takip edebilirsin.

**Claude Code · Codex · OpenCode · Antigravity**

[Son sürümü indir](../../releases/latest) · [Başlangıç rehberi](docs/OWNER_GUIDE.md) · [Yol haritası](docs/V3_ROADMAP.md) · [Sürüm geçmişi](evolution/CHANGELOG.md)

## 1. Başlangıç

[Releases](../../releases/latest) sayfasından sistemine uygun başlatıcıyı indir ve çalıştır. Windows x64 için `claudevrim.exe`, Linux x64 için `claudevrim-linux`, Apple Silicon için `claudevrim-macos` dosyasını seç. Kurulumdan sonra proje klasöründe yeni bir terminal aç.

| Ne yapmak istiyorsun? | Komut |
| --- | --- |
| Yeni projeye başlamak | `claudevrim init` |
| Mevcut projeyi devralmak | `claudevrim adopt` |
| Önce kurulum gerekip gerekmediğini görmek | `claudevrim kip "CSV dışa aktarma hatasını düzelt"` |
| Yalnız OpenCode için kurmak | `claudevrim init --platform opencode` |
| Kurulu başlatıcı ve paket sürümlerini görmek | `claudevrim --version` |
| Paketi ve bulunduğun projeyi güncellemek | `claudevrim guncelle` |

Ajanında aynı klasörü aç ve yapmak istediğin işi yaz. Fikrin henüz netleşmediyse `merhaba` ile başla. `.evrim/config.json` içindeki `"kurulum": "bekliyor"` değerini gören ajan `cv-init` becerisiyle hedefi ve ilk teslimi netleştirir.

**İsteğe bağlı fastsh bağlantısı** yerel aramaları ve bağımsız komutları tek çağrıda çalıştırmaya yarar. `claudevrim doctor` kurulu [fastsh](https://github.com/QwinkleTee/fastsh) dosyasının yolunu gösterir. Gerekirse `FASTSH` ortam değişkenine tam yolunu yaz. OpenCode için `claudevrim setup fastsh --only opencode` ile değişecek dosyaları gör. Uygulamak için aynı komuta `--apply` ekle. fastsh kendi kurucusuyla MCP bağlantısını ve kullanım kurallarını yazar. `--only` virgülle ayrılmış `claude-code`, `codex`, `opencode` ve `antigravity` adlarını kabul eder. Belirtmezsen bu dört ortamdan bulunanlar seçilir.

## 2. İlk işten teslim kontrolüne

> Markdown görüntüleyicide son açtığım belgeyi hatırla. Dosya taşınmışsa uygulama yine açılsın. Diğer ayarlarımı koru.

Bu istekte ilk kontrol, bir belgeyi açıp uygulamayı kapattıktan sonra aynı belgeye geri dönebilmektir. İkinci kontrolde dosyayı taşı ve yeniden başlat. Her iki denemede de diğer ayarların korunduğunu doğrula.

| Aşama | Ajanın yararlandığı bilgi | Kendin görmek için |
| --- | --- | --- |
| Kapsam | İstek, mevcut proje ve önerilen çalışma biçimi | `claudevrim kip "<istek>"` |
| Kaynak seçimi | İlgili beceriler, araştırma notları ve varsa bileşen adayları | `claudevrim select "<istek>"` |
| Kabul ölçütleri | Beklenen davranışlar ve açık sorular | `claudevrim intent "<istek>"` |
| Teknik kontrol | Yapılandırılmış derleme, test ve çalıştırma sonuçları | `claudevrim check --task "<istek>"` |
| Teslim | Son kontrolde geçen, kalan ve denenmeyen maddeler | `claudevrim intent coverage --delivered` |

`<istek>` yerine her adımda aynı metni kullan. Ajan seçilen kaynağı nasıl uyguladığını veya neden elediğini kaydedebilir. `claudevrim check last --json` son raporu tekrar derlemeden gösterir.

**Süreyi sen belirlersin.** Süre belirtmezsen çalışma açık uçludur. “Bir saatte olsa iyi olur” esnek hedef, “10 dakikayı geçme” kesin sınır olarak yorumlanır. Bu bilgi ajana yön verir. Komutlar kendiliğinden çalışan bir süreci durdurmaz.

**İşin doğru yapıldığını bir örnekle göster.** `claudevrim intent "<istek>" --answers-file cevaplar.json --apply` ile amacı, kapsam dışı işleri ve beklenen sonucu kaydedebilirsin. Görev ajanı bu kararları alır. `claudevrim intent coverage --delivered` hangi örneğin gerçekten denendiğini gösterir. [Çalıştırılabilir örneğe bak](core/intent/README.md#kullanıcı-örneği).

**Teslim ölçütünü ürüne göre yaz.** `.evrim/config.json` içinde `check.kind` alanını projenin ihtiyacına göre seçebilirsin.

| Ürün | Denetim | Örnek kabul ölçütü |
| --- | --- | --- |
| Derleyici, kütüphane veya özel araç | `project` | Projenin `test` veya `finalForm.verifyCmd` komutu geçerli ve hatalı girdileri sınar. |
| Konsol portu veya cihaz paketi | `target` | `finalForm.verifyCmd` paketi, `check.targetCmd` hedefteki davranışı sınar. Cihaz testi eksikse teslim açık kalır. |
| Web uygulaması | `web` | Sunucu ve içerik kontrolleri geçer. |
| Masaüstü uygulaması | `window` | Pencere çizilir ve tanımlı etkileşim adımları geçer. |

Yeni bir proje türü için kendi komutlarını kullanabilirsin. [Denetim rehberinde](core/check/README.md) örnek yapılandırma ve kanıt kuralları var.

**Arayüzlü ürünlerde** `claudevrim check` teknik sonucu gösterir. `claudevrim check review --template` ile inceleme taslağı alabilirsin. [Görsel inceleme](core/check/README.md#ürün-kabulü) ana işlemi, ekranları ve kullanıcı kararını kaydeder. `claudevrim check review` son incelemenin hâlâ geçerli olup olmadığını gösterir.

Projenin kendi testi kullanıcı akışını zaten ölçüyorsa `check.testSteps` ile ilgili kabul ölçütünü seç. `claudevrim intent coverage --delivered` hangi adımın geçtiğini, kaldığını veya denenmediğini gösterir. [Mevcut teste bağlama örneği](core/check/README.md#mevcut-testle-kullanıcı-akışını-doğrulama).

[Sınır örnekleri](core/check/README.md#eksik-kararlar-ve-sınır-örnekleri) için `check.cases` kullan. Yeni kararları kartta `Ek karar: [E:id] metin` olarak işaretle. Denenmeyen kararlar teslimi açık tutar.

### Verimi nasıl ölçüyoruz?

`check --task` kayıtlı görev seçimi varsa o andan, yoksa ilk kontrolden itibaren geçen süreyi ölçer. Derleme, test, dosya denetimi, doğrulama ve hedefte çalıştırma sürelerini ayrı gösterir. Proje ve cihaz denetiminde test ile doğrulama komutu birebir aynıysa o turda bir kez çalışır. Cihaz testi için ayrı bir komut gerekir.

`claudevrim bench efficiency denemeler.json` aynı işi düz çalışmayla ve Shikai ile yaptığında kabul oranını, süre verimini ve en düşük sonucu gösterir. [Örnek kayıtlar ve hesap](core/bench/README.md#teslim-süresini-karşılaştırma) ile kendi denemelerini değerlendirebilirsin. Bankai için en zor gerçek işlerin **her birinde %90 üzeri** sonuç ve bağımsız kabul kanıtı gerekiyor.

Geçerli bir düz çalışma varsa kullanıcının veya tasarım inceleyenin reddettiği teslim sıfır alır. Eksik inceleme ve değişmiş çıktı için sonuç **ölçülemedi** olur. Ekran benzerliği ve geçen test sayısı verim puanına eklenmez. Standart hesap beyana dayanır. [İmzalı inceleme](core/bench/README.md#imzalı-inceleme) için `--strict --review-key inceleyen.pem` kullan.

Farklı proje türleri için güvenilir bir ortalama hız kazancı henüz ölçülmedi. [Önceki denemeler](docs/OTOPSI_2026-12-11.md) tek bir grafik uygulamasına ait. [Ölçüm planında](docs/V3_ROADMAP.md) aynı koşullarda tamamlanan ve yarım kalan denemeler birlikte değerlendiriliyor.

## 3. Kaldığın yerden devam et

`claudevrim status` ile durumu gör. `docs/ROADMAP.md` iş sırasını, `docs/PROGRESS.md` yapılanları, `.evrim/config.json` derleme ve test komutlarını saklar. Ajan değişse bile kararları aynı klasörden okuyabilir.

<details>
<summary>Gözetimsiz çalışma ve kota</summary>

Destekleyen oturumlarda `/loop başla` yaz veya zamanlanmış göreve “otonom becerisini yükle ve bir çevrim yap” talimatını ver. `cv cycle begin` son durumu ve dersleri okur. Ajan `KARAR` çıktısına göre çalışır, `cv cycle end` ile turu kapatır. Özet `.evrim/otonom/OZET.md` dosyasındadır. Durdurmak için `.evrim/otonom/NOTLAR.md` dosyasına `DUR` yaz.

Varsayılan beş saatlik kota %85 düzeyine geldiğinde `KUCUK` yeni adımı sınırlar. %90 düzeyinde `CIK` çevrimi sonlandırır. Haftalık tavan `60 + 30·f` formülüyle hesaplanır. `f` haftanın geçen kesridir. `cv cycle sleep` bekleme adımını yürütür.

</details>

<details>
<summary>Kaynak koddan kurulum</summary>

Git ile Node ≥ 18 ya da Deno gerekir. Paketi klonla ve kullanıcı becerisini `cv setup` ile kur.

```sh
git clone <paket-depo-url> claudevolution
cd claudevolution
bin/cv.cmd setup
```

Proje klasöründe Windows için `<paket>/bin/cv.cmd init`, Linux ve macOS için `<paket>/bin/cv init` çalıştır. Var olan kod için `cv adopt` kullan. Paketi `<proje>/claudevolution/` altına kopyaladıysan bu dizini `.gitignore` dosyasına ekle.

</details>

## 4. Dersler ve güncellemeler

`cv lesson "<ders>"` proje bilgisini `.evrim/otonom/DERSLER.md` dosyasına ekler. Başka projelerde de geçerli bir ders için kişisel ayrıntıları çıkarıp `cv lesson "<ders>" --evrensel` kullan.

Paket deposuna push yetkin yoksa ders `~/.claudevrim/evrensel/DERSLER.md` dosyasında kalır. Makinedeki dersler ile paketin dersleri `.evrim/evrensel.md` içinde birleştirilir. Güncellemede hiçbiri silinmez. `[evrensel→taşındı` işareti aktarımı, `[evrensel]` ise aktarım bekleyen dersi gösterir.

Bakımcılar paket değişikliklerini `evrim/<ad>` dalında kaydeder. `cv evolve evrim/<ad> --why "<beklenen etki>"` gizlilik taraması yapar, `bench/` ölçüm takımını korur ve adayı sınar. Kabul edilen değişiklik sürüm geçmişine işlenir ve yayımlanır. Ret gerekçesi `evolution/REJECTED.md` dosyasına yazılır. Pakette push işlemini `cv evolve` veya `cv lesson --evrensel` yürütür. Güncel paketi mevcut projeye uygulamak için `cv update --apply` kullan.

## 5. Komutlar

Aşağıdaki `cv` yerine kurulu başlatıcıda `claudevrim`, projede Windows için `.evrim\cv.cmd`, Linux ve macOS için `.evrim/cv` yazabilirsin.

<details>
<summary>Tüm komutları göster</summary>

```text
cv setup                       Kullanıcı becerilerini kur
cv setup fastsh                Kurulu fastsh bağlantısını önizle veya --apply ile uygula
cv init | adopt | update       Proje kur, devral veya güncelle
cv kip "<istek>"               Çalışma biçimi öner
cv intent "<istek>" | stack    Kabul ölçütlerini ve teknoloji seçeneklerini incele
cv select "<istek>" | skills   Kaynak seç veya beceri ara
cv doctor | status             Kurulumu veya proje durumunu denetle
cv check                       Teknik kontrolleri çalıştır
cv probe | ref                 Uygulamayı ve referansları incele
cv statement | lesson          Kararları ve dersleri kaydet
cv cycle | round               Otonom çevrimi veya ölçüm turunu yönet
cv usage | gate | guard        Kullanımı ve kota sınırlarını izle
cv lock | recover              Çevrim kilidini ve takılmaları incele
cv council | delegate          Teknik görüş al veya görev dağıt
cv watch | telegram            İlerlemeyi ve bildirimleri izle
cv tune | distill              Ayarları değerlendir ve dersleri ayıkla
cv bench | evolve              Paketi ölç veya sürüm adayını değerlendir
cv bench efficiency <liste>    Düz ve Shikai teslimlerini karşılaştır
```

</details>

## Geliştirici bağlantıları

[Komutların ayrıntıları](core/cli/README.md) · [Niyet kartları](core/intent/README.md) · [Referans ve lisans incelemesi](core/reference/README.md) · [Katkı kuralları](AGENTS.md)

Paketin testlerini `node tests/run.js` veya `deno run -A tests/run.js` ile çalıştırabilirsin.
