# R31 İnceleme Notu: `opencode`

- **Kaynak:** `refs/yenirefs/opencode` (16.006 dosya — dev depo, çekirdek alanlardan örnekleme)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2025 opencode) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** 4 motorun ortak oturum çekirdeği için bağlam sıkıştırma bütçesi (`compaction.ts`), sağlayıcı yeniden-deneme politikası (`model-retry.ts`), katmanlı izin politikası (`permission/policy.ts`) ve oturum başına serileştirilmiş çalıştırma koordinatörü (`run-coordinator.ts`) referansı.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır / Sayı | İşlev | Durum |
|---|---:|---|---|
| `packages/core/src/session/compaction.ts` | 1.338 | Pencere rezervi, taşma sonrası küçültme adımları, arka plan özet ön-hesabı, transkript kademeli kısaltma | **kullan (MIT)** |
| `packages/core/src/session/compaction-background.ts` + `compaction-subagents.ts` | 2.479 + 4.815 bayt | Arka plan/alt-ajan sıkıştırma yardımcıları (yalnız dosya boyutu görüldü, içerik okunmadı) | **okunmadı — dev depo örneklemesi** |
| `packages/core/src/model-retry.ts` | 132 | Üstel geri çekilme, 15 dk `retry-after` tavanı, ağ-yok penceresi, tek-atım koruması | **kullan (MIT)** |
| `packages/core/src/session/runner/retry.ts` | 76 | Kanca ile gecikme/karar geçersiz kılma, `RetryScheduled` olayı | **kullan (MIT)** |
| `packages/core/src/permission/policy.ts` | 250 | `override`/`fallback` katmanları, son-eşleşme kazanır, `deny > ask > allow` örgüsü, Windows yol büyük/küçük harf kuralı | **kullan (MIT)** |
| `packages/core/src/agent.ts` | 115 | Ajan kaydı, varsayılan `build`, gizli/alt-ajan dışlama, seçili ajanı başa alma | **kullan (MIT)** |
| `packages/core/src/session/run-coordinator.ts` | 209 | Anahtar başına tek yürütme, kapı zili (`pendingWake`), birleşen çağrılara çıkış dağıtımı | **kullan (MIT)** |
| `packages/core/src/session/inbox.ts` | 661 | Kalıcı gelen kutusu, `steer`/`input` terfi kuralları, yeniden başlatma uyanışı emekliliği | **kullan (MIT)** |
| `packages/core/src/session/runner/max-steps.ts` | 16 | Adım tavanında araçları kapatan metin-only kapanış istemi | **kullan (MIT)** |
| `packages/core/src/database/`, `packages/core/src/session/search*` | — | SQLite şeması ve arama indeksi | **okunmadı — dev depo örneklemesi** |
| `packages/tui/`, `packages/app/`, `packages/desktop/`, `packages/server/`, `packages/protocol/`, `packages/sdk/` | — | TUI, masaüstü, sunucu, protokol ve SDK katmanları | **okunmadı — dev depo örneklemesi** |

