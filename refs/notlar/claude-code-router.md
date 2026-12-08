# R49 İnceleme Notu: `claude-code-router`

- **Kaynak:** `refs/yenirefs/claude-code-router` (884 dosya; asıl kod `packages/core/src`)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2025 musistudio) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/fleet/gateway.js` için 429/5xx sınıflandırma, `retry-after` + üstel geri çekilme, çok pencereli API anahtarı limitleri ve kimlik havuzu cooldown/spillover politikası.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `packages/core/src/routing/failure-classifier.ts` | 31 | HTTP durumunu `client/rate-limit/retryable/server` sınıfına ayırır | **kullan (MIT)** |
| `packages/core/src/gateway/upstream/retry-policy.ts` | 53 | `retry-after` öncelikli, üstel geri çekilme | **kullan (MIT)** |
| `packages/core/src/gateway/limits/window-limiter.ts` | 129 | rpm/rph/rpd, tpm/tph/tpd, görsel ve kota kuralları; token tahmini | **kullan (MIT)** |
| `packages/core/src/providers/credential-pool.ts` | 112 | Kimlik başına limit durumu, 60 sn cooldown, kullanım sayacı | **kullan (MIT)** |
| `packages/core/src/gateway/upstream/executor.ts` | 1.289 | Deneme döngüsü, kimlik seçimi/spillover, yanıt iptali, iz başlıkları | **kullan (MIT, seçmeli)** |
| `packages/core/src/routing/route-script-runtime.ts` | 14 KB | Kullanıcı betiğiyle dinamik yönlendirme | **desen (okunmadı)** |
| `packages/{cli,electron,ui}/` | — | İstemci/arayüz | **atla (kapsam dışı)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Arıza sınıfı + fallback modu (`routing/failure-classifier.ts:10-31`):**
   - `RouteFailureClass = "client" | "rate-limit" | "retryable" | "server"`.
   - `429 → rate-limit`; `408|409 → retryable`; `>=500 → server`; diğerleri `client`.
   - `mode === "model-chain"` ise `>=400` olan her yanıt fallback tetikler; diğer modda yalnız `retryable|rate-limit|server`.
   - `shouldFallbackAfterStatus(status, mode)` doğrudan bu tabloyu kullanır; yürütücü kendi liste tutmaz.

2. **`retry-after` + üstel geri çekilme (`gateway/upstream/retry-policy.ts:5-53`):**
   - Sabitler: `upstreamRetryBackoffBaseMs = 1_000`, `upstreamRetryBackoffMaxMs = 30_000`, `upstreamRetryAfterMaxMs = 60_000`.
   - `parseRetryAfterHeaderMs()` önce saniye sayısı, değilse HTTP tarihi; `Math.max(0, retryAt - Date.now())`.
   - `retryDelayAfterStatus()`: geçerli `retry-after` varsa `[1, 60_000]` aralığına kırp; yoksa `min(30_000, 1000 * 2^min(10, attemptIndex))`.
   - Ağ hatasında aynı üstel fonksiyon; `attemptIndex` 10'da üs kapaklanır (1s→~17dk değil, en fazla 30 sn).

3. **Çok pencereli API anahtarı limiter'ı (`gateway/limits/window-limiter.ts:10-96`):**
   - `apiKeyLimitCounterRetentionWindows = 2`; sayaçlar `Map`'te, `expiresAt = windowStart + windowMs*2` sonrası temizlenir.
   - Kurallar: `requests` (varsayılan 60_000 ms), `rpm` 60s, `rph` 3.6M, `rpd` 86.4M; `tpm/tph/tpd` aynı pencerelerde token; `ipm/iph/ipd` görsel; `quota` `quotaWindowMs ?? 86_400_000`.
   - `addLimitRule()` yalnız `limit > 0` ve `windowMs > 0` ise kural ekler; `requested` miktarı tahminen eklenir.
   - `readWindowCounter()` aynı `windowStart` için aynı sayacı döndürür; kilit yok, tek süreç varsayımı.

4. **Token tahmini (`window-limiter.ts:52-82`):**
   - POST + boş olmayan gövde değilse `{imageCount:0,totalTokens:0}`.
   - Girdi metni `messages`, `system`, `tools`, `input`, `instructions`, `contents`, `systemInstruction` alanlarından toplanır; `totalTokens = ceil(inputCharacters / 4) + outputTokens`.
   - Çıktı tahmini sırayla `max_completion_tokens`, `max_tokens`, `max_output_tokens`, `generationConfig.maxOutputTokens`, `generationConfig.max_output_tokens`, yoksa **1024**.
   - Görsel sayımı özyinelemeli; `type` `image|image_url|input_image` veya `image_url`/`input_image` alanı varsa 1.
   - Ofis için LLM çağırmadan istek maliyetini kaba ama deterministik tahmin.

5. **Kimlik havuzu cooldown + %80 spillover (`providers/credential-pool.ts:16-111`, `executor.ts:28,1075-1101`):**
   - `providerCredentialCooldownMs = 60_000`; `401|403|429|>=500` → 60 sn cooldown, `2xx/4xx` (401/403/429 hariç) → sayaç artır + cooldown temizle.
   - `providerCredentialLimitState()` her kural için `(counter.value + requested) / limit`; herhangi biri aşıyorsa `blocked`, utilization = en yüksek oran.
   - Seçim sırası: **priority → utilization → weight (yüksek) → index**.
   - `providerCredentialSpilloverThreshold = 0.8`: birincil öncelikteki **tüm** adaylar ≥%80 ise sıralama utilization'a göre yeniden yapılır (öncelik ikinci plana düşer).
   - Müsait aday yoksa `saturated: true` ve cooldown'lu/tükenmiş adaylar yine de sıralanır (tamamen boş kalmak yerine denenir).

6. **Failover deneme döngüsü (`gateway/upstream/executor.ts:357-599`, iz başlıkları `1254-1260`):**
   - `for index < attempts.length`: her turda `AbortSignal` kontrolü, gövde/başlık yeniden yazımı, `prepareUpstreamCredentialAttempt()`.
   - `hasNextAttempt && shouldFallbackAfterStatus(response.status, mode)` ise: gecikme hesapla, `failedAttempts.push`, `recordProviderCredentialOutcome()` çağır, **yanıt gövdesini beklemeden** `cancelResponseBody()` ile iptal et, `delay(delayMs, signal)` sonra `continue`.
   - Ağ hatasında aynı akış; sinyal iptal edilmişse `UpstreamRequestError` fırlatır.
   - Sonuç başlıkları: `x-ccr-fallback-attempts`, `x-ccr-fallback-failures`, `x-ccr-fallback-delays-ms`, `x-ccr-fallback-model`; her denemede `x-ccr-route-attempt` ve isteğe bağlı `x-ccr-routed-model`.
   - Ofis için: takılan upstream gövdesini beklemek yerine iptal edip sonraki sağlayıcıya geçmek.

7. **Sağlayıcı yeteneğine göre protokol yönlendirme (`executor.ts:33-65,121-165`):**
   - `applyProviderCapabilityRouting()` istek yolundan protokolü (`requestProtocolForPath`) çözer; `x-target-provider`, `x-target-providers`, `x-gateway-target-provider` başlıklarını iç adlara çevirir.
   - Model seçicisi ve gövde `model` alanı protokole göre yeniden yazılır; fallback listesi de aynı eşlemeyle çevrilir.
   - Eşleme bulunamazsa değer olduğu gibi kalır (fail-open değil, "dokunma").
   - Ofis çok-platform adaptöründe `provider/model` seçicisini istemci protokolüne göre yeniden yazmak için desen.

## 3. Hasat Kimlikleri
- `R49-001`..`R49-007` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-084` (`saglayici-fallback-politikasi`)
