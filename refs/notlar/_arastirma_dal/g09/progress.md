# g09 — İlerleme

Başlangıç: 2026-12-08 · Dal: `evrim/arastirma` · Kapsam: R72–R79 (8 depo)

| R | Depo | Lisans | Not dosyası | Hasat | Durum |
|---|---|---|---|---|---|
| R72 | `self-refine` | Apache-2.0 | `refs/notlar/self-refine.md` | `R72-001`..`R72-005` (5) | **bitti** |
| R73 | `textgrad` | MIT | `refs/notlar/textgrad.md` | `R73-001`..`R73-005` (5) | **bitti** |
| R74 | `PromptWizard` | MIT | `refs/notlar/PromptWizard.md` | `R74-001`..`R74-005` (5) | **bitti** |
| R75 | `ReWOO` | MIT | `refs/notlar/ReWOO.md` | `R75-001`..`R75-005` (5) | **bitti** |
| R76 | `OpenManus` | MIT | `refs/notlar/OpenManus.md` | `R76-001`..`R76-006` (6) | **bitti** |
| R77 | `smolagents` | Apache-2.0 | `refs/notlar/smolagents.md` | `R77-001`..`R77-006` (6) | **bitti** |
| R78 | `langgraph` | MIT | `refs/notlar/langgraph.md` | `R78-001`..`R78-005` (5) | **bitti** |
| R79 | `crewAI` | MIT | `refs/notlar/crewAI.md` | `R79-001`..`R79-008` (8) | **bitti** |

## Doğrulama

Her depo için `OKUBENI.md` §6 Node komutu ayrı ayrı çalıştırıldı: **8/8 dosyada `bad=0, miss=0`**.
Toplam hasat: **45** kayıt. Beceri adayı: **8** (`BA-115`..`BA-122`).

## Notlar / Sorunlar

- `crewAI` (3.236 dosya) ve `langgraph` (706 dosya) dev depo: yalnız çekirdek orkestrasyon/zaman aşımı/planlama/checkpoint alanları örneklendi; okunmayan alanlar not dosyalarının başındaki "Kapsam notu" ve tabloda gerekçesiyle listelendi.
- `crewAI/LICENSE` SPDX başlığı içermiyor; gövde metni MIT olduğu için `MIT` kaydedildi (`LICENSE:1-19`).
- `self-refine` Apache-2.0 metninde doldurulmuş telif satırı yok; notta açıkça belirtildi.
- `ReWOO/LICENSE` telif sahibi adı boş (`Copyright (c) 2023`); notta belirtildi.
- Depo içinde kod çalıştırılmadı, kurulum/ağ isteği yapılmadı; git komutu kullanılmadı.
