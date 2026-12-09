# Senaryo — Ahmet ve "Raf"

Bu senaryo, **bizim programımızın** (harness) gerçek bir kullanıcıyla nasıl çalıştığını anlatır.
Ahmet hiçbir teknik şey bilmiyor; CodeRabbit'in ne olduğunu bile bilmiyor. Programın işi,
Ahmet'in sade Türkçesiyle anlattığı işi gerçek bir masaüstü programa dönüştürmek.

> **DÜZELTME (09.12.2026, sahip) — aşağıdaki "12 oturum / 30 gün" akışı YANLIŞ modeldir:**
> Bizde "bugün şunu yaptım, yarın şunu yaparım" geliştirme döngüsü **olmayacak**. Doğrusu:
> tek derin analiz (niyet kartı: kim, neden, istenen his, söylenmeyen beklentiler) →
> bitti sözleşmesi (`finalForm` + `cv check` kabul adımları) →
> **tek seferde nihai ürün** teslimi. Build/check turları programın içinde döner,
> kullanıcıya gün gün anlatılmaz. Tek istisna: aşırı karmaşık projede önceden ilan edilmiş
> kilometre taşları; her biri çalışan exe ile teslim edilir. Aşağıdaki oturumlar bu yüzden
> zaman çizelgesi olarak değil, **ürünün sağlaması gereken kullanım hâlleri** olarak okunur;
> o hâller baştan analizde çıkarılır, sonradan tek tek akla gelmez.

## Karar: Ahmet ne yapıyor?

Ahmet 38 yaşında, Kadıköy'de küçük bir sahaf işletiyor. Yaklaşık 1.200 kitabı var. Kitapları,
müşteri isteklerini, siparişleri ve fiyatları WhatsApp, bir defter ve bir Excel dosyasında
dağınık tutuyor. Kızı Zeynep bir ara Obsidian kurmuş; Ahmet karmaşık bulmuş, bırakmış.

Ahmet'in cümlesi: *"Obsidian gibi olsun ama benim işime yarasın. Daha akıcı olsun. Ben
anlamıyorum o eklenti işlerinden."*

Programımız bu isteği şuna çeviriyor: **"Raf"** — sahaf için yerel bir çalışma defteri.
Kitaplar, müşteriler, istekler ve siparişler birbirine bağlı notlar hâlinde duruyor; aralarında
gezinen sade bir grafik var; her şey bilgisayarda, çevrimdışı, tek exe. Obsidian'ın "bağlantılı
notlar" fikri var; eklenti laboratuvarı, ayar labirenti ve Markdown zorunluluğu yok. Geçişler
160–200 ms, arama yazarken anında; "akıcı" his buradan geliyor.

## Programın sözleşmesi (senaryo boyunca değişmez)

- Ahmet'ten kod, motor, klasör, git, terminal, port, hesap, anahtar istenmez.
- Oturum başına en fazla **iki** sade soru sorulur; "bilmiyorum" cevabı geçerlidir, program
  varsayılanı seçer ve seçimini tek cümleyle söyler.
- Motor, dil, kütüphane, test, paketleme: hepsi programın kararı. Ahmet'e yalnızca sonuç söylenir.
- İş arka planda sürer; Ahmet sekmeyi kapatsa da devam eder, bitince haber verir.
- Her oturum üç satırlık özetle biter: ne yapıldı, ne bozuldu, sırada ne var.
- Veri Ahmet'in: `Belgeler\Raf` altında okunabilir dosyalar; günlük otomatik yedek; son 7 güne
  geri dönüş.
- Hata olursa süslenmez: "Bozdum, geri alıyorum" denir; sessizce yutulmaz.
- Kullanıcıya sunucu/port açtırılmaz; sonuç çift tıkla açılan tek exe'dir.

---

## Oturum 1 — "Obsidian gibi ama benim işime yarasın"

**Gün 1, akşam.** Ahmet programı ilk kez açıyor. Karşısında tek bir şey var: büyük bir yazı
kutusu ve "Ne yapmak istiyorsun?" sorusu. Menü, şablon, "proje türü" yok.

