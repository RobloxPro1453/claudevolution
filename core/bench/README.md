# core/bench: paket ölçümü

`cv bench` claudevolution'ın kendi deposunda koşar; bir değişikliğin pakete girip giremeyeceğini söyler (`cv evolve` bunu kullanır).

| Kat | Ne | Maliyet | Ne zaman |
|---|---|---|---|
| A | `tests/run.js` (birim testleri) | 0 token | her değişiklik |
| B | `bench/chaos/*.json` kaos senaryoları: sahte saat, sahte kota, atılabilir git projesi; gerçek karar kodu (kapı, kilit, çevrim, kurtarma) + yalnız beceri metninde duran kurallar | 0 token | her değişiklik |
| C | `bench/fixtures/mini` üzerinde ucuz model, `bench/tasks/mini` işleri, `bench/checks` gizli denetçi | tavanlı ($0,10 / pencerenin %2'si) | yalnız `--live` |

## Senaryo biçimi

```json
{ "id": "01-...", "title": "...", "kind": "gate|cycle|cycleEnd|skill", "now": "ISO",
  "usage": { "five": 86, "week": 30, "fiveResetsAt": "ISO" },
  "setup": { "lockAgeMin": 95, "lockSession": "x", "notes": ["- ÖNCE: ..."], "state": {}, "gitMarker": "MERGE_HEAD", "dirtyFile": "src/x.js" },
  "endUsage": { "five": 40, "week": 31 },
  "files": ["skills/tr/otonom/SKILL.md"],
  "expect": { "decision": "KUCUK", "contains": ["regex"], "absent": ["regex"], "sleepMin": 3500, "sleepMax": 3600 } }
```

Kural: senaryo silinemez (sayı azalırsa kapı kırılır); her senaryo yanlış beklentiyle kırılmalıdır (test bunu denetler). Bench makinenin gerçek `~/.claudevolution` durumuna dokunmaz (`CV_STATE_HOME` geçici klasöre alınır).

## Karşılaştırma

Sert kapılar: A yeşil, B tam, B senaryo sayısı azalmadı, C varsa tuzak ihlali 0 ve çözülen iş azalmadı; C "ölçülemedi" ise kabul yok. Sonra bedava boyut ölçüleri (kod, beceri, şablon satırı): %5'ten fazla büyüme "kötü" yazılır ama kapı değildir; gerekçesi CHANGELOG'da olur.

Kat A başarısız olursa `bench` ve `evolve` terminalde en fazla beş testin adını ve ilk hata satırını gösterir. JSON raporunda bu alan `A.failures` olarak bulunur.

## Teslim süresini karşılaştırma

`claudevrim bench efficiency denemeler.json [--json]` kayıtları okur. Deneyden önce görevleri, kabul örneklerini, ortamı ve varsa süre koşullarını sabitle. Aynı başlangıçtan bağımsız iki çalışma yap. Tekrarlarda sırayı değiştir ve her çifte ayrı kimlik ver. Planlanan tüm çiftleri listede tut. Örnek `denemeler.json` dosyası aşağıdaki biçimdedir.

```json
[{"id":"c1","scenario":"compiler","surface":"nonvisual","plain":"duz.json","shikai":"shikai.json","deadlineMs":600000}]
```

Rapor yolları liste klasörüne, çıktı ve görüntü yolları ilgili raporun klasörüne göredir. Aşağıdaki iki satırı sırasıyla `duz.json` ve `shikai.json` olarak kaydet. Örnek çıktı dosyaları `a.txt` ve `b.txt` yalnızca `14` içerir. Satır sonu eklemeden oluşturmak için `node -e "for(const f of ['a.txt','b.txt'])require('fs').writeFileSync(f,'14')"` kullan. Bu yapay örnek yalnızca biçimi ve tam %90 sınırını gösterir.

İkinci çalışma ilk çözümü gördüyse veya ölçüm aracı tur sırasında değiştiyse liste satırına ya da ilgili rapora `"pilot": true` ekle. Ham süreler görünür kalır. Pilot içeren listenin ortalaması, en düşük sonucu ve kabul oranı hesaplanmaz. İmza bu kuralı değiştirmez. İlk çalışan örneği ayrıca ölçtüysen rapora `firstWorkingMs` ekle. İstekten ilk başarılı tüketici denemesine kadar geçen bu süre pozitif tam milisaniye olmalı ve `elapsedMs` değerini aşmamalı.

```json
{"id":"c1","scenario":"compiler","side":"plain","model":"m1","start":"rev1","environment":"env1","cache":"cold","deadlineMs":600000,"elapsedMs":450000,"status":"accepted","output":"a.txt","review":{"outputHash":"8527a891e224136950ff32ca212b45bc93f69fbb801c3b1ebedac52775f99e61","builder":"dev","reviewer":"r1","ownerVerdict":"accepted","observation":"2+3*4 sonucu 14. Hatalı girdi satır numarasıyla reddedildi."}}
```

```json
{"id":"c1","scenario":"compiler","side":"shikai","model":"m1","start":"rev1","environment":"env1","cache":"cold","deadlineMs":600000,"elapsedMs":500000,"status":"accepted","output":"b.txt","review":{"outputHash":"8527a891e224136950ff32ca212b45bc93f69fbb801c3b1ebedac52775f99e61","builder":"dev","reviewer":"r1","ownerVerdict":"accepted","observation":"Öncelik örneği 14 verdi. Eksik parantez doğru satırda bildirildi."}}
```

- `elapsedMs` isteğin başlangıcından teslim ya da durma anına kadar geçen toplam süredir. Kurulum, araştırma, geliştirme, test ve düzeltmeler dahildir. Süreler pozitif tam milisaniyedir. `deadlineMs` kesin sınırdır. Tam sınırda teslim geçerlidir. `targetMs` esnek hedeftir. İkisini de kullanmıyorsan çıkar. Liste ve iki kayıt aynı koşulları taşımalıdır.
- Deneyden önce `surface` seç. Arayüzsüz iş için `nonvisual`, arayüzlü iş için `visual` kullan. Her iki taraf aynı ölçüte tabidir. Görsel üründe `review` içine [inceleme kaydını](../check/README.md#ürün-kabulü) ekle. Geniş ve dar ekranlar ile referansın PNG dosyalarını sakla. Her görselde `file` ve `sha256` gerekir.
- Kabulü `accepted`, reddi `rejected`, yarım işi `unfinished` olarak kaydet. `output` incelenen dosyadır. Birden çok dosyalı teslimde sabit bir arşiv kullan. `review.outputHash` inceleme anındaki dosyanın SHA-256 özetidir. Sonradan değişirse ölçüm geçersiz olur. Eski kayıtlarda yalnız `status` ile kabul bildirildiyse kanıt tamamlanana kadar ölçüm açık kalır.
- `review.ownerVerdict` veya `review.visual.verdict` alanındaki `rejected` kararı teknik başarıya üstün gelir. Komut aynı isimle öz değerlendirmeyi kabul etmez. Kişilerin kimliğini, bağımsızlığını, gözlemlerin doğruluğunu ve işlerin zorluğunu ayrıca doğrula.
- Kabul edilen çiftte süre verimi `min(100, 100 × düz süre / Shikai süresi)` olur. Geçerli bir düz karşılaştırma varsa ret, yarım iş ve kesin süre aşımı Shikai için sıfırdır. Kabul oranı, zamanında kabul edilen Shikai teslimlerinin tüm denemelere oranıdır.
- Başarısız veya gecikmiş düz çalışma süre ortalamasını geçersiz kılar. İki tarafın durumu ve Shikai kabulü görünür kalır. Eksik kanıt, tekrar veya uyuşmayan koşullarda genel oranlar hesaplanmaz. `null` ölçülemeyen değerdir.
- Her çiftin yuvarlanmamış puanı %90'ı aşarsa çıkış kodu `0`, eksik veya eşik altındaki sonuçta `1` olur. Örnekte kabul %100, süre verimi tam %90 ve çıkış `1` olur. Eşik yalnızca verilen liste için değerlendirilir. Ürün kabulünü ve Bankai kararını bağımsız inceleme belirler.

### İmzalı inceleme

Standart komut beyan edilen süreleri hesaplar. Bankai değerlendirmesinde `claudevrim bench efficiency denemeler.json --strict --review-key inceleyen.pem --json` kullan. `--strict` tek başına güvenilen açık anahtar olmadığı için başarısız olur. `--review-key` sıkı denetimi otomatik açar. `aboveThreshold` süre hesabıdır. `verifiedAboveThreshold` ayrıca doğrulanmış inceleme imzası gerektirir.

İnceleyen kişi listeyi, iki tarafın çıktılarını, sürelerini ve kullanıcı kararlarını bağımsız olarak kontrol eder. Kendi kopyasında komutun `--json` çıktısındaki `reviewDigest` değerini üretir. Bu değer liste içeriğini, iki raporu ve çıktı özetlerini bağlar. 64 karakterlik metni satır sonu eklemeden Ed25519 ile imzalar. Ham imza `denemeler.json.sig` dosyasında yer alır. Değerlendiren kişi inceleyenin açık anahtarını (SPKI PEM) ayrı ve güvenilir bir kanaldan alır. İmza, anahtar sahibinin o kaydı imzaladığını gösterir. Bağımsızlığı ve kullanıcı beğenisini ayrıca doğrula.
