# g06 Grup Özeti

**Tarih:** 2026-12-09 · **Dal:** `evrim/arastirma`

## Sonuç

| Ölçüt | Değer |
|---|---:|
| İncelenen depo | 6 |
| Hasat satırı | 48 |
| Beceri adayı | 10 (BA-085..BA-094) |
| Doğrulama | 6/6 dosyada `bad=0, miss=0` |

## Depolar

| R | Depo | Lisans | Hasat | Ana katkı |
|---|---|---|---|---|
| R50 | `node-rate-limiter-flexible` | ISC | 10 | Sınırlı FIFO kuyruk, eşit aralıklı tüketim, depo/sigorta/zaman aşımı sarmalayıcıları, atomik Redis Lua, dump/restore |
| R51 | `goose` | Apache-2.0 | 8 | `RetryConfig` + başarı kontrolleri, kickoff sayaçlı konuşma sıfırlama, `/goal`–`/grind` nudge, 225k sıkıştırma eşiği, 429/529 bütçesi, kanca `on_failure: block` |
| R52 | `SWE-agent` | MIT | 8 | Son N gözlem + polling/etiket, kapalı pencere tekilleştirme, Anthropic cache-control, 3 katmanlı maliyet/süre tavanı, çıkış taksonomisi, 3 requery |
| R53 | `repomix` | MIT | 6 | Tembel token encoding, 100k atomik disk önbelleği, dizin-farkındalıklı bayt bölme, secretlint işçi havuzu, token bütçesi kapısı, 50 MB/NULL okuma koruması |
| R54 | `gpt-tokenizer` | MIT | 7 | Erken çıkışlı token limiti, ChatML çerçeveleme, sohbet ek payı sabitleri, artımlı sayaç, model→encoding eşlemesi, maliyet tahmini, BPE bellek sınırları |
| R90 | `opik` | Apache-2.0 | 9 | Güvenli örnekleme + karar metrikleri, yumuşak USD bütçesi, 10 tur/150k karakter araç döngüsü, 8k/50k kademeli iz sıkıştırma, 10 MB okuma önbelleği, yes/no karar puanlayıcı |

## Doğrulama

Her depo kendi `hasat/R<NN>.jsonl` dosyasıyla `OKUBENI.md §6` komutundan geçirildi:

| Dosya | Toplam | bad | miss |
|---|---:|---:|---:|
| `hasat/R50.jsonl` | 10 | 0 | 0 |
| `hasat/R51.jsonl` | 8 | 0 | 0 |
| `hasat/R52.jsonl` | 8 | 0 | 0 |
| `hasat/R53.jsonl` | 6 | 0 | 0 |
| `hasat/R54.jsonl` | 7 | 0 | 0 |
| `hasat/R90.jsonl` | 9 | 0 | 0 |

## Sorunlar / Notlar

- `opik` dev depo olduğu için 14.199 dosyanın tamamı okunmadı; kapsam `apps/opik-backend` izleme/değerlendirme çekirdeğiyle sınırlandı ve notta gerekçelendi.
- `SWE-agent` `models.py:380`'de `total_cost_limit` kontrolü `instance_cost` ile karşılaştırılıyor; uyarlamada iki ayrı sayaç kullanılması hasat kaydında risk notu olarak belirtildi.
- `goose` ve `opik` Apache-2.0 olduğu için kod uyarlamasında `NOTICE` korunmalı.
- Paylaşılan dosyalara (`HASAT.jsonl`, `BECERI_ADAYLARI.md`, `PROGRESS.md`, `YENI_ENVANTER.md`) yazılmadı; birleştirme ana ajanda.
