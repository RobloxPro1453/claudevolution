# core/intent — alt-metin motoru (`cv intent`)

Sahibin şartı (2026-11-20): teknik olmayan sahip fikrini kısa söyler; söylemediği amaç, his ve beklenti çıkarılır ki revizyon döngüsü baştan kesilsin. Bu modül işin **0-token, belirlenimci** yarısıdır; boşlukları ana model tek turda sohbetten doldurur.

| Parça | Ne yapar |
|---|---|
| `classify(istek)` | `templates/expectations/<tür>.json` anahtar sözcükleriyle tür (not, görev, dosya, medya, çizim, tablo, sohbet, araç) |
| `card(istek)` | Türün **söylenmeyen beklentileri** (`[E:id]`), en çok 7 seçenekli soru (yalnız sahibin seçimi ve yanlışı pahalı olanlar; istekte cevaplanmış olan sorulmaz ama listelenir), "X gibi" benzetmesinin hangi yanının kastedildiği sorusu, `--self-test` adımları |
| `renderIntent(kart)` | `docs/INTENT.md`: "Anladığım şu" (kim/ne zaman/neden/his/mükemmel/sinir), kararlar ("aksi söylenmedikçe" varsayılanlar), kabul ölçütleri, ölçüm |
| `coverage(cfg)` | Her `[E:id]` yol haritasına ya da bir tarife ulaştı mı; eksik = plan onaylanmaz |
| `delivered(cfg, tur)` | Her `finalForm.criteria` gerçekten denendi mi: ✓ geçti, ✗ kaldı, ~ denenmedi (self-test iddiaları `Self-test: <adım>`) |
| `renderDelivered(sonuç)` | Ölçüt tablosu (✓/✗/~, kalanın nedeni) + `Karşılanan: P/N · denenmedi: U · kalan: F` |

## Komutlar

`target.js` istek ve proje ipuçlarından iş türü, biliniyorsa hedef platform ve uygun denetimi önerir. `custom` alanı tanınmayan işleri projenin kendi örneğiyle tanımlar. `intent --apply` boş ayarları doldurur. `check.kind`, `build`, `test` ve `finalForm` üzerinden projenin kendi teslimini tarif edebilirsin. [Denetim türleri](../check/README.md).

`kip`, `select` ve `intent` istekten zaman tercihini çıkarır. `targetSeconds` yaklaşık hedeftir, aşıldığında çalışma devam eder. `deadlineSeconds` kesin sınırdır. Süre belirtilmediyse ikisi de boştur. `intent` JSON'unda yalnız tespit edilen alan eklenir. Bu alanlar ajana yön verir, çalışan bir süreci sonlandırmaz.

```
cv intent "<istek>" [--kind tür] [--apply] [--json]   kart (+ yığın önerisi); --apply: docs/INTENT.md + check.selfTest.steps + finalForm.criteria (boşsa)
cv intent coverage                                     [E:...] maddeleri planda mı
cv intent coverage --delivered                         her ölçüt denendi mi (✓/✗/~); --json: nesne
cv intent kinds                                        katalog
```

## Kullanıcı örneği

`cevaplar.json` dosyasına yalnız netleşmiş kararları ekle. Metinle sınanabilen bir örnek için `input` ve `expected` alanlarını birlikte kullan.

```json
{"goal":"Yinelenen kayıtları temizle","input":"İzmir,İzmir,Çorum","expected":"İzmir,Çorum","outOfScope":"Sıralama değişmeyecek","delivery":"Komut satırı aracı"}
```

1. `cv intent "Tekrarları kaldıran CLI yaz" --answers-file cevaplar.json --apply` ile kartı oluştur. İlk uygulamada `check.example` ve `[E:owner-example]` ölçütü yazılır. Var olan kartın yanına gelen `.new` önerisi yürütmeye aktarılmaz.
2. `.evrim/config.json` içinde `check.exampleCmd` için projenin komutunu belirt. Örneğin `["node", "filter.cjs"]` kullanıyorsan `filter.cjs` içindeki `console.log([...new Set(process.env.CV_EXAMPLE_INPUT.split(','))].join(','))` satırı bu örneği çalıştırır. Gerçek projede komut ürünün kendisini çağırmalı.
3. Metin çıktısı örneğini `check.exampleCmd` ile çalıştır. Projenin mevcut testi bir kabul akışını gerçek çıktıyla ölçüyorsa aynı testi `check.testSteps` ile eşleştir; örneğin [mevcut test rehberini](../check/README.md#mevcut-testle-kullanıcı-akışını-doğrulama) izle. `cv check` ardından `cv intent coverage --delivered` çalıştır. Eksik komut denenmedi, yanlış çıktı başarısız görünür. Genel bir testin geçmesi örneği veya ölçülmemiş bir akışı geçirmez.

`cv delegate brief` ve görev ajanı önce doğrulanmış `.evrim/intent-spec.json` kilidini, kilit yoksa `docs/INTENT.md` kartını kullanır. Önerilen kaynaklar görev için ayrıca seçilir. Kilit bozuksa veya `--apply` kilitle çelişiyorsa işlem durur. Etkin kapsamı değiştirince önceki kanıtı yenile. Yeni bir kartı elle devralırken `check.example` ve `finalForm.criteria` içindeki örneği de birlikte güncelle.

## Kurallar (LoopTroop PROM4/PROM5 görüşme ilkeleri, MIT)

Sorular 1-3'lük değişken partilerde, seçenekli, sade dille; üst sınır hedef değildir. İstekte örtük cevaplanmış soru sorulmaz, karta "istekte söylendi" diye yazılır. Sahibin kelimesi varsayılandan üstündür. Kapsam denetimi kod yazılmadan önce, maket görüntüsüyle birlikte "Anladığım şu" gösterilirken yapılır: revizyonun en ucuz anı.

## Adaptif mülakat (`adaptive-interview.js`)

İstek uzunluğuna değil karmaşıklığına bakar: basit istekte 1-2, ortada 3-4, karmaşıkta en çok 7 soru. Saf ve belirlenimci; dosya, ağ ve saat yok. Akış: `assessComplexity` → `nextQuestion` (döngü) → `extractImplicitNeeds` → `lockSpec` → `verifyCoverage`. `intent.js` değişmez; bu modül ondan bağımsızdır (yalnız `node:crypto`).

| Parça | Ne yapar |
|---|---|
| `assessComplexity(istek)` | Dosya/teknoloji, belirsizlik, entegrasyon/dağıtım, güvenlik/veri ve çoklu platform sinyalleri; `{ level, score, questionBudget, signals }` |
| `nextQuestion(state, istek)` | `state = { answers, asked, questionBudget }`; istekte ya da cevaplarda çözülmüş soruyu atlar, en çok 7 seçenek, "X gibi" için ayrı soru; bütçe dolunca `done:true` |
| `extractImplicitNeeds(istek, cevaplar)` | Söylenmeyen ihtiyaçlar `[{ id: "E1", text, confidence, why }]`; `why` istekteki izi gösterir, özellik uydurulmaz |
| `lockSpec({ request, answers, needs, scope })` | `spec`, `sha256`, `locked`, `openQuestions`, `scopeCeiling: { v1, v2 }`, `coverageOk`; açık soru varsa kilit yok, hepsi kapalıysa SHA-256 |
| `verifyCoverage(specText, needs)` | Her `[E:id]` planda mı: `{ ok, covered, missing, missingIds }`; eksikse onay durur |
