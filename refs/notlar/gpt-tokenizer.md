# R54 İnceleme Notu: `gpt-tokenizer`

- **Kaynak:** `refs/yenirefs/gpt-tokenizer` (521 dosya, TypeScript; ESM + CommonJS)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2023-2024 Bazyli Brzoska) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** LLM çağırmadan yerel token sayımı: `isWithinTokenLimit()` erken çıkışı, ChatML/Harmony çerçeveleme payları, `encodeChat` çıktı tokenları, artımlı sayaç ve model→encoding eşlemesi; `core/tokens/` çekirdeği.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/GptEncoding.ts` | 845 | `encode/decode`, `encodeChatGenerator`, `encodeChat`, `isWithinTokenLimit`, `countTokens`, `estimateCost`, artımlı sayaç | **kullan (MIT)** |
| `src/functionCalling.ts` | 327 | Chat mesajı/istek/araç tanımı çerçeveleme sabitleri, `countMessageTokens`, `computeChatCompletionTokenCount` | **kullan (MIT)** |
| `src/mapping.ts` | 61 | `DEFAULT_ENCODING = o200k_base`, model→encoding haritası, GPT-3.5 vs GPT-4 ayırıcı parametreleri | **kullan (MIT)** |
| `src/modelParams.ts` | 67 | Encoding adı → parametre fabrikası (`R50KBase`, `Cl100KBase`, `O200KBase`, `O200KHarmony`, …) | **kullan (MIT)** |
| `src/IncrementalTokenCounter.ts` | 163 | Metin düzenlemelerinde önek/sonek yeniden kullanımı, `applyEdit/append/update`, aralık doğrulaması | **kullan (MIT)** |
| `src/BytePairEncodingCore.ts` | 1.000 | BPE çekirdeği; `MAX_BATCHED_SPLIT_LENGTH = 1_048_576`, varsayılan `mergeCacheSize = 100000` | **kullan (MIT)** |
| `src/encoding/` (7 encoding girişi) | — | Encoding tanımları ve model listeleri | **atla** (bu turda açılmadı; `mapping.ts` üzerinden adları görüldü) |
| `src/codegen/`, `src/scraper/`, `src/__fixtures__/` | — | Üretim betikleri ve test verileri | **atla** (ürün kodu değil) |
| `benchmark/`, `docs/`, `demo/`, `harmony/`, `data/` | — | Kıyaslama, doküman, demo, Harmony örnekleri, BPE verisi | **atla** (bu turda çekirdek API'ye odaklanıldı) |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **`isWithinTokenLimit()` erken çıkış (`GptEncoding.ts:516-544`):**
   - Girdi `string` ise `encodeGenerator`, sohbet ise `encodeChatGeneratorForInternalUse` kullanılır.
   - Jetonlar parça parça sayılır; `count > tokenLimit` olur olmaz `false` döner; aşılmazsa toplam sayı döner.
   - Tüm metni encode edip sonra uzunluk kontrol etmekten daha ucuz; ofis "bu bağlam pencereye sığar mı?" kapısında doğrudan.

2. **ChatML çerçeveleme (`GptEncoding.ts:431-496`, `mapping.ts:37-61`):**
   - Her mesaj: `[ImStart]` + encode(name) + (roleSeparator) + encode(content) + `[ImEnd]` + messageSeparator.
   - Sohbet sonunda `assistantPrime` (varsayılan `"assistant"`) ile `[ImStart]` + prime + roleSeparator eklenir ("every reply is primed with <|start|>assistant<|message|>").
   - GPT-3.5: `messageSeparator = '\n'`, `roleSeparator = '\n'`; GPT-4+: `messageSeparator = ''`, `roleSeparator = ImSep`.
   - `harmony` formatörü ayrı yoldan (`encodeHarmonyChatGenerator`) yürür.
   - Ofis'in `encodeChat` ile istem çerçeveleme payını gerçekçi hesaplaması için.

3. **Sohbet tamamlama ek payları (`functionCalling.ts:106-154,285-327`):**
   - Sabitler: `MESSAGE_TOKEN_OVERHEAD = 3`, `MESSAGE_NAME_TOKEN_OVERHEAD = 1`, `FUNCTION_ROLE_TOKEN_DISCOUNT = 2`, `FUNCTION_CALL_METADATA_TOKEN_OVERHEAD = 3`, `FUNCTION_DEFINITION_TOKEN_OVERHEAD = 9`, `COMPLETION_REQUEST_TOKEN_OVERHEAD = 3`, `FUNCTION_CALL_NAME_TOKEN_OVERHEAD = 4`, `FUNCTION_CALL_NONE_TOKEN_OVERHEAD = 1`, `SYSTEM_FUNCTION_TOKEN_DEDUCTION = 4`.
   - `countMessageTokens()` rol + içerik + isim + function_call adı/argümanları + 3; `function` rolünde 2 düşer.
   - `computeChatCompletionTokenCount()` her mesajı sayar, istek başına +3, araç tanımları varsa +9 ve sistem mesajı varsa -4; `function_call` adı varsa ad + 4, `none` ise +1.
   - `padSystemMessage()`: araç tanımı varsa ve sistem mesajı satır sonuyla bitmiyorsa `\n` eklenir (OpenAI davranışı).
   - Ofis'in "araç tanımları da token yer" düzeltmesi; yoksa bütçe sürekli aşılır.

4. **Artımlı token sayacı (`IncrementalTokenCounter.ts:1-163`):**
   - `update(text)`: ortak önek ve sonek taranır, yalnız değişen aralık `applyEdit()`'e verilir.
   - `applyEdit(start, deleteCount, text)`: negatif/sınır dışı aralıkta `RangeError`; başarısız düzenleme metni ve sayacı değiştirmez.
   - Yeniden tarama `restartMargin` ve `canRestart` sınırına kadar geri gider; özel token düzenleme sınırını aşmasın diye.
   - Sonek `copyWithin` ile yerinde taşınır; çok büyük değişikliklerde argüman limiti sorunu yaşanmaz.
   - Ofis'in canlı yayın (streaming) tamponunda her parça geldiğinde tüm metni yeniden saymaması için.

5. **Model→encoding eşlemesi ve varsayılan (`mapping.ts:13-35`, `modelParams.ts:39-67`):**
   - `DEFAULT_ENCODING = o200k_base`; listede olmayan model için bu varsayılan kullanılır.
   - `modelToEncodingMap`, `encodingsMap` üzerinden model adlarını encoding adlarına düzler.
   - `getEncodingParams()` encoding adını küçük harfe çevirip fabrikaya yönlendirir; bilinmeyen adda `Unknown encoding name` hatası.
   - Ofis'in sağlayıcıdan gelen model adını (ör. `gpt-5.4`, `o3`) doğru encoding'e bağlaması için.

6. **Maliyet tahmini (`GptEncoding.ts:781-841`):**
   - `estimateCost(tokenCount, modelSpec)`: fiyatlar milyon token başına; `millionTokens = tokenCount / 1_000_000`.
   - `main` ve `batch` katmanlarında `input`, `output`, `cached_input`, `cached_output` ayrı ayrı çarpılır.
   - `price_data` yoksa `No cost information available for model` hatası.
   - Ofis'in "çağrı öncesi maliyet tahmini" ve `bench/` maliyet raporlaması için.

7. **BPE bellek sınırları (`BytePairEncodingCore.ts:22-36,350-386`):**
   - `mergeCacheSize` varsayılanı `100000` (sınırlı FIFO birleşim önbelleği).
   - `MAX_BATCHED_SPLIT_LENGTH = 1_048_576`; bu uzunluğu aşan metin parçası toplu `match()` yerine `encodeNativeGenerator()` ile akıtılır.
   - Ofis'te çok büyük dosya/bağlam sayımında bellek sıçramasını önler.

## 3. Hasat Kimlikleri
- `R54-001`..`R54-007` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-091` (`erken-token-limiti` ← `src/GptEncoding.ts:516-544`)
