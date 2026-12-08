# i-adaptive-interview — rapor

## Değişen dosyalar

- `core/intent/adaptive-interview.js` — **YENİ** (530 satır). Saf, belirlenimci; yalnız `node:crypto`.
- `core/intent/README.md` — sonuna "Adaptif mülakat" bölümü eklendi; mevcut içerik korundu.
- `tests/adaptive-interview.test.js` — **YENİ** (19 test).
- `refs/notlar/_kod_dal/i-adaptive-interview.md` — bu rapor.

`core/intent/intent.js`, `tests/run.js`, `package.json`, `core/lib/` ve diğer ajan dosyalarına dokunulmadı. Git komutu çalıştırılmadı.

## Export sözleşmeleri

```js
import {
  MAX_QUESTIONS,          // 7
  MAX_OPTIONS,            // 7
  LEVELS,                 // ["basit","orta","karmasik"]
  assessComplexity, nextQuestion, extractImplicitNeeds, lockSpec, verifyCoverage
} from "core/intent/adaptive-interview.js";
```

- `assessComplexity(request)` → `{ level, score, questionBudget, signals }`
  - `signals = { files, tech, uncertainty, integration, securityData, platforms }` (ham sayımlar).
  - Skor: dosya ×0.5, teknoloji ×1, belirsizlik ×1, entegrasyon ×1.5, güvenlik/veri ×1.5, çoklu platform `(n-1)×2`; her sinyal tavanlı.
  - Eşik: `<3 basit`, `3–6.9 orta`, `>=7 karmasik`.
  - Bütçe: basit 1–2, orta 3–4, karmaşık 5–7 (en çok 7).
- `nextQuestion(state, request)` → `{ id, question, options, allowFreeText, done, budget, asked, remaining }`
  - `state = { answers?, asked?, questionBudget? }`; fonksiyon state'i **değiştirmez**.
  - Çağıran sorduğu kimliği `state.asked`'e ekler, cevabı `state.answers[id]`'ye yazar (seçenek indeksi veya serbest metin).
  - İstekte söylenen (`answeredBy` sözcükleri) veya `answers`'ta dolu olan soru atlanır; `asked` içindekiler tekrar sorulmaz.
  - "X gibi" benzetmesinde önce `id:"like"` sorusu gelir.
  - `done:true` olunca `question:null`, `options:[]`, `allowFreeText:false`.
- `extractImplicitNeeds(request, answers={})` → `[{ id:"E1", text, confidence, why }]`
  - Kimlikler katalog sırasıyla `E1..En`; `confidence` 0–1; `why` istekteki izi/cevabı gösterir.
  - Kapsar: boş/hata/yükleme, veri kaybı, gizlilik, erişilebilirlik, geri alma, ölçek, Windows/tek `.exe`, çevrimdışı, dışa aktarma/yedek, test/kanıt.
  - Çelişki bastırma: `answers.data` bulut/sunucu ise çevrimdışı ihtiyacı üretilmez.
- `lockSpec({ request="", answers={}, needs=[], scope={} })` → `{ spec, sha256, locked, openQuestions, scopeCeiling, coverageOk, coverage }`
  - `scope = { v1, v2, plan?, items?, park?, ceiling?, openQuestions? }`; `v1`/`v2` metin veya dizi kabul eder, kırpılır/tekilleştirilir.
  - `needs` boşsa `extractImplicitNeeds` ile üretilir.
  - `openQuestions`: `scope.openQuestions` + `answers.openQuestions` + boş/"emin değilim" cevapları. Hepsi kapalıysa `locked:true` ve `sha256` 64-hex; açık varsa `locked:false`, `sha256:null`.
  - `coverageOk`: plan verildiyse planda `[E:id]` aranır; plan yoksa spec'in kendisi denetlenir (ihtiyaçlar spec'te olduğundan tam).
  - `coverage = { ok, covered, missing:[{id,text}], missingIds }`.
- `verifyCoverage(specText, needs)` → `{ ok, covered, missing, missingIds }`
  - `needs` öğesi `{id,text}` veya düz `"E1"` string olabilir; yinelenen kimlik bir kez sayılır.

Not: SPEC mührü cevapları kimliğe göre sıralayarak üretir; aynı girdi aynı SHA-256'yı verir. Sayısal cevap indeksleri spec'te ilgili seçenek metnine çevrilir.

## Test sonucu

```
node -e "import('./tests/adaptive-interview.test.js').then(async()=>{const {runAll}=await import('./tests/harness.js');process.exit((await runAll())?1:0)})"
19/19 test geçti (0.0 sn)
```

Kapsananlar: basit/orta/karmaşık bütçe, belirlenimcilik, istekte ve `answers`'ta çözülmüş soruyu atlama, 7 seçenek sınırı, "X gibi" ayrı sorusu, zımni ihtiyaç çıkarımı (uydurma yok), çevrimdışı bastırma, açık soruda `locked:false`, kapalıda SHA-256 + `locked:true`, kapsam tavanı normalizasyonu, `[E:]` eksiğinde `coverageOk:false`, `verifyCoverage` ayrıntısı.

## Bilinen eksikler / doğrulanamadı

- Mülakatın canlı LLM/UI bağlantısı, `.evrim/spec.md` yazımı ve `cv intent` CLI komutu bu ajanın kapsamı dışında; modül yalnız saf metin/nesne üretir.
- Soru bankası ve ihtiyaç kataloğu sabit Türkçe sezgiseldir (ek/spesifik ürün adları sınırlı); yeni türler için genişletme gerekir.
- Kapsam tavanı (`v1`/`v2`) yalnız çağıranın verdiği `scope` ile dolar; istekten otomatik v1 maddesi türetilmez (uydurma özellik yasağı).
- `locked` ile `coverageOk` ayrı kapılardır: kapsam eksiği onayı durdurur ama SHA-256 kilidini tek başına açmaz; ana ajan ikisini birlikte kontrol etmeli.
- Karmaşıklık eşikleri küçük örnek kümesiyle kalibre edildi; gerçek istek dağılımında ölçüm gerekir.

## Ana ajan için arayüz notu

- Modül `intent.js`'i import etmez; `nextQuestion` ve `lockSpec` doğrudan kullanılabilir.
- `nextQuestion` çağrı döngüsü: `q = nextQuestion(state, istek); if (q.done) dur; state.asked.push(q.id); state.answers[q.id] = cevap;`
- `lockSpec` dönüşündeki `spec` doğrudan dosyaya yazılabilir; `sha256` yalnızca `locked:true` iken doludur.
