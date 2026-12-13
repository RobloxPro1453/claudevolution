# VERİM KALİTE SKALASI (VKE-100) — Endüstri Standardı Tasarısı v1.0

> Amaç: claudevolution (ve onunla üretilen her ürünün) **verimini** tek bir sayıda, sonsuza dek
> geçerli bir cetvelle ölçmek. `%0 = rezalet` (hiçbir şey yapılmamış / bozuk teslim edilmiş),
> `%100 = tanrı seviyesi` (teorik sınır). Bu belge **standarttır**: formüller, çapalar ve bantlar
> burada sabittir; sürümlerden bağımsız ölçüm bu sabitliğe dayanır. Kod bu belgeye uyar, belge koda değil.

## 1. Kuramsal temel

### 1.1 Neden oranların geometrik ortalaması? (boyut analizi + telafi edilemezlik)
Tüm bileşenler boyutsuzdur (saniye/saniye, adet/adet, satır/satır). Boyutsuz büyüklüklerin
birleşimi ancak çarpımsal olabilir; toplama, bir bileşendeki açığı diğeriyle "satın almaya" izin
verir — oysa gerçekte telafi edilemez alanlar vardır (testler yeşil değilse hızın anlamı yoktur).
Ağırlıklı geometrik ortalama bu iki gereği aynı anda sağlar: boyutsuzluk korunur ve **herhangi bir
bileşen 0'a yaklaşırsa skor 0'a çöker** (zayıf halka ilkesi). Ağırlıklar, çok kriterli karar
kuramında (AHP türevi ikili karşılaştırma tutarlılığıyla) bir kez sabitlenmiş tablo değerleridir
(§4); sahada değişmez.

### 1.2 Carnot asimptotu (%100 neden pratikte erişilemez)
%100 bir "pazarlama notu" değil, fizikteki Carnot verimi gibi **teorik üst sınırdır**: sıfır süre,
sıfır hata, sonsuz kapsama, sıfır angarya aynı anda gerekir ve sonlu kaynakla erişilemez.
Formüllerdeki hiperbolik/logaritmik dönüşümler skorun 100'e **asimptotik** yaklaşmasını sağlar:
her gerçek girdiyle skor < 100'dür; 100 ancak limitte vardır. Bu, standardı 1 milyon versiyon
boyunca şişmeye karşı korur: kimse "not enflasyonu" yapamaz, çünkü çapa pazar değil fiziktir.