Ahmet yazıyor: *"Obsidian gibi olsun ama daha akıcı. Kitaplarımı, müşterilerimi, siparişlerimi
bir arada tutayım. Ben teknik şey anlamıyorum."*

Program iki soru soruyor:

1. *"Kitapların şu an nerede duruyor?"* — Ahmet: "Excel'de, bir de WhatsApp'ta."
2. *"Sadece bu bilgisayarda mı çalışsın, yoksa telefonundan da görmek ister misin?"* — Ahmet:
   "Şimdilik bu bilgisayar."

Program cevap veriyor: *"Tamam. Bunu 'Raf' diye kuruyorum: kitaplar, müşteriler, istekler;
hepsi birbirine bağlı. İlk sürümde 'Bugün' ekranı ve kitap ekleme olacak. Klasörü
`Belgeler\Raf` altında hazırlıyorum. Yarım saat içinde haber veririm, sen kapatabilirsin."*

Ahmet kapatıyor, çay koyuyor. 24 dakika sonra bildirim: **"Raf hazır. Açayım mı?"**

## Oturum 2 — İlk raf: kitap ekleme

**Gün 2.** Ahmet "Aç" diyor; program derlediği uygulamayı açıyor. İçinde "Bugün", "Kitaplar",
"Müşteriler", "Defter" ve "Grafik" var. Ahmet önce kitap ekliyor: "Sabahattin Ali — Kürk Mantolu
Madonna, 1968, ciltli, 240 TL." Form tek ekran; kapak fotoğrafı isteğe bağlı.

Beş kitap ekledikten sonra arıyor: "kurk". Sonuç yok. Ekran görüntüsünü sohbete atıyor, tek
cümle: *"Türkçe harflerde arama bozuk."*

Program: *"Gördüm. Aramayı Türkçe karakterlere duyarlı hale getiriyorum; verin kaybolmayacak."*
Dört dakika sonra yeni sürüm açılıyor; "kürk" ve "kurk" ikisi de buluyor. Ahmet gülüyor:
*"Obsidian'da bunun için eklenti arıyordum."*

## Oturum 3 — Müşteri ve sipariş

**Gün 3.** Ahmet: *"Müşteri defteri lazım. Ayşe Hanım 'Kürk Mantolu Madonna' arıyor, ayırt
dedim. Kim ne istemiş, unutuyorum."*

Program tek soru soruyor: *"Bir müşteriyi kitaba bağlarken neyi kaydetmek istersin: sadece isim
mi, telefon da olsun mu?"* Ahmet: "Telefon da olsun."

Bir saat sonra: müşteri kartı, "bekleyen istekler" listesi, kitaptan müşteriye ve müşteriden
kitaba bağlantı. Ahmet Ayşe Hanım'ı "Kürk Mantolu Madonna"ya bağlıyor; kartta "bekliyor" işareti
çıkıyor. Kitap gelince tek tıkla "haber ver" listesine düşüyor.

## Oturum 4 — Excel'i içeri al

**Gün 5.** Ahmet: *"Excel'de 1.200 kitap var. Elle girmem imkânsız."* Dosyayı sürükleyip
bırakıyor.

Program önce inceliyor, sonra tek bir özet gösteriyor: *"1.143 satır okudum. 12 tanesi iki kez
geçiyor; birleştireceğim. 3 kitapta iki farklı fiyat var: hangisi doğru?"* Altında üç satır,
ikişer fiyat, tek tık seçenek. Ahmet üçüne de karar veriyor.

Yirmi dakika sonra: tüm kitaplar içeride, tekrarlar birleşmiş, fiyatlar seçilmiş. Program
"Rastgele 10 kitabı kontrol et" düğmesi koyuyor; Ahmet bakıyor, 9'u doğru, 1'inde yazar alanı
kaymış. Söylüyor; düzeltiliyor.

## Oturum 5 — WhatsApp yığını

**Gün 6.** Ahmet iki yıllık müşteri yazışmasını kopyalayıp yapıştırıyor: *"Buradan kim ne
istemiş çıkar."*

Program tek soru soruyor: *"Bazı mesajlar sipariş değil, sohbet. Sipariş olmayanları da
'istek' sayayım mı?"* Ahmet: "Hayır, sadece net istekler."

