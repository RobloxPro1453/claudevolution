# Sahibin rehberi

Bu sayfa teknik bilgi istemez. claudevolution'ı kurmak, çalıştırmak, ne yaptığını görmek ve durdurmak için gereken her şey burada.

## Bu ne işe yarıyor?

Claude bir projede çalışırken öğrendiklerini unutmasın, ucuz bir modele iş yaptırıp parayı ve limiti korusun, sen yokken (gece, okulda) kendi başına güvenle çalışsın diye kurulan bir düzen. Her projeye aynı düzen tek komutla gelir; bir projede öğrenilen genel bir ders bütün projelere geçer.

Üç şeyi bil, yeter:

1. **Sen not bırakırsın, o okur.** Projede `.evrim/otonom/NOTLAR.md` dosyası. Ne istiyorsan en alta düz cümleyle yaz.
2. **O özet bırakır, sen okursun.** `.evrim/otonom/OZET.md` dosyası. "Ne yaptın?" sorusunun cevabı hep orada, sade dille.
3. **Durdurmak tek kelime.** `NOTLAR.md`'ye tek başına bir satıra `DUR` yaz. Bir sonraki turda hiçbir şey yapmadan durur. Devam etsin istediğinde o satırı sil.

## Kurulum (bir kez)

1. GitHub'da paketin **Releases** sayfasından `claudevrim.exe`'yi indir ve çift tıkla. Başlatıcı kendini kurar; ayrıca Node/Deno kurmana gerek yok.
2. Proje klasöründe terminal aç ve `claudevrim init` yaz. Eksik belgeler eklenir, var olan hiçbir dosyan ezilmez (farklıysa yanına `.new` uzantılı bir kopya kalır).
3. Claude uygulamasında o klasörü seç, yeni oturumda `merhaba` yaz. Claude seninle projenin hedefini (VISION) konuşarak doldurur.

Var olan, kendi düzeni olan bir projede önce **plan** çıkar: Claude'a "adopt planını göster" de. Plan, hangi dosyanın nereye gideceğini listeler; sen onaylamadan hiçbir şey değişmez.

## Bilgisayar ayarları (gece çalışacaksa)

Claude'a "doctor çalıştır" de; eksik olanı sana tek tek söyler. Elle yapman gerekenler:

- **Uyku: Hiçbir zaman** (prize takılıyken). Ayarlar → Sistem → Güç → Ekran ve uyku. Ekranın kararması sorun değil.
- **Kapak kapanınca: Hiçbir şey yapma.** Denetim Masası → Güç Seçenekleri → Kapağı kapatınca ne olsun. (Önceki gece durmasının sebebi buydu.)
- **Prize takılı** olsun.
- **Windows Update'i duraklat** (gece yeniden başlatmasın).
- Claude uygulaması **açık** kalsın; izin modu **Otomatik** olsun. İlk 10 dakika başında ol: bir izin penceresi çıkarsa döngü onu beklerken kilitlenir.

## Başlatma

Yeni oturumda önce `merhaba`, sonra `/loop başla` yaz. Claude tek çevrimde bir iş adımı yapar, kaydeder, uyur ve kendisi uyanır; sen yokken de aynı şekilde sürer. (Uzun bir sohbetten sonra başladıysan önce yeni oturum açman daha temiz olur.)

