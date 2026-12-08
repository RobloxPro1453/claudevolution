# g05 — İlerleme

| Depo | R | Dosya | Durum | Hasat | Not | Doğrulama |
|---|---|---:|---|---|---|---|
| `claude-code-templates` | R89 | 10.522 | tamamlandı | `R89-001`..`R89-006` (6) | `refs/notlar/claude-code-templates.md` | `bad=0, miss=0` |
| `harbor` | R36 | 3.802 | tamamlandı | `R36-001`..`R36-007` (7) | `refs/notlar/harbor.md` | `bad=0, miss=0` |
| `gastown` | R37 | 1.565 | tamamlandı | `R37-001`..`R37-007` (7) | `refs/notlar/gastown.md` | `bad=0, miss=0` |
| `worktrunk` | R38 | 1.883 | tamamlandı | `R38-001`..`R38-007` (7) | `refs/notlar/worktrunk.md` | `bad=0, miss=0` |
| `ccstatusline` | R48 | 523 | tamamlandı | `R48-001`..`R48-007` (7) | `refs/notlar/ccstatusline.md` | `bad=0, miss=0` |
| `claude-code-router` | R49 | 884 | tamamlandı | `R49-001`..`R49-007` (7) | `refs/notlar/claude-code-router.md` | `bad=0, miss=0` |

**Toplam:** 6 depo, 41 hasat kaydı, 10 beceri adayı (`BA-075`..`BA-084`).

## Kapsam Notları

- `claude-code-templates` dev depo: 10.522 dosyanın tamamı okunmadı. Katalog/kanca düzeni için `cli-tool/src/{catalog-lookup,hook-scanner,templates,index}.js`, `scripts/catalog_api_v1.py` ve bir örnek kanca JSON'u okundu. `dashboard/`, `docs/`, `cloudflare-workers/`, `cli-rust/` bilinçli olarak atlandı (site/backlog katmanı).
- `harbor`: `adapters/` (50+ dizin), `environments/`, `apps/viewer/` tek tek okunmadı; bu tur hata politikası, deadline, sonuç/istatistik ve ajan yetenekleriyle sınırlandı.
- `gastown`: `internal/refinery/engineer.go` (99 KB) ve aktör paketleri okunmadı; batch/score/worktree/checkpoint/quota/hooks çekirdeği incelendi.
- `worktrunk`: `src/git/`, `src/commands/list/`, `src/commands/picker/` kapsam dışı; kanca planı, merge hattı, atomik yazma ve kaynak matrisi incelendi.
- `ccstatusline`: `src/tui/` ve 200+ widget tek tek okunmadı; ortak `utils` mekanizmaları örneklendi.
- `claude-code-router`: `packages/{cli,electron,ui}` atlandı; `packages/core/src` gateway/routing/providers çekirdeği incelendi.

## Not

`YENI_ENVANTER.md`'de `ccstatusline` için yazan `_tag: "cv-managed"` bu depoda doğrulanamadı; gerçek sabit `HOOK_TAG = 'ccstatusline-managed'` (`src/utils/hooks.ts:27`).
