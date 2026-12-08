# g08 Grup Özeti — Bench Çekirdeği (R64–R71)

**Kapsam:** 8 depo, 49 hasat, 10 beceri adayı (BA-105..BA-114). Hepsi izinli lisans (MIT / Apache-2.0); kod + desen alınabilir (atıfla). Hiçbir depoda AGPL/GPL/NO_ROOT_LICENSE yok.

## Depo bazlı özet

| R | Depo | Lisans | Hasat | Ana katkı |
|---|---|---:|---:|---|
| R64 | `tau-bench` | MIT | 5 | `pass^k` kombinatoryal tahmin, durum-hash ödülü, LLM kullanıcı simülatörü + `###STOP###` |
| R65 | `inspect_ai` | MIT | 7 | `stderr`/`ci`/`ci_wilson`/bootstrap, `epochs`+reducer, çok eksenli limit ağacı, exp-jitter retry, `fail_on_error` |
| R66 | `terminal-bench` | Apache-2.0 | 6 | Ayrık doğrulayıcı + `artifacts` beyaz listesi, RewardKit `all-pass`, canary GUID, görev bütçeleri |
| R67 | `promptfoo` | MIT | 7 | Ağırlıklı assertion toplama + eşik geçersiz kılma, redteam guardrail semantiği, 0-ağırlık ölçüm, cost/latency/json/regex kapıları |
| R68 | `OSWorld` | Apache-2.0 | 7 | `getter→metric→postconfig` hattı, `and`/`or` kısa devre, `infeasible` sentinel, satır-çapalı metin kapıları, güvenli literal ayrıştırma, adım izi |
| R69 | `multi-swe-bench` | Apache-2.0 | 6 | `run/test/fix` tri-state matrisi, `p2p/f2p/s2p/n2p`, geçerlilik kuralları, log ayrıştırma normalizasyonu |
| R70 | `dspy` | MIT | 6 | `(example, prediction)->float` metrik sözleşmesi, straggler tek yeniden gönderim, hata bütçesiyle iptal, skorlu `Prediction` |
| R71 | `reflexion` | MIT | 5 | İki katmanlı yansıma döngüsü, chat/completion enjeksiyonu, 1.600-token scratchpad budama, JSONL resume |

## Öne çıkan 5 mekanizma (öncelik sırası)

1. **`inspect_ai` istatistik paketi** — bench raporu güven aralığı olmadan yayınlanmamalı; dört metrik bağımlılıksız JS'e taşınabilir.
2. **`multi-swe-bench` tri-state doğrulama** — "yama düzeltti mi?" sorusunu regresyondan ayırır; `ofis/` kendi değişikliklerini bu matrisle ölçebilir.
3. **`terminal-bench` ayrık doğrulayıcı** — ajanın doğrulayıcıyı yamalama yüzeyini kapatır; `all-pass` politikası güvenlik kapıları için şart.
4. **`promptfoo` assertion merdiveni** — tek DSL ile cost/latency/json/regex/llm-rubric; eşik ve 0-ağırlık ölçüm aynı yerde.
5. **`reflexion` 1.600-token budama** — condenser için LLM'siz, deterministik ve test edilebilir desen.

## Notlar / sınırlar

- `terminal-bench` 4.686 dosyanın çoğu görev paketi; koşum motoru (Harbor) depoda değil. Yalnız doğrulayıcı sözleşmesi ve 3 görev örneği okundu.
- `inspect_ai`, `promptfoo`, `multi-swe-bench` dev depolar; `providers/`, `redteam/`, `collect/`, dil adaptörlerinin çoğu okunmadı — notlarda gerekçelendirildi.
- `limit.py`'nin `LimitExceededError` birleştirme fonksiyonları (`_combine_limit_errors`, `first_or_combined_limit`) yalnız `grep` ile görüldü; davranışları **doğrulanamadı**, hasada alınmadı.
- Hiçbir notta kişisel yol/e-posta/anahtar yok; tüm yollar `refs/yenirefs/<depo>/...` görece biçiminde.