Alternatif olarak Claude masaüstü uygulamasında bir **zamanlanmış görev** kurabilirsin (Claude'a "otonom döngüyü zamanlanmış görev olarak kur" demen yeterli). Her 30 dakikada temiz bir oturum açar, bir iş adımı yapar, kaydeder, kapanır. Oturum kapansa da, bilgisayar yeniden başlasa da görev durmaz; uygulama açıldığında devam eder.

## "Ne yaptın?" — nereye bakmalı

| Merak ettiğin | Bak |
|---|---|
| Kısaca ne oldu | `.evrim/otonom/OZET.md` |
| Sana sorduğu sorular | `.evrim/otonom/SORULAR.md` — cevabını sorunun altına yaz. Cevap beklemez; o sırada en güvenli seçenekle devam eder. |
| Tur tur ne yaptığı | `.evrim/otonom/GUNLUK.md` (en altta en yeni) |
| Öğrendiği dersler | `.evrim/otonom/DERSLER.md` |
| Proje ne durumda | Claude'a "durum" yaz |

## Döngü çalışıyor mu, öldü mü?

Claude'a **"durum"** yaz. Cevapta "Otonom" bölümüne bak:

- **Kilit tutuluyor, birkaç dakika önce:** şu an çalışıyor.
- **Kilit yok, son çevrim yarım saat içinde:** uyuyor, sıradaki turu bekliyor. Normal.
- **Son çevrim saatler önce:** büyük ihtimalle limit doldu; limit sıfırlanınca kendisi devam eder. Bir şey yapman gerekmez.
- **Kilit 90 dakikadan eski:** bir tur yarıda kalmış. Sonraki tur bunu fark edip kendisi toparlar ("KURTARMA" diye yazar).

Kendi kendine durduğu durumlar (hepsi bilerek):

- Limit %85'e gelince yeni iş başlatmaz, %90'da çıkar. Limit tamamen biterse bir daha uyanamazdı; bu yüzden erken durur.
- Haftalık limitin, haftanın geçen kısmına göre bir tavanı var (haftanın başında daha az harcar).
- Aynı hatayı 3 kez yaparsa o işi geri alır, atlar ve sana yazar.
- İki tur üst üste bir şey üretemezse yaklaşımını değiştirir; üç turda uyur.

## Durdurmak

- **Nazikçe:** `NOTLAR.md`'ye `DUR`. O an çalışan adım biter; bir sonraki tur hiç başlamaz.
- **Hemen:** Claude uygulamasında zamanlanmış görevi kapat.
- **Bir işi öne almak:** `NOTLAR.md`'ye `ÖNCE: <yapılacak iş>`.

İtirazların ("bunu beğenmedim", "bunu yapma") sayılır: sistem hangi değişikliğin işe yaramadığını bunlardan da öğrenir.

## Para ve limit

- Kodun çoğunu ucuz model yazar; günlük bir harcama sınırı vardır (`.evrim/config.json` içinde `dailyBudget`, dolar). Sınır dolunca yeni iş başlatmaz.
- Ucuz modelin anahtarı **yalnız bilgisayarın ortam değişkeninde** durur; hiçbir dosyaya yazılmaz. Anahtarı kimseyle, hiçbir sohbette paylaşma.
- Pahalı saatlerde (hafta içi bazı sabah saatleri) ucuz model iş başlatmaz, bekler.

## Güvenlik sözleri

- Var olan dosyalarını ezmez; silmez. Emin olmadığı her şeyde en geri alınabilir yolu seçer ve kararını yazar.
- Projenin kodunu internete göndermez (push yok). Tek istisna paketin kendisi: her projede işe yarayacak bir ders öğrenince onu ölçüp paketin GitHub deposuna gönderir; kişisel bilgi, yol, anahtar taramadan geçemez.
- Ucuz model bazı dosyalara hiç yazamaz (kurallar, vizyon, gizli klasörler); bu liste yalnız senin sözünle değişir.

## Sık sorulanlar

**Bilgisayar gece açık kaldı, zarar verir mi?** Hayır; ekran kararır, fanlar normal çalışır. Tedirgin olursan `DUR` yaz.

**Ertesi sabah ilk ne yapayım?** `OZET.md`'yi oku, `SORULAR.md`'de soru varsa cevapla. Bu kadar.

**Bir şeyi beğenmedim, geri alınır mı?** Her adım ayrı kaydedilir (commit). Claude'a "dün geceki şu değişikliği geri al" demen yeter.

---

## v2'de değişenler

Yukarıdaki düzenlere (not bırakma, özet okuma, `DUR`) ek olarak v2'de gelenler şunlardır.

### Güncelleme ile gelenler

1. Terminalde: `claudevrim guncelle` — makine paketi senkronlanır, makine becerileri tazelenir.
2. Proje klasöründe: `.evrim/cv.cmd update --apply` — önce yedeği alınır. Geri almak istersen: `cv update --rollback`.

Verin ve ayarların kaybolmaz: derslerin, günlüğün ve kendi becerilerin olduğu gibi kalır; yeni beceri, yeni komut ve yeni ayar seçenekleri eklenir.

### OpenCode'da deneme

- Proje klasörünü OpenCode'da aç, **"merhaba"** de. Projenin `AGENTS.md` dosyası orada da okunur.
- Sınırı da bilelim: OpenCode için makine becerisi kurulumu yoktur, limit bekçisi de yoktur. Becerilerin görünmesi `.claude/skills` uyumluluğuna bağlıdır ve ayrıca doğrulanır; `.opencode/skills` hedefi o doğrulama adımında (E1) eklenecektir. O zamana dek çalışan yol `AGENTS.md` ve aşağıdaki komutlardır.

**Kısa deneme listesi** (model kotası yakmaz):

- `cv status` — tur/kota/şerit özeti
- `cv delegate which` — SAGLAYICI satırı + yeni FILO satırı
- `cv statement list` — beyan defteri (boşken boş döner)
- `cv intent "küçük bir not uygulaması" --adaptive --json` — karmaşıklık + ilk soru partisi
- `cv doctor` — kurulum denetimi
- `cv check` / `cv bench` — uzun sürer; yalnız bilinçli koş (uzun ölçüm tek başına yaklaşık 10 dk sürer)

### Yeni komutlar: beceriler ve öneri

- Becerileri bulmak, listelemek ve denetlemek için yeni yol şudur: `cv skills find`, `cv skills list`, `cv skills lint`.
- Paketin yapısında yapılacak değişiklik için öneri üreten komutun adı `propose`'dur. Bu, `cv evolve` komutunun alt komutudur; ayrı bir üst komut değildir.

### Soruları kilitleme (`--lock`)

Yukarıdaki listede de olan örnek, soruların isteğin büyüklüğüne göre ayarlandığı yoldur. Buna `--lock` da eklersen — `cv intent "küçük bir not uygulaması" --adaptive --lock` — soru-cevapla oluşan şartname ayrı bir dosyada sabitlenir ve dosyanın parmak iziyle kilitlenir. Dosya sonra değişirse bu parmak izinden fark edilir.

### Sözlerin yazılamazsa kaybolmaması

Sen kalıcı bir şey söylersen aynı turda deftere yazılır: `cv statement add "<beyan>"`. Yazılmadan "biliyorum" denmez.

Yazma başarısız olursa söz kaybolmaz; daha sonra yeniden yazılmak üzere bekler ve yazılabildiği ilk fırsatta deftere girer. Deftere girmemiş bir söz, ajan tarafından biliniyormuş gibi sunulmaz. Defteri görmek için: `cv statement list`.
