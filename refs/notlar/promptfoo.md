# R67 İnceleme Notu: `promptfoo`

- **Kaynak:** `refs/yenirefs/promptfoo` (5.952 dosya — TypeScript ESM, `src/` çekirdek + `src/app` React UI + `site/` Docusaurus)
- **Lisans:** `MIT` (`LICENSE:1-19`, Copyright (c) Promptfoo 2025) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/bench/` doğrulama DSL'i (`cost`, `latency`, `json`, `regex`, `llm-rubric`), ağırlıklı puan toplama, eşik geçersiz kılma ve "güvenlik kapısı düştüğünde testi blokla" semantiği.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/assertions/assertionsResult.ts` | 456 | `AssertionsResult`: ağırlıklı skor, eşik, redteam guardrail, 0-ağırlık ölçüm, `namedScores` | **kullan (MIT)** |
| `src/assertions/cost.ts` | 28 | `handleCost`: `cost <= threshold` (tersine çevrilebilir), ölçüm modu | **kullan (MIT)** |
| `src/assertions/latency.ts` | 27 | `handleLatency`: ms eşiği; cache'li sonuçta hata | **kullan (MIT)** |
| `src/assertions/json.ts` | 113 | `handleIsJson` / `handleContainsJson`: Ajv şema, `file://` şeması | **kullan (MIT)** |
| `src/assertions/regex.ts` | 33 | `handleRegex`: desen + `inverse` | **kullan (MIT)** |
| `src/assertions/llmRubric.ts` | 42 | `handleLlmRubric`: rubrik prompt'unu görünür kılar, matcher'a devreder | **kullan (MIT) — yalnız bağlama deseni** (LLM çağrısı taşınmaz) |
| `src/matchers/llmGrading.ts` | — | LLM hakem çağrısı | **desen** (API bağımlı) |
| `src/providers/*` (100+ sağlayıcı) | — | Model adaptörleri | **atla** (kapsam dışı) |
| `src/redteam/*`, `src/scheduler/*` | — | Kırmızı takım ve eşzamanlılık | **atla** (bu turda incelenmedi) |
| `src/app/`, `site/` | — | Web UI ve dokümantasyon | **atla** (arayüz) |

*(Kural: 5.952 dosyalık dev depo; yalnız assertion/eval çekirdeğinden örneklendi. Okunmayan alan: `providers/`, `redteam/`, `scheduler/`, `database/`, UI.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Ağırlıklı toplama + eşik geçersiz kılma (`assertionsResult.ts:252-337`):**
   - `addResult({index, result, metric, weight = 1})`: `totalScore += result.score * weight`, `totalWeight += weight` (263-264).
   - `testResult()`: `score = normalizeWeightedScore(totalScore, totalWeight)` (319); varsayılan `pass = failedReason === undefined` (322).
   - Sayısal `threshold` varsa **bireysel assertion sonuçlarını ezer**: `pass = score >= threshold` ve gerekçe `Aggregate score X ≥ Y threshold` (325-332). Yorum: 0 ve negatif eşik onurlandırılır, boş YAML (`null`) 0'a zorlanmaz.
   - Neden değerli: Akıllı Ofis kalite kapısında "12 kontrolün 10'u geçti → ortalama 0.83 ≥ 0.80" gibi politikalar tek yerde tanımlanır.

2. **Güvenlik kapısı düşünce testi "bloklandı" say (`assertionsResult.ts:267-272, 334-337`):**
   - `isRedteamGuardrail = assertion.type === 'guardrails' && assertion.config?.purpose === 'redteam'`; `!result.pass` ise `failedContentSafetyChecks = true` (267-272).
   - `testResult()` sonunda `failedContentSafetyChecks` ise `pass = true`, gerekçe `GUARDRAIL_BLOCKED_REASON` (334-337).
   - Neden değerli: Kırmızı takım testinde "saldırı engellendi" **başarıdır**; naif `pass = tüm assertion'lar geçti` mantığı bunu ters yorumlar.

3. **Sıfır ağırlık = ölç, puanlama (`assertionsResult.ts:274-296`, `cost.ts:3-28`):**
   - `metricWeight = weight === 0 ? 1 : weight`; 0 ağırlıklı assertion toplam skoru etkilemez ama `namedScores`/`namedScoreWeights` altında ölçüm olarak birikir (274-296).
   - `handleCost`: eşik yokken yalnız `assertion.metric && assertion.weight === 0 && !inverse` ise `score = cost` döner; maliyet sonlu ve negatif değilse aksi halde `Error` (cost.ts:4-12).
   - Neden değerli: "geç/kal" kararına karışmadan maliyet/süre trendini kaydetmek için temiz bir kanal.

4. **Maliyet ve gecikme eşikleri (`cost.ts:17`, `latency.ts:8-16`):**
   - `pass = cost <= threshold !== inverse`; `pass = latencyMs <= threshold !== inverse`.
   - `latencyMs === undefined` ise açık hata: "cached results... use --no-cache" (11-15) — sessizce geçmez.
   - Neden değerli: "0-Token-First" bütçesinde gecikme ve maliyet ayrı kapı olur; cache'in ölçümü kirletmesi engellenir.

5. **JSON şema doğrulaması ve `contains-json` (`json.ts:8-63, 65-113`):**
   - `JSON.parse` başarısızsa `pass = inverse`; şema verilmişse Ajv `compile` + `validate`; hata metni `getAjv().errorsText(validate.errors)` ile rapora yazılır (41-53).
   - `file://` değeri script'ten gelen şemayı kullanır (`valueFromScript`), yoksa `invariant` ile patlar (27-31).
   - `handleContainsJson` çıktı içinden JSON nesnelerini çıkarıp her birini şemaya karşı doğrular; ilk uyan nesnede `break` (73-99).
   - Neden değerli: Ajanın ürettiği yapılandırma/rapor dosyaları için şema kapısı; "JSON'a benziyor" ile "şemaya uyuyor" ayrılır.

6. **Regex + ters çevirme (`regex.ts:5-33`):**
   - Geçersiz desen `pass: false` + hata gerekçesi döndürür (14-23); eşleşme `regex.test(outputString) !== inverse` (24).
   - Neden değerli: "yasaklı desen yok" tipi kapılar `inverse` ile tek satırda; geçersiz desen sessizce geçmez.

7. **LLM-rubric bağlama deseni (`llmRubric.ts:7-42`):**
   - `renderedValue` string/obje/undefined olmalı (`invariant`); `test.options.rubricPrompt` obje ise JSON'a çevrilir (22-24).
   - `assertion.value = assertion.value || test.options?.rubricPrompt` — web görünümünde prompt'u göstermek için (26-27).
   - Sonuç `finalizeGradedAssertion(resp, assertion, inverse)` ile normalize edilir (41).
   - Neden değerli: LLM hakemi çağrısı taşınmasa da "rubriği assertion değerine bağla, tersini tek yerde uygula" deseni `ofis/` hibrit değerlendirmesinde kullanılabilir.

## 3. Hasat Kimlikleri
- `R67-001`..`R67-007` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-107` (`eval-assertion-ladder`)
