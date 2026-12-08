# g10 — İlerleme

**Ajan:** g10 (paralel araştırma)
**Dal:** `evrim/arastirma`
**Aralık:** R80–R87 (8 depo)
**Durum:** ✅ TAMAMLANDI

## Depo Durumu

| R ID | Depo | Lisans | İzin | Dosya | Açılan kaynak dosya | Hasat | Not dosyası | JSONL doğrulama |
|---|---|---|---|---:|---|---|---|---|
| R80 | `MetaGPT` | MIT | Kod+Desen | 1.245 | `schema.py`, `strategy/planner.py`, `actions/di/write_plan.py`, `roles/role.py`, `team.py`, `utils/cost_manager.py`, `utils/repair_llm_raw_output.py`, `utils/common.py`, `strategy/tot.py`, `strategy/tot_schema.py` | 12 (`R80-001..012`) | `refs/notlar/MetaGPT.md` | ✅ bad=0 miss=0 |
| R81 | `claude-context` | MIT | Kod+Desen | 177 | `core/src/context.ts`, `core/src/sync/merkle.ts`, `core/src/sync/synchronizer.ts`, `core/src/splitter/ast-splitter.ts`, `core/src/utils/ignore-matcher.ts`, `mcp/src/handlers.ts` | 12 (`R81-001..012`) | `refs/notlar/claude-context.md` | ✅ bad=0 miss=0 |
| R82 | `node-DeepResearch` | Apache-2.0 | Kod+Desen | 82 | `src/agent.ts`, `src/utils/token-tracker.ts`, `src/utils/action-tracker.ts`, `src/utils/safe-generator.ts`, `src/utils/schemas.ts`, `src/tools/research-planner.ts`, `src/tools/error-analyzer.ts`, `src/config.ts` | 11 (`R82-001..011`) | `refs/notlar/node-DeepResearch.md` | ✅ bad=0 miss=0 |
| R83 | `typescript-sdk` | MIT→Apache-2.0 geçiş | Kod+Desen | 1.269 | `core/src/constants.ts`, `core/src/ext/skills/constants.ts`, `core/src/ext/skills/capability.ts`, `core-internal/src/ext/skills/frontmatter.ts`, `core-internal/src/shared/toolNameValidation.ts`, `core-internal/src/shared/uriTemplate.ts`, `core-internal/src/shared/inboundClassification.ts`, `core-internal/src/shared/resultCacheHints.ts`, `client/src/client/versionNegotiation.ts` | 12 (`R83-001..012`) | `refs/notlar/typescript-sdk.md` | ✅ bad=0 miss=0 |
| R84 | `gwq` | Apache-2.0 | Kod+Desen | 121 | `internal/git/git_worktree.go`, `internal/worktree/worktree.go`, `internal/worktree/copy_files.go`, `internal/cmd/prune.go`, `internal/registry/registry.go`, `internal/discovery/discovery.go`, `internal/config/trust.go` | 12 (`R84-001..012`) | `refs/notlar/gwq.md` | ✅ bad=0 miss=0 |
| R85 | `Fabric` | MIT | Kod+Desen | 946 | `internal/plugins/template/template.go`, `constants.go`, `file.go`, `extension_registry.go`, `extension_executor.go`, `internal/plugins/db/fsdb/patterns.go`, `fsdb/storage.go`, `internal/tools/patterns_loader.go` | 13 (`R85-001..013`) | `refs/notlar/Fabric.md` | ✅ bad=0 miss=0 |
| R86 | `claude-task-master` | **MIT+Commons-Clause** | **YALNIZ DESEN** | 1.252 | `apps/cli` değil — `packages/tm-core/src/modules/tasks/services/task-service.ts`, `tasks/entities/task.entity.ts`, `common/schemas/task-id.schema.ts`, `tasks/validation/task-id.ts`, `loop/services/loop.service.ts`, `loop/presets/duplication.ts`, `loop/presets/entropy.ts`, `workflow/services/test-result-validator.ts`, `tasks/services/preflight-checker.service.ts` | 11 (`R86-001..011`) | `refs/notlar/claude-task-master.md` | ✅ bad=0 miss=0 |
| R87 | `claude-code-hooks-mastery` | **NO_ROOT_LICENSE** | **YALNIZ DESEN** | 124 | `.claude/settings.json`, `hooks/pre_tool_use.py`, `hooks/stop.py`, `hooks/pre_compact.py`, `hooks/session_start.py`, `hooks/user_prompt_submit.py`, `hooks/validators/validate_file_contains.py`, `agents/team/builder.md`, `agents/team/validator.md` | 12 (`R87-001..012`) | `refs/notlar/claude-code-hooks-mastery.md` | ✅ bad=0 miss=0 |

**Toplam:** 8 depo · 5.216 dosya tarandı (dizin düzeyi) · **95 hasat** · **8 beceri adayı** (BA-125..BA-132)

## Doğrulama

- `OKUBENI.md` §6 Node komutu her depo için ayrı çalıştırıldı → `bad=0, miss=0` (8/8).
- Ek kontroller: id sıralı (8/8 dosya), tekrar eden id **yok**, `effort` yalnız S/M/L, `risk` yalnız düşük/orta/yüksek, `license` boş değil, 95 `dedup_key` benzersiz ve mevcut `HASAT.jsonl` ile **çakışma yok**.
- Paylaşılan dosyalar (`HASAT.jsonl`, `BECERI_ADAYLARI.md`, `PROGRESS.md`, `YENI_ENVANTER.md`) **yalnız okundu**, yazılmadı.
- Git komutu çalıştırılmadı; `core/`, `bin/`, `tests/`, `skills/`, `yetenekler/` altına yazılmadı.

## Kısıtlar ve Notlar

- **R86/R87:** lisans kısıtlı → tüm `adapt` alanları kavramsal; "kopyala/aktar" ifadesi yok. R86'da ayrıca ayrı bir "Uyarlama Notu" bölümü var.
- **R87:** `CLAUDE.md` 0 bayt, kökte ve tüm ağaçta `LICENSE*` yok (özyinelemeli arama 0 sonuç) → `NO_ROOT_LICENSE` doğrulandı.
- **R83:** lisans geçiş döneminde (MIT→Apache-2.0); dosya bazında SPDX başlığı kontrol edilmeli notu eklendi.
- **Kapsam:** R80, R83, R85, R86 büyük depolar; yönerge gereği tüm dosyalar okunmadı, kapsam tablosunda okunmayan alanlar gerekçesiyle işaretlendi ve `doğrulanamadı` yazıldı.
- **Zayıflıklar:** R84 `Registry.save()` atomik değil, R87 tüm kancalar fail-open ve `stop_hook_active` kullanılmıyor — bunlar not dosyalarında "kopyalanmamalı" olarak işaretlendi.
