# R82 İnceleme Notu: `node-DeepResearch`

- **Kaynak:** `refs/yenirefs/node-DeepResearch` (82 dosya — TypeScript, `ai` SDK + zod)
- **Lisans:** `Apache-2.0` (`LICENSE:1-2`, `Copyright 2020-2025 Jina AI Limited. All rights reserved.`) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** Token bütçesiyle sınırlı derin-arastırma ajanı. `ofis/` için en değerli üç mekanizma: **sayaç-tabanlı token bütçe döngüsü**, **çok katmanlı bozuk-JSON kurtarma**, ve **kötü-deneme kontenjanı (bad-attempt allowance)** ile tekrardan çıkış. MCP değil, araç-çağrılı akıl yürütme hattı.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/agent.ts` | 1.213 | Ana döngü: `while (totalTokens < regularBudget)`, eylem kapıları (`allowSearch/Read/Answer/Reflect`), değerlendirici entegrasyonu, kötü-deneme muhasebesi | **kullan (Apache-2.0)** |
| `src/utils/token-tracker.ts` | 76 | `TokenTracker extends EventEmitter`: `trackUsage(tool, usage)`, `getTotalUsage()`, `getUsageBreakdown()` araç-başına, `reset()` | **kullan (Apache-2.0)** |
| `src/utils/action-tracker.ts` | 43 | `ActionTracker`: `{thisStep, gaps, totalStep}` durumu, `trackAction`, `trackThink`, `reset` | **kullan (Apache-2.0)** |
| `src/utils/safe-generator.ts` | 286 | `ObjectGeneratorSafe`: 3 katmanlı JSON kurtarma + damıtılmış şema yedek modeli + özyinelemeli `numRetries` | **kullan (Apache-2.0)** |
| `src/utils/schemas.ts` | 336 | `MAX_URLS_PER_STEP=5`, `MAX_QUERIES_PER_STEP=5`, `MAX_REFLECT_PER_STEP=2`, `MAX_CLUSTERS=5`; zod `.max()` ile zorlama | **kullan (Apache-2.0)** |
| `src/tools/research-planner.ts` | 85 | Alt-problem ayrıştırma prompt'u: diklik matrisi <%20 örtüşme, ikame testi, %90 kapsama | **desen** (prompt mühendisliği) |
| `src/tools/error-analyzer.ts` | 120 | `analyzeSteps()`: `recap`/`blame`/`improvement` üçlü hata analizi | **kullan (Apache-2.0)** |
| `src/tools/evaluator.ts` | 677 | `evaluateQuestion`, `evaluateAnswer`: `definitive`/`freshness`/`plurality`/`completeness`/`strict` değerlendiricileri | **kullan (kısmi)** — ana akış okundu, prompt'lar okunmadı |
| `src/config.ts` | 155 | `getToolConfig(toolName)`: araç başına model/sıcaklık/maxTokens geçersiz kılma | **kullan (Apache-2.0)** |
| `src/tools/*` (diğer ~20 araç) | 28–555 | `jina-rerank`, `jina-dedup`, `jina-latechunk`, `serper-search`, `cosine`, `embeddings`, `segment`, `reducer`, `code-sandbox` | **atla** (bu turda açılmadı) |
| `src/utils/{text-tools,url-tools,image-tools,axios-client,date-tools}.ts` | 61–938 | Metin/URL/görsel yardımcıları, axios sarmalayıcısı | **atla** (`doğrulanamadı`) |
| `src/evals/`, `src/__tests__/`, `src/tools/__tests__/` | — | Değerlendirme ve Jest testleri | **test** (okunmadı) |
| `config.json`, `Dockerfile`, `.env` örneği | — | Sağlayıcı/model matrisi, konteyner | **atla** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Sayaç-Tabanlı Bütçe Döngüsü (`agent.ts:498-518`, `agent.ts:522`):**
   - `const regularBudget = tokenBudget * 0.85;` — yorum: "reserve the 10% final budget for the beast mode" (`agent.ts:498-499`). **Dikkat: yorum %10 diyor, kod %15 ayırıyor** — belge/kod uyuşmazlığı; uyarlarken tek kaynak seçilmeli.
   - `while (context.tokenTracker.getTotalUsage().totalTokens < regularBudget)` (`agent.ts:518`) — **tur sayısı değil, tüketilen token** döngü koşulu.
   - Varsayılan `tokenBudget: number = 1_000_000` (`agent.ts:420`).
   - Her turda `budgetPercentage = (total / tokenBudget * 100).toFixed(2)` loglanır (`agent.ts:522`).
   - Değer: `core/metrics/usage.js` + `core/autonomy/cycle.js` için "bütçe-bitişli döngü" — sabit tur sayısından daha dürüst.

2. **Araç-Başına Token Muhasebesi (`token-tracker.ts:26-61`):**
   - `trackUsage(tool, usage)` her çağrıyı `{tool, usage}` olarak biriktirir ve `emit('usage')` yapar (`:26-30`).
   - `getUsageBreakdown()`: `acc[tool] = (acc[tool] || 0) + usage.totalTokens` → **hangi aracın yaktığı** görünür (`:56-61`).
   - `printSummary()` bütçe + toplam + kırılım basar (`:64-71`); `reset()` sayacı sıfırlar (`:73-75`).
   - `getTotalUsage()` ve `getTotalUsageSnakeCase()` ikiz; her ikisinde de `const scaler = 1` — **3x çarpanı yorum satırına alınmış** (`:34-36`, `:46-48`). Ölü sabit: uyarlarken kaldır.
   - Değer: `ofis/` kota paneli için "motor/araç bazında yanma" kırılımı; tek toplam yeterli değil.

3. **Adım Başına Sert Kotalar (`schemas.ts:6-9`):**
   - `MAX_URLS_PER_STEP = 5`, `MAX_QUERIES_PER_STEP = 5`, `MAX_REFLECT_PER_STEP = 2`, `MAX_CLUSTERS = 5`.
   - Yalnız sabit değil, **zod şemasında `.max()`** ile de zorlanır (`schemas.ts:186-187, 200-201, 279-280, 315-316, 323-324`) → model çıktısı şema düzeyinde reddedilir.
   - Ayrıca `agent.ts:405` `if (searchedQueries.length > MAX_QUERIES_PER_STEP)` ikinci savunma.
   - Değer: "sabit var ama uygulanmıyor" anti-desenini (bkz. R80-011) önleyen **çift uygulama** deseni.

4. **Dinamik Eylem Kapıları (`agent.ts:484-487, 553-568`):**
   - `allowAnswer/allowSearch/allowRead/allowReflect/allowCoding` bayrakları.
   - `allowRead = allowRead && (weightedURLs.length > 0)` → URL yoksa okuma **şemadan çıkar** (`:566`).
   - `allowSearch = allowSearch && (weightedURLs.length < 50)` → 50'den fazla URL birikince arama kapanır (`:568`); yorum: "disable search when too many urls already".
   - `allowReflect = allowReflect && (gaps.length <= MAX_REFLECT_PER_STEP)` (`:524`).
   - Her tur sonunda tümü `true`'ya sıfırlanır (`:604-609`).
   - Değer: ajana "yapamayacağı eylemi" hiç sunmamak — prompt'ta yasak yazmaktan daha güvenilir.

5. **Soru Rotasyonu (`agent.ts:526`):**
   - `const currentQuestion: string = gaps[totalStep % gaps.length];` — açık sorular arasında **modülo** ile dönerek hiçbirinin aç kalmaması sağlanır.
   - Değer: çoklu hedefli turda tek hedefe saplanmayı önler; `core/orchestrate/` için ucuz ve etkili çözüm.

6. **Çok Katmanlı Bozuk-JSON Kurtarma (`safe-generator.ts:244-285`):**
   - Sıra: 1) `JSON.parse(rawText)` → 2) `jsonrepair(rawText)` (dinamik `import`) → 3) `Hjson.parse(rawText)` (sondaki virgül, yorum kabul) (`:249-282`).
   - Hepsi başarısızsa `logError` + orijinal hatayı fırlat (`:278-279`).
   - Değer: R80-009'daki el-yapımı konum onarımından **daha az riskli**; `core/lib/repair-json.js`'te önce `jsonrepair`/`Hjson` deneyip el onarımını son çare yapmak doğru sıralama.

7. **Damıtılmış Şema + Yedek Model (`safe-generator.ts:196-227`):**
   - `failedOutput = failedOutput.slice(0, Math.min(failedOutput.lastIndexOf('"url":'), 8000))` — hatanın kaynağı olan **son `"url":` anahtarından öncesi** ve en fazla 8.000 karakter (`:204`).
   - `createDistilledSchema()` zod açıklamalarını özyinelemeli siler (`:63-96`); AI-SDK `Schema` nesnelerinde `description` alanları derin klon üzerinden silinir (`:101-137`).
   - Yedek çağrı `getModel('fallback')` + damıtılmış şema + "Following the given JSON schema, extract the field from below" (`:211-223`).
   - Değer: "şema çok ayrıntılı → model bozuyor" durumunda ikinci bir şans; ayrıca **kısmi çıktıyı kırpma** tekniği `core/lib/` için doğrudan alınabilir.

8. **Özyinelemeli Yeniden Deneme (`safe-generator.ts:184-193`, `agent.ts:591`):**
   - Ana ajan çağrısı `numRetries: 2` (`agent.ts:591`); başarısızlıkta `numRetries - 1` ile kendini yeniden çağırır (`:186-193`).
   - Docstring'de katman sırası: birincil → elle ayrıştırma → retry → yedek model (`:154-241`).
   - Değer: sınırlı, sayılabilir deneme — sonsuz döngü yok.

9. **Kötü-Deneme Kontenjanı (`agent.ts:687-703`):**
   - Her değerlendirme tipinin `numEvalsRequired` sayacı vardır, başlangıçta `maxBadAttempts` (`agent.ts:537-541`).
   - Başarısız değerlendirmede: `e.numEvalsRequired--` sonra `.filter(e => e.numEvalsRequired > 0)` (`:688-693`).
   - Kontenjan bitince `evaluationMetrics[question].length === 0` → yorum: "failed so many times, give up, route to beast mode"; `isFinal = false` ve `break` (`:699-703`).
   - "strict" tipi yalnız **ilk soru** için ve **bir kez** eklenir (`:540-541`).
   - Değer: "mükemmeliyetçi değerlendirici ajanı sonsuza kadar reddeder" kilitlenmesinin en temiz çözümü; `core/autonomy/gates.js` için birebir.

10. **Tekrardan Çıkış: Hata Analizi Enjeksiyonu (`agent.ts:705-747`):**
    - Kötü cevapta `analyzeSteps(diaryContext)` çağrılır (`:718`) ve `recap/blame/improvement` üçlüsü `allKnowledge`'a `type: 'qa'` olarak eklenir (`:720-742`).
    - `allowAnswer = false` → **sonraki turda cevap eylemi kapalı** (`:744`); `diaryContext = []` ve `step = 0` → günlük sıfırlanır (`:745-746`).
    - Değer: "aynı hatayı tekrar üretme" davranışını sadece uyarıyla değil, **eylem yasağı + bağlam sıfırlama** ile dayatır. `ofis/` için doğrudan.

11. **Araç-Başına Model/Sıcaklık Geçersiz Kılma (`config.ts:83-110`):**
    - `getToolConfig(toolName)`: `toolOverrides.model ?? defaultConfig.model`, `temperature`, `maxTokens` — üçlü nullish birleştirme (`config.ts:98-102`).
    - `ToolName = keyof typeof configJson.models.gemini.tools` — **araç listesi config dosyasından türetilir**, kodda sabit değil (`config.ts:12`).
    - Değer: `ofis/` motor profillerinde "her araç için farklı model" ayarını tek yerden yönetme.

12. **Alt-Problem Ayrıştırma Ölçütleri (`research-planner.ts:25-45`):**
    - Diklik: "iki alt-problem kapsamının >%20'sini paylaşıyorsa yeniden tasarla" (`:32`); "ikame testi": herhangi bir alt-problem çıkarıldığında anlamada **belirgin boşluk** oluşmalı (`:33`).
    - Derinlik: her alt-problem 15–25 saat odaklı araştırma, 4–6 katman sorgu (`:36-43`).
    - Kapsam: birleşim ana konunun **%90+**'ını kapsamalı (`:44`).
    - Değer: `ofis/` iş bölümünde "aynı işi iki ajana verme" ölçütü; sayılar doğrudan kullanılabilir.

## 3. Hasat Kimlikleri
- `R82-001`..`R82-011` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-127` (`budget-loop-with-giveup`)