*(Bu bir dev depodur: 16.006 dosyanın tamamı okunmadı; örnekleme `compaction`, `permission`, `agent`, `session` çekirdek alanlarından yapıldı.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Bağlam penceresi rezervi ve otomatik sıkıştırma eşiği (`packages/core/src/session/compaction.ts:126-176,302-307,471-479,1186-1230`):**
   - Sabitler: `SHRINK_STEPS = [0.85, 0.7, 0.5, 0.35]`, `RESERVE_MIN = 16_000`, `RESERVE_SHARE = 0.15`, `UNKNOWN_WINDOW = 200_000`, `SUMMARY_OUTPUT_FLOOR = 32_000`, `PRECOMPUTE_LEAD = 60_000`, `CACHE_LIFETIME = 5 * 60_000`, `CACHE_MARGIN = 30_000`, `PRECOMPUTED_TAIL_SHARE = 0.4`, `PRECOMPUTE_MAX_FAILURES = 2`.
   - `calculateCeiling()` (`:1222-1230`) pencereden `max(floor(window*0.15), 16000)` düşer; `due()` (`:471-479`) ölçülen+ tahmini token toplamını tavanla karşılaştırır. Model penceresi bilinmiyorsa otomatik sıkıştırma tetiklenmez (`:303-307`).
   - Neden değerli: Ofis'in uzun oturumlarında "ne zaman sıkıştır?" kararını sabit yüzde yerine pencereye duyarlı rezervle verir; `SHRINK_STEPS` taşma sonrası yeniden deneme için hazır bir küçültme merdivenidir.

2. **Taşma/`payload-too-large` ayrımı ve kademeli transkript kısaltma (`compaction.ts:640-755`):**
   - `deliver()` döngüsü: `payload-too-large` ise medyayı atıp metne geçer (`:711-716`); `context-overflow` ise `rejected * SHRINK_STEPS[rejections]` hedefiyle yeniden dener, adım bitince `compaction.failed` döner (`:718-728`).
   - `TRANSCRIPT_LEVELS = [0, OUTPUTS_CLIPPED, OUTPUTS_REMOVED, USER_ONLY, OMITTED]`, `TRANSCRIPT_CLIP = 2_000`; kısaltma en eski takastan başlar, en yeni takas asla atılmaz (`:744-755`).
   - Neden değerli: 429/kota hatası ile "bağlam çok uzun" hatasını aynı sepete koymamak, Ofis'in motor-üstü hata sınıflandırmasına doğrudan örnektir.

3. **Arka plan özet ön-hesabı (prompt önbelleğini koruma) (`compaction.ts:352-431`):**
   - Özet, tavanın `PRECOMPUTE_LEAD` (60k) altına inince **arka planda** yazılır; önbellek ömrü `CACHE_LIFETIME - CACHE_MARGIN` içindeyse başlar (`:404-405`); hazır özet "tutulur, hemen uygulanmaz", böylece önek önbelleği her adımda yeniden yazılmaz (`:352-360`).
   - Neden değerli: Ofis'in "bağlam şişirmeyen, önbellek dostu" sıkıştırma hedefi için doğrudan desen; maliyeti düşürür.

4. **Sağlayıcı yeniden-deneme bütçesi (`model-retry.ts:11-36,43-65,106-118`; `session/runner/retry.ts:30-53`):**
   - Genel plan: 2 sn'den üstel, boşluk başına 10 sn tavan, `recurs(10)`, jitter; toplam ~84 sn (`:22-36`). `retry-after` en fazla 15 dakikaya kırpılır (`RETRY_AFTER_MAX`).
   - Ağ-yok kodları `ENOTFOUND/EAI_AGAIN/ENETUNREACH/EHOSTUNREACH/ENETDOWN` ayrı bütçe kullanır: 2 sn üstel, 30 sn boşluk tavanı, 1 saat pencere (`UNREACHABLE_WINDOW`).
   - `MAX_TIMEOUT_RETRIES = 3`; zaman aşımı zaten dakikalar yediği için genel bütçeyi tüketmez. Tek-atım (`retryOneShot`) yalnız sağlayıcının çalıştırmadığı hatalarda `ONE_SHOT_RETRIES = 3`.
   - `session/runner/retry.ts` kararı bir plugin kancasına geçirir; kanca gecikmeyi sonlu ve ≥0 yaparsa normalize edilir (`:47-51`).
   - Neden değerli: 429/5xx/ağ-yok/zaman aşımı ayrımı Ofis'in `core/fleet` kota motoruna birebir uyarlanabilir; "sonsuz ret" riskini sayısal tavanlarla kapatır.

5. **Katmanlı izin politikası ve sesli aşırı-yaklaşım (`permission/policy.ts:9-67,69-148,168-201`):**
   - `pathActions = ["external_directory","read","edit"]`; Windows/macOS yol eşleşmesi büyük/küçük harf duyarsız, POSIX workspace sandbox'ı duyarlı (`:19-43`).
   - `Policy = rules | override | fallback`: `override` son-eşleşme-kazanır katmanı (varsayılan → ajan → oturum), `fallback` yalnız `ask` sonucunu çözer, `deny`/`allow`'u ezmez (`:69-131`).
   - `evaluateAll()` kaynakları `deny > ask > allow` örgüsüyle birleştirir (`:137-148`). `reachableEffects()` / `isActionDenied()` her kaynak için geçerli sonuç kümesinin güvenli üst-kümesini hesaplar; böylece "bu eylem tamamen yasak mı?" sorusu yanlış negatif vermeden cevaplanır (`:168-201`).
   - Neden değerli: Ofis'in 4 motor + worktree + MCP araçları için "kim, hangi kaynağa, hangi katmanda" sorusuna test edilebilir, saf fonksiyonlu bir politika çekirdeği verir.

6. **Oturum başına serileştirme + kapı zili (`session/run-coordinator.ts:35-62,77-93,124-140,130-140`):**
   - `Execution.pendingWake` "kapı zili": yürütme sürerken gelen iş zili çalar, drenaj döngüsü bitmek yerine tekrar döner (`:77-93`); trambolin `Effect.yieldNow` ile yığın büyümesini engeller.
   - `settle()` döngü bittikten sonra zil hâlâ çalıyorsa yeni bir yürütme başlatır; bekleyenler `Deferred` ile aynı çıkışı alır (`:124-128`). Farklı anahtarlar eşzamanlı çalışır (`:7-8`).
   - Neden değerli: Ofis'in paralel ajanlarında aynı oturuma iki yazıcı girmesini engelleyen, kilit değil "sıraya alma + birleştirme" deseni.

7. **Adım tavanında sert kapanış (`session/runner/max-steps.ts:1-16`):**
   - `MAX_STEPS_PROMPT` araçları yasaklar, yalnız metin özeti ister ve "bu kısıt tüm diğer istemleri geçersiz kılar" der.
   - Neden değerli: Erken çıkış engeli / takılma tespiti için modelin kendisine verilen son ve kesin talimat; Ofis'in sert bütçe katmanına eklenebilir.

8. **Kalıcı gelen kutusu ve terfi kuralları (`session/inbox.ts:35-47,66-78`):**
   - `retireWakes()` `wake_on_restart` bayrağını `false` yapar; yeniden başlatmada eski uyanışların oturumu tekrar çalıştırmasını engeller (`:35-47`).
   - `Promotable = "input" | "steer"`, `Reach = Promotable | "control"`: adım sınırında yalnız `steer`, boşta bir kuyruk girdisi de terfi eder (`:66-78`).
   - Neden değerli: "Kullanıcı çalışırken yazdı" ile "yeni iş" ayrımı; Ofis'in oturum kuyruğu için doğrudan sözleşme.

**Doğrulanamayan iddia:** `YENI_ENVANTER.md`'deki "ACP/SQLite (`v2.4.5`)" ifadesi bu turda doğrulanamadı; `packages/protocol`/`packages/server`/`database` okunmadı, `package.json` sürümü kontrol edilmedi. → `doğrulanamadı`.

## 3. Hasat Kimlikleri
- `R31-001`..`R31-007` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-045` (`baglam-butcesi-ve-tasirma-kucultme`), `BA-046` (`yeniden-deneme-politikasi`), `BA-047` (`izin-politikasi-katmanlari`)