Program ayrıştırıyor; 214 istek çıkarıyor, 31'i belirsiz. Belirsizleri tek tek sormuyor; bir
liste hâlinde "bunları anlamadım, istersen sonra bakarsın" diye ayırıyor. Ahmet 20 dakikada
listeyi gözden geçiriyor; program onun düzeltmelerinden biçimi öğreniyor. Bir sonraki yapıştırma
daha temiz çıkıyor.

## Oturum 6 — Grafik, ama kalabalık değil

**Gün 8.** Ahmet: *"Obsidian'daki gibi top gibi bir görünüm olsun ama benim defterim gibi
davransın."*

İlk deneme 1.400 düğümle açılıyor; ekran çorbaya dönüyor. Ahmet: *"Bu ne, kapat bunu."*
Program tasarımı savunmuyor: *"Haklısın, hepsini birden göstermek yanlış. Sadece seçtiğin kitabın
çevresini göstereyim; gerisi sen yaklaştıkça gelsin."*

Yeni hâli: bir kitap seçilince yazarı, isteyen müşteriler, tedarikçi ve benzer kitaplar
beliriyor; uzaklaşınca yalnızca raflar kalıyor. Geçişler yumuşak, sürükleme akıcı. Ahmet kızına
gösteriyor: *"Bunu ben yaptım."*

## Oturum 7 — Defter ve hatırlatma

**Gün 10.** Ahmet: *"Her gün bir şey not ediyorum, sonra kayboluyor. Yarın kargoya verilecekleri
hatırlatsın."*

Program iki şey ekliyor: "Bugün" ekranında hızlı not kutusu ve otomatik hatırlatma listesi.
Hatırlatmalar akşam 21:00'den sonra sessiz; sabah 09:00'da tek özet. Ahmet tek cümleyle
ayarlıyor: *"Sabah dokuzda bir kez söyle, gece rahatsız etme."* Başka ayar yok.

## Oturum 8 — "Kim istemişti?"

**Gün 12.** Ahmet: *"Bu kitabı kim istemişti?"* diye yazıyor. Program cevap veriyor: *"Ayşe
Yılmaz, 3 Mart'ta istemiş; hâlâ bekliyor. Telefonu kartında."* Yanında kaynak: hangi not, hangi
tarih. Uydurmuyor; veride yoksa "kayıt yok" diyor.

Ahmet bir de *"bu ay en çok aranan yazarlar"* diye soruyor; program listeyi çıkarıyor. Bunun için
ayar, rapor ekranı, SQL yok; soru kutusu yeter.

## Oturum 9 — Tek exe, yedek, kısayol

**Gün 14.** Ahmet: *"Bunu annemin bilgisayarına da koyacağım; kurulum istemiyorum."*

Program paketliyor: tek exe, masaüstünde "Raf" kısayolu, sunucu yok, internet gerekmiyor.
Yedekleri `Belgeler\Raf\yedek` altına günlük zip olarak yazıyor; "son 7 güne dön" düğmesi var.
Ahmet interneti kapatıp deniyor: açılıyor. Yedeği geri yüklemeyi de deniyor: iki tık.

## Oturum 10 — Bir hafta gerçek kullanım

**Gün 21.** Ahmet bir haftadır kullanıyor. Şikâyetleri sırayla söylüyor: *"Fiyat alanı çok
küçük, gözümle zor görüyorum. Yazı biraz büyük olsun. Sayfa geçişi biraz yavaş, daha çabuk
olsun."*

Program üçünü de yapıyor; veriye dokunmuyor. Yeni sürüm aynı gün geliyor. Ahmet "önceki hâline
dön" derse dönüyor.

## Oturum 11 — "Bozuldu" korkusu

**Gün 23.** Ahmet yanlışlıkla 40 kitabı siliyor; panikle yazıyor: *"Her şey gitti, bozdum."*

Program sakin: *"Silme işlemini gördüm. Son yedek 22:10'da alınmış; 40 kitabı geri getiriyorum.
Diğerlerine dokunmuyorum."* İki dakika sonra kitaplar yerinde. Program bir de şunu ekliyor:
silmeden önce "çöp kutusu"na atma; 30 gün geri dönüş.

