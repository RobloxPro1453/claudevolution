# g03 Grup Özeti

**Kapsam:** 6 depo (`R21`, `R22`, `R26`, `R27`, `R28`, `R29`), 4.906 + 2.323 + 4.356 + 1.950 + 2.447 + 299 dosya. Hepsi açık lisanslı; kopyalanabilir.

## Sonuç

- **6/6 depo tamamlandı**; her biri için `refs/notlar/<depo>.md` yazıldı.
- **27 hasat** (`R21-001..007`, `R22-001..003`, `R26-001..004`, `R27-001..004`, `R28-001..004`, `R29-001..005`), depo başına ayrı JSONL.
- **9 beceri adayı** (`BA-055..BA-063`), g03 bloğu içinde (`BA-064` kullanılmadı).
- Her depoda en az **3 gerçek kaynak dosya** `dosya:satır` kanıtıyla okundu.
- Kendi kendini doğrulama: tüm dosyalarda **bad=0, miss=0**; ek olarak effort/risk/adapt enum kontrolü 0 hata.

## Lisanslar

| Depo | SPDX | Not |
|---|---|---|
| `deer-flow` | MIT | Bytedance + DeerFlow Authors |
| `software-agent-sdk` | MIT | OpenHands contributors |
| `claude-mem` | Apache-2.0 | NOTICE: Alex Newman |
| `backsight` | MIT | Benjamin Barrois |
| `letta-code` | Apache-2.0 | **Marka varlıkları (Letta adı/logo) lisans dışı** |
| `okf-agent-memory` | MIT | sknr + OKF katkıcıları |

## En değerli çekirdek mekanizmalar

1. **deer-flow:** hash tekrar dedektörü (warn 3 / hard 5), todo erken-çıkış kapısı (max 2 hatırlatıcı), alt-ajan concurrent/total tavanı (3 / 6), token bütçesi (`run_id` kapsamlı), turn→recursion-limit çevirimi, sağlayıcı güvenlik-sonlandırma dedektörleri, FIFO alt-ajan kapasitesi.
2. **software-agent-sdk:** 5 kalıplı `StuckDetector` (eşik 4/3/3/6, pencere 20) + tek seferlik nudge, SOFT/HARD rolling condenser + pipeline erken çıkış, tenacity retry + timeout bütçesi + kota hariç tutma.
3. **claude-mem:** 10.000 karakter `ContextBudget` (ölçerek sığdır + ikili arama), düzgünleştirilmiş IDF, IDF-ağırlıklı kosinüs, nadir-token vetosu (cosine 0.80, veto df 10).
4. **backsight:** 90g/365g yarı-ömürlü `exp2` bozunma, sınırlı Bayesian boost, günlük→ledger yeniden-üretim + bozuk şema fail-closed, confident-miss (rank≤2, 30dk/2sa/62g).
5. **letta-code:** ağaç kısıtları (derinlik 2 / dosya 20K / çekirdek 64K, glob override, ratchet), frontmatter `read_only` koruması, staged-index pre-commit doğrulayıcı, onarım marker'ı (PID canlılık + `gave_up`).
6. **okf-agent-memory:** zaman-duyarlı trust tier, sahte insan-doğrulama + write-protection, `stale_after` göreli süre çözümü, git-yerel toplu `git log` + `code_refs` kayma tespiti, `superseded_by`.

## Sorunlar / notlar

- `deer-flow` dev depo: 4.906 dosyanın tamamı okunmadı; yalnız middleware/subagent çekirdeği örneklendi, okunmayan alanlar (frontend, gateway, channels, scheduler, persistence, docker, docs) notta gerekçelendi.
- `software-agent-sdk`: `StuckDetector` 5. kalıbı (`_is_stuck_context_window_error`) bu sürümde TODO/`return False`; notta `doğrulanamadı`.
- `okf-agent-memory`: `review_after` alanı bu sürümde bulunamadı → `doğrulanamadı`. Yalnız `stale_after` var.
- `letta-code` lisansı Apache-2.0 olsa da marka varlıkları (ad/logo/wordmark/ASCII art) lisans dışı; kod+desen alınabilir, marka kullanılmaz.