### 1.3 Psikometrik eşitleme (sürüm bağımsızlığı)
Sınav puanlarında olduğu gibi (örn. eşdeğerlilik çalışmaları), ölçek **önceki sürüme değil sabit
çapalara** bağlanır. Skor bir zincir değildir: `VKE(v+1) = f(v+1)` doğrudan ölçülür; önceki
sürümün skoru girdiye hiç girmez. Dolayısıyla hata birikimi (zincir sürüklenmesi) yoktur.
Standart revizyonu gerekirse (§8) eski-yeni ölçekler ortak "çapa görevler" (referans benchmark'lar)
üzerinden eşitlenir; geçmiş skorlar geriye dönük yeniden hesaplanabilir kalır.

## 2. Aksiyomlar

- **A1 Mutlak çapa:** 0 ve 100, sürümden/rakipden bağımsız sabitlerdir. 0 = teslimat yok veya
  teslimat bozuk (çarpımsal emici). 100 = §1.2 sınırı.
- **A2 Monotonluk:** Her bileşen iyileştikçe skor artar; hiçbiri skoru tek başına düşüremezken
  diğerini artıramaz (Pareto-güvenli alan).
- **A3 Sınırlılık:** Skor [0,100] aralığındadır; bileşenler (0,1] aralığındadır.
- **A4 Zincirsizlik (sürüm bağımsızlığı):** `VKE` hesabında önceki sürümün skoru, rozeti, tarihi
  yer almaz. 1. versiyon da 1.000.000. versiyon da aynı cetvelle ölçülür.
- **A5 Doyum:** Sayıca büyüyen girdiler (test adedi gibi) logaritmik doyuma girer; 10× büyüme
  skoru şişirmez, yalnız tavana yaklaştırır.
- **A6 Önce denetim, sonra puan:** Kendi beyan ettiği sayıya güvenilmez. Test sayısı yalnız
  bağımsız çapraz denetimden (Tier A audit `certain` sayısı) geçerse girdiye girer; denetim
  yoksa kapı (§5) skoru kilitler.
- **A7 Dürüst eksiklik:** Veri yoksa uydurulmaz. Eksik bileşen nötr prior + geniş belirsizlik
  aralığı üretir ve skor "geçici" işaretlenir.
- **A8 İyi oyun (Goodhart) savunması:** Skor hedef hâline gelirse bozulur; bu yüzden her bileşenin
  girdisi ya bağımsız denetimden geçer ya da ceza çarpanına bağlanır (§6).

## 3. Bileşenler (girdiler)

Her bileşen (0,1] aralığında boyutsuz bir orandır. Varsayılan kanıt dereceleri: **A** = kayıt
dosyasından doğrudan (`bench/baseline.json`, koşu logları); **B** = koşucu raporu (indirgenir);
**C** = tahmin (geniş aralık). Kanıt derecesi §5 belirsizlik aralığını belirler.

### 3.1 T — Test sağlığı (kanıt A)
`p = passed / total` (Tier A). `T = p^8`. Üs 8, "neredeyse hep yeşil" bölgesini keskinleştirir:
%99 geçiş bile tek başına 0.923'e düşürür — kırık test toleransı pratikte sıfırdır ama tolere edilebilirin bedeli görünür.

### 3.2 Au — Denetim bütünlüğü (kanıt A)
Çapraz denetim `verified` ise 1; değilse 0.35. `Au` aynı zamanda kapı tetikleyicisidir (§5).

### 3.3 C — Kapsama kapasitesi (kanıt A, doyumlu)
`N` = bağımsız denetimden geçmiş test adedi (`audit.certain`; yoksa `passed` girer ama Au düşer).
`C = ln(1+N) / ln(1+N0)`, `N0 = 1000` (sabit çapa). 554 testte C ≈ 0.915; 5000 testte ≈ 0.98 —
büyüme tavana asimptotik yaklaşır (A5), sayıyı şişirmek puan kazandırmaz.

### 3.4 S — Hız (kanıt A/B)
İki alt oran, eşit ağırlıkta:
- `S1` = takım hızı: `S1 = t_ref / (t_ref + t_A)`, `t_ref = 600 sn` sabit (tam takım bütçesi), `t_A` = baseline'daki Tier A süresi.
- `S2` = görev hızı: referans görevler (benchmark'lar) için `S2 = mean(b_ref / (b_ref + t_i))`, `b_ref = 30 dk` sabit (orta zorluk referans görev bütçesi), `t_i` ölçülen süreler.
`S = (S1 + S2) / 2`. Hiperbolik form süre 0'a inerken 1'e, sonsuza giderken 0'a asimptotiktir.

### 3.5 O — Odak / angarya oranı (şekil A)
`git ls-files` ile izlenen satırlar (binary hariç):
- `L_code`: `core/**/*.js` + ürün kaynak dosyaları (projeye özgü: örn. `src/**`)
- `L_over`: belge/islelet metinleri — tüm izlenen `*.md` (hariç: `evolution/CHANGELOG.md`, `evolution/REJECTED.md` defterler ve `bench/**`)
`O = L_code / (L_code + L_over)`. Angarya kodun önüne geçtikçe (şişkin iskelet) O düşer. 0.5 üstü disiplinli, 0.25 altı iskelet boğulmasıdır.

### 3.6 Q — Ürün kalitesi (kanıt B, indirgenir)
Referans benchmark'larda istenen özelliklerin gerçekleşen oranı: `Q_i = gerçekleşen_özellik / istenen_özellik`.
Raporlanan gerçekleşme, kanıt katsayısı ile indirgenir: bağımsız test koşumu gördüyse (A) 1.0,
koşucu beyanı (B) 0.90, göz kararı (C) 0.75. `Q = mean(Q_i × kanıt)`.

### 3.7 D — İlk geçiş verimi (kanıt A)
`D = kabul / (kabul + red)`: **son 20 evolve olayı** penceresiyle (yakın davranış). Olay sırası
dosya tarihinden değil `git log` commit zamanından alınır (kabul commit'i `evrim: <ad> kabul`,
red commit'i `evrim: <ad> reddedildi`) — aynı gün içi sıralama da böyle deterministikleşir.
İlk seferde doğru yapma disiplini; sürekli red görülen süreç D ile cezalandırılır.

## 4. Birleştirme

Ağırlıklar (sabit, toplam 1): **T 0.20 · Au 0.10 · C 0.10 · S 0.15 · O 0.10 · Q 0.25 · D 0.10**

```
VKE = 100 × Π  bileşen_i ^ ağırlık_i        (ağırlıklı geometrik ortalama)
```

Kapılar (çarpımsal değil, tavan kilidi):
- Denetim doğrulanmadıysa (`Au < 1`) → skor en fazla **39** ("kanıt yok").
- `p < 0.90` ise → skor en fazla **24** ("bozuk teslimat").
- Ölçümde eksik bileşen varsa → skor **geçici** işaretlenir, aralık (§5) genişler.

## 5. Belirsizlik aralığı (dürüstlük bandı)

Her ölçüm `[VKE_lo, VKE_hi]` olarak raporlanır:
- `hi`: B/C kanıtlı bileşenler indirgenmeden (kanıt katsayısı 1.0).
- `lo`: B bileşenler ×0.85, C bileşenler ×0.70 ile yeniden.
Aralık genişliği kanıt kalitesini gösterir; dar aralık = sağlam ölçüm, geniş aralık = "bilgi zayıf".
Nokta skor her zaman `lo–hi` ile birlikte yazılır; tek başına sayı yanıltır.

## 6. Goodhart savunmaları

1. **Sayı şişirme:** C logaritmik doyumlu; sahte test çapraz denetimde (`certain`) elenir (A6).
2. **Test silme:** Toplam test sayısı azalırsa C düşer; ayrıca kabul kapısı "test sayısı azalmadı" der (§3.7 üretimi etkiler).
3. **Hız için kalite kesme:** Q ağırlığı en yüksek (0.25); S'yi Q pahasına büyütmek geometrik ortalamada kaybettirir.
4. **Belge gizleme:** O, izlenen tüm .md'leri sayar; dosyayı silmek O'yu artırır ama §3.5 tanımı git izine bakar — silinen belgeyle ürünün bakımı da zorlaşır, Q/D üzerinden geri döner.
5. **Kendi kendini notlama:** Q, desktop-design becerisindeki "kendi işini kendin notlama" kuralıyla aynı çizgidedir; B kanıtı indirgenir.

## 7. Bantlar (seviye adları)

| Skor | Seviye | Anlamı |
|---|---|---|
| 0 | **Rezalet** | Hiçbir şey yapılmamış ya da bozuk teslim edilmiş |
| 1–9 | Harabe | Sınıfta kalınacak hâl |
| 10–29 | Ham | Çalışıyor ama disiplinsiz; angarya baskın |
| 30–49 | Çırak | Temel sağlam, verim düşük |
| 50–69 | Usta | Sağlam ve verimli ürünler çıkıyor |
| 70–84 | **Enterprise** | Endüstri sınıfı: denetimli, dokümante, sürdürülebilir |
| 85–94 | Üstad | Nadir: neredeyse her eksen güçlü |
| 95–99 | Tanrı seviyesine yakın | Sınırın hemen altı; kusursuz sayılmaz ama frontier'da |
| 100 | **Tanrı seviyesi** | Teorik sınır (asimptotik; pratikte yaklaşılır, varılmaz) |

## 8. Sürüm bağımsızlığı ve standart revizyonu

- **Neden 1.000.000 versiyonda da çalışır:** (a) girdiler sürümden bağımsız fiziksel oranlardır
  (geçiş oranı, süre, satır payı); (b) çapa sabitleri (§3: 1000 test, 600 sn, 30 dk) sayıların
  milyon versiyon sonra bile aynı anlamı taşımasını sağlar; (c) log/hiperbol doyumları büyümeyi
  tavana bağlar — ne olursa olsun skor 100'ü aşamaz, 0'ın altına inemez, zincir hatası birikmez.
- **Standart donması:** Bu belgenin sabitleri (çapalar, ağırlıklar, üsler) v1.0'dır ve **değiştirilmez**.
  Gerçekten gerekirse yeni standart sürümü (v2.0) yazılır; eski sürümle yeni sürüm, aynı referans
  görevler iki kez ölçülerek eşitlenir (conversion tablosuEk'e eklenir). Geçmiş skorlar eski
  standartla yaşamaya devam eder — tarih yeniden yazılmaz.
- **Ölçüm sıklığı:** her kabul evolve'unda baseline güncellendiği için skor o anki değerle
  hesaplanabilir; benchmark koşularında Q/S yenilenir.

## 9. Ölçüm protokolü

1. Girdiler `bench/baseline.json` (T, Au, C, S1), `git ls-files` satır sayımları (O),
   `evolution/CHANGELOG.md` + `REJECTED.md` (D), benchmark kayıtları (S2, Q) dosyalarından alınır.
2. Hesap §4 formülüyle; aralık §5 ile; kapılar (§4) uygulanır.
3. Çıktı formatı: `VKE = <nokta> [lo–hi] (<seviye>) [geçici varsa işaretli] bileşenler: T… Au… C… S… O… Q… D…`.
4. Ölçümü yapan, girdilerin dosya:satır karşılığını rapora ekler (denetlenebilirlik).

## 10. Ek: v3.0.3 güncel ölçümü

*(Ölçüm bu standardın yazıldığı oturumda hesaplanmıştır; girdiler ve ara değerler §9.4 uyarınca aşağıdadır.)*

| Bileşen | Girdi | Değer | Kanıt |
|---|---|---|---|
| T | Tier A 554/554 | 1.000 | A |
| Au | çapraz denetim doğrulandı | 1.000 | A |
| C | N=554, ln(555)/ln(1001) | 0.915 | A |
| S | S1: 600/(600+545.3)=0.524; S2: grafik 14dk→0.682, veresiye 6dk→0.833, ort 0.757 | 0.641 | A/B |
| O | `git ls-files`: core JS 20.294 satır / (20.294 + izlenen .md 6.625) | 0.754 | A |
| Q | grafik 12/13×0.90, veresiye 11/11×0.90, ort | 0.865 | B |
| D | git log son 20 evolve olayı: 11 kabul / 20 | 0.550 | A |

**Sonuç: VKE = 81.9 [80.7–84.1] (Enterprise)** — kapı tetiklenmedi (denetim doğrulandı, p=1).
Yorum: test/denetim/kapsama eksenleri tavana yakın (1.000/1.000/0.915); skoru aşağı çekenler
hız (0.641; tam takım 545 sn hâlâ ağır) ve ilk-geçiş verimi (0.550; son haftaların red yoğunluğu).
81.9, Üstad bandına (85) 3 puan uzaktadır; en ucuz kazanç S eksenidir (takım süresi), en pahalısı D'dir (süreç disiplini zamanla telafi edilir).