Ahmet: *"Bunu bana sormadan yapmasaydın korkardım."* Program: *"Bir daha olursa aynı şekilde
davranacağım; veri kaybı olmayacak."*

## Oturum 12 — Paylaşım ve devir

**Gün 30.** Ahmet: *"Müşteriye 'aradığın kitap geldi' diye liste gönderebileyim; bir de raf
etiketleri yazdırayım."*

Program WhatsApp'a hazır metin ve yazdırılabilir etiket sayfası ekliyor. Ahmet bir müşteriye
gönderiyor; çalışıyor.

Son oturumda program özet geçiyor: *"Raf bitti. Verin `Belgeler\Raf` içinde, yedeği her gün
alınıyor, çevrimdışı çalışıyor. Bundan sonra ne istersen yaz; ben sustuğum yerde duruyorum."*

Ahmet kızına yazıyor: *"Kızım, o Obsidian işini ben hallettim."*

---

## Bu senaryodan programımız için çıkan zorunluluklar

1. **Hafıza:** 12 oturum boyunca kararlar, sözlük (Ahmet'in deyimleri), veri şeması ve hata
   geçmişi taşınmalı; her oturum sıfırdan başlamamalı.
2. **Sade mülakat:** Oturum başına en fazla iki soru; teknik terim yok; "bilmiyorum" varsayılan
   seçtirir ve seçim tek cümleyle açıklanır.
3. **Otomatik karar:** Motor, dil, kütüphane, test, paketleme kullanıcıya sorulmaz; program
   seçer, sonucu söyler. (Motor seçim ekranı yok.)
4. **Arka plan + bildirim:** İş kapatınca sürer; bitince "hazır" der; kullanıcı beklemez.
5. **Gerçek çıktı:** Ekran maketi değil, çalışan exe; veri okunabilir dosyalarda; çevrimdışı.
6. **Güvenlik ağı:** Günlük yedek, çöp kutusu, "geri dön", sürüm geri alma; hata olunca açıkça
   söyleme.
7. **Görsel geri bildirim:** Ekran görüntüsü + tek cümle yeter; program neyin bozulduğunu
   bulmalı, savunmaya geçmemeli.
8. **Sade dil:** "Derleme, test, paket" yerine "hazırlıyorum, deniyorum, kutuya koyuyorum".
9. **Paylaşım:** Veriyi dışa aktarma (yazdırma, WhatsApp metni, yedek) ilk sürümden itibaren
   mümkün.
10. **Sunucusuz:** Kullanıcıya port, localhost, hesap, anahtar yok; tek exe.
11. **Derin niyet analizi (baştan, hepsi birden):** Program önce işi "psikolog düzeyinde"
    çözer — kim kullanacak, veri bugün nerede duruyor (Excel/WhatsApp/defter örnekleri
    ilk turda incelenir), "akıcı" ve "Obsidian gibi"den kastedilen his nedir, neye
    sinirlenilir. Söylenmeyen beklentiler katalogdan çıkarılıp her biri yol haritasında
    karşılığı olan bir kabul maddesine bağlanır (`cv intent`, `finalForm.criteria`);
    eksik madde plana giremez. Bu senaryodaki Türkçe arama, toplu Excel aktarımı,
    WhatsApp'tan istek çıkarma, kalabalık olmayan grafik gibi hâller sonradan keşif
    değil, baştan bu listenin maddeleridir.
12. **Tek seferde teslim:** Geliştirme kullanıcıya günlere bölünmez. İç turlar
    (yap → `cv check` → düzelt) bitince nihai exe teslim edilir; sonrası yalnız gerçek
    kullanım düzeltmesi ya da yeni sürüm isteğidir, ana geliştirme döngüsü değildir.
13. **Harness bunu taşır:** Bu davranışlar ekran süsü değil, harness'in işidir — niyet
    kartı, kabul adımları, ekran görüntüsüyle görsel denetim ve kendi kendini sınama
    (`--self-test`) fork edilen tabanın üstüne claudevolution katmanı olarak biner.
    Senaryodaki hiçbir ekran, sıfırdan arayüz yazmayı gerektirmez.
