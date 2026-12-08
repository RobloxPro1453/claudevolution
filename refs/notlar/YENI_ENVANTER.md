# `refs/yenirefs/` Envanteri ve Kota-Dostu Mikro-Kademe Planı (73 Depo — En Kritikler En Başta)

**Oluşturulma:** 2026-12-07 (düşük kotalı ön-tarama — tüm 73 deponun lisans ve dosya sayıları diskten okundu).
**Durum (2026-12-09):** Envanterdeki **73 deponun tamamı** tarandı (`R18`–`R90`). Güncel depo/hasat/beceri sayıları ve tamamlanan mikro-kademeler için `PROGRESS.md`.
**Strateji:** Kota dayanıklılığı için her mikro-kademe **3–4 depo** içerir (`M01`..`M20`) ve **en yüksek fabrika etkisi en başa** alınmıştır. Böylece ilk 5–6 mikro-kademeden sonra modüler geliştirmeye başlansa bile kalan mikro-kademelerin hasatları sisteme sonradan tak-çalıştır eklenebilir.

> **KRİTİK LİSANS BAYRAKLARI (Kod Kopyalanmayacak — YALNIZ DESEN):**
> `basic-memory` (**AGPL-3.0-or-later**) · `claude-squad` (**AGPL-3.0**) · `claude-task-master` (**MIT+Commons-Clause**) · `claude-code-hooks-mastery` (**NO_ROOT_LICENSE**) · `skills` (**NO_ROOT_LICENSE** — klasör bazlı `LICENSE.txt` kontrol). Kalan 68 depo izinli (MIT / Apache-2.0 / ISC).

---

## Öncelik A — En Kritik Fabrika Çekirdeği (`M01`–`M06`, İlk 22 Depo)

### `M01` — Kota Freni, Otomatik Devam & Döngü Koruması (4 Depo)
| ID | Depo | Dosya | Lisans | İzin | Neden En Başta? |
|---|---|---:|---|---|---|
| R18 | `Claude-Code-Usage-Monitor` | 108 | MIT | Kod+Desen | Resmi `rate_limits`, projeksiyon, p90/plan tahmini (`v4.0.0`) |
| R19 | `claude-auto-retry` | 48 | MIT | Kod+Desen | 5s limit sıfırlanmasını bekleyip otomatik `continue` + 529/500/503 backoff |
| R20 | `teamclaude` | 512 | MIT | Kod+Desen | Çoklu hesap/kota havuzu, `band-decision`, `forecast` (`v1.1.33`) |
| R21 | `deer-flow` | 4.906 | MIT | Kod+Desen | Tekrar dedektörü, todo erken-çıkış engeli, alt-ajan tavanı |

### `M02` — Takılma Tespiti, Sert Bütçe & Kanca/Beceri Çekirdeği (4 Depo)
| ID | Depo | Dosya | Lisans | İzin | Neden Kritik? |
|---|---|---:|---|---|---|
| R22 | `software-agent-sdk` | 2.323 | MIT | Kod+Desen | OpenHands 5-kalıplı `stuck_detector` + kademeli `condenser/` |
| R23 | `mini-swe-agent` | 220 | MIT | Kod+Desen | Sert bütçe/adım/süre/biçim sınırları, artımlı `preds.json`, `--resume` |
| R24 | `claude-code-hooks` | 317 | MIT | Kod+Desen | 22 eklentilik Claude+Codex kancaları, `lib/host.js`, `apply_patch` ayrıştırıcı |
| R25 | `superpowers` | 236 | MIT | Kod+Desen | `verification-before-completion`, `writing-skills` TDD, `session-start` (`v7.0.2`) |

### `M03` — Kalıcı Hafıza, Tekilleştirme & Geri Bildirim Defteri (4 Depo)
| ID | Depo | Dosya | Lisans | İzin | Neden Kritik? |
|---|---|---:|---|---|---|
| R26 | `claude-mem` | 4.356 | Apache-2.0 | Kod+Desen | `10.000` kar `ContextBudget`, `tfidfCosine` + `idfVeto` (~60 satır) (`v17.2.5`) |
| R27 | `backsight` | 1.950 | MIT | Kod+Desen | Geri bildirim defteri (90g miss / 1y kredi yarı ömrü, boost kırpma) |
| R28 | `letta-code` | 2.447 | Apache-2.0 | Kod+Desen | `memory-filesystem`, `memory-git`, `memory-repair`, `memory-constraints` |
| R29 | `okf-agent-memory` | 299 | MIT | Kod+Desen | Git-yerel OKF v0.2: `trust`, `superseded_by`, `stale_after`, `review_after` |

### `M04` — 2 Ana Host Çekirdeği (`codex`, `opencode`) & PageRank Depo Haritası (3 Depo — Büyük)
| ID | Depo | Dosya | Lisans | İzin | Neden Kritik? |
|---|---|---:|---|---|---|
| R30 | `codex` | 10.798 | Apache-2.0 | Kod+Desen | `work_gate.rs`, `rollout_budget.rs`, `apply_patch`, `agent/control/`, `compact_*` |
| R31 | `opencode` | 16.006 | MIT | Kod+Desen | `compaction.ts`, `permission/policy.ts`, ajan profilleri, ACP/SQLite (`v2.4.5`) |
| R32 | `aider` | 676 | Apache-2.0 | Kod+Desen | `repomap.py` (PageRank), `chat_chunks.py` (3 önbellek kırılımı), `linter.py` |

### `M05` — Öz-Evrim Çekirdeği & Bench Sözleşmeleri (4 Depo)
| ID | Depo | Dosya | Lisans | İzin | Neden Kritik? |
|---|---|---:|---|---|---|
| R33 | `gepa` | 608 | MIT | Kod+Desen | ASI (ham iz) + Pareto vektör kabulü + hedefli mutasyon/birleştirme |
| R34 | `openevolve` | 634 | Apache-2.0 | Kod+Desen | MAP-Elites + ada arşivi + `EVOLVE-BLOCK` + kademeli bench |
| R35 | `agentic-context-engine` | 310 | Apache-2.0 | Kod+Desen | ACE `skillbook` veri modeli + `load_traces` (`v0.13.0`) |
| R36 | `harbor` | 3.802 | Apache-2.0 | Kod+Desen | Claude/Codex/OpenHands eval adaptörleri, `result.py`, `error_policy`, `deadline` |

### `M06` — Paralel Worktree & Birleştirme Treni Çekirdeği (3 Depo)
| ID | Depo | Dosya | Lisans | İzin | Neden Kritik? |
|---|---|---:|---|---|---|
| R37 | `gastown` | 1.565 | MIT | Kod+Desen | `refinery` toplu doğrulama + bisect birleştirme kuyruğu, git-destekli durum |
| R38 | `worktrunk` | 1.883 | MIT OR Apache-2.0 | Kod+Desen | Modern paralel ajan worktree CLI: squash→rebase→ff ve kanca planı |
| R39 | `workmux` | 564 | MIT | Kod+Desen | `working|waiting|done` kanca protokolü, idempotent kanca birleştirme |

---

## Öncelik B — Yüksek Katkılı Genişletmeler (`M07`–`M13`, 26 Depo)

### `M07` — Çoklu-Host Beceri Standartları & Dinamik Beceri Yönlendirme (4 Depo)
| ID | Depo | Dosya | Lisans | İzin | Rol |
|---|---|---:|---|---|---|
| R40 | `agents` | 1.229 | MIT | Kod+Desen | 7-host (Claude/Codex/OpenCode/Antigravity!) tek kaynak adaptör & `capabilities` matrisi |
| R41 | `skills` | 469 | **NO_ROOT_LICENSE** | **KLASÖR BAZLI** | Anthropic `skill-creator/scripts` (`run_eval`, `run_loop`, `aggregate_benchmark`) |
| R42 | `antigravity-workflows` | 66 | Apache-2.0 | Kod+Desen | Antigravity soru-odaklı iş akışları ve beceriler (`v1.1.2`) |
| R43 | `BMAD-METHOD` | 1.182 | MIT | Kod+Desen | `canon.md`, `prepass.py` beceri lint'i, `validate_skills`, `wake.py` |

### `M08` — Spec-Driven Fabrika & Beceri Katalog Düzeni (4 Depo)
| ID | Depo | Dosya | Lisans | İzin | Rol |
|---|---|---:|---|---|---|
| R44 | `spec-kit` | 1.095 | MIT | Kod+Desen | GitHub SDD iş akışı, `extension.yml` sürüm/komut/kanca şeması |
| R45 | `agent-os` | 22 | MIT | Kod+Desen | `index.yml` dosya başı tek satır özet & senaryo standart enjeksiyonu (`yetenekler/` için!) |
| R46 | `SuperClaude_Framework` | 426 | MIT | Kod+Desen | `confidence-check` (0.90 eşiği), yeşil/sarı/kırmızı tempo kipleri |
| R47 | `Voyager` | 456 | MIT | Kod+Desen | `SkillManager` (`retrieval_top_k=5`, sürümlü yeniden üretim — `yetenekler/` için!) |

### `M09` — Yönlendirme, Statusline & Hız Sınırı Tamamlayıcıları (4 Depo)
| ID | Depo | Dosya | Lisans | İzin | Rol |
|---|---|---:|---|---|---|
| R48 | `ccstatusline` | 523 | MIT | Kod+Desen | `_tag: "cv-managed"` sil-ekle senkronu & `custom-command` sözleşmesi |
| R49 | `claude-code-router` | 884 | MIT | Kod+Desen | `routing/` & `gateway/limits/` politika motoru ve 429/5xx zinciri |
| R50 | `node-rate-limiter-flexible` | 111 | ISC | Kod+Desen | Node.js atomik/non-atomik hız sınırlama & patlama koruması |
| R51 | `goose` | 2.439 | Apache-2.0 | Kod+Desen | `Recipe` şeması, `RetryConfig` (`max_retries`, `on_failure`, `timeout_seconds`) |

### `M10` — Bağlam Sıkıştırma & Token Sayımı (4 Depo)
| ID | Depo | Dosya | Lisans | İzin | Rol |
|---|---|---:|---|---|---|
| R52 | `SWE-agent` | 409 | MIT | Kod+Desen | `LastNObservations`, `CacheControlHistoryProcessor`, `TagToolCallObservations` |
| R53 | `repomix` | 1.406 | MIT | Kod+Desen | `TokenCounter` önbelleği, ağaç/sembol paketleme |
| R54 | `gpt-tokenizer` | 521 | MIT | Kod+Desen | `isWithinTokenLimit`, `encodeChat` çerçeveleme payı |
| R55 | `LLMLingua` | 69 | MIT | Kod+Desen | Prompt/KV-cache sıkıştırma oranları |

### `M11` — Hafıza Konsolidasyon, Çelişki & Graf Tamamlayıcıları (4 Depo)
| ID | Depo | Dosya | Lisans | İzin | Rol |
|---|---|---:|---|---|---|
| R56 | `mcp-memory-service` | 1.880 | Apache-2.0 | Kod+Desen | `decay`, `contradictions` (`0.4–0.75`), `forgetting` |
| R57 | `graphiti` | 459 | Apache-2.0 | Kod+Desen | `dedupe_nodes/edges` LLM hakemi, `invalid_at`/`valid_to` |
| R58 | `mem0` | 1.834 | Apache-2.0 | Kod+Desen | `ADDITIVE_EXTRACTION_PROMPT` olgu cümlesi çıkarımı |
| R59 | `basic-memory` | 1.967 | **AGPL-3.0-or-later** | **YALNIZ DESEN** | `@effective[...]` geçerlilik + `[[wiki]]` Markdown dilbilgisi |

### `M12` — Worktree Kurtarma & İş Çalma Tamamlayıcıları (3 Depo)
| ID | Depo | Dosya | Lisans | İzin | Rol |
|---|---|---:|---|---|---|
| R60 | `uzi` | 36 | MIT | Kod+Desen | `state.json` ile canlı oturum/worktree gerçeklik uzlaştırması |
| R61 | `vibe-kanban` | 2.169 | Apache-2.0 | Kod+Desen | `worktree_manager.rs` (kilit, `ensure`/`recreate`/`cleanup_suspected`) |
| R62 | `claude-squad` | 85 | **AGPL-3.0** | **YALNIZ DESEN** | `InstanceData`, `Pause`/`Resume` öncesi yerel commit |

### `M13` — Bench Sözleşmeleri Çekirdeği (3 Depo)
| ID | Depo | Dosya | Lisans | İzin | Rol |
|---|---|---:|---|---|---|
| R63 | `SWE-bench` | 679 | MIT | Kod+Desen | `FAIL_TO_PASS` / `PASS_TO_PASS` ve `log_parsers/` arayüzü |
| R64 | `tau-bench` | 113 | MIT | Kod+Desen | `pass^k = C(c,k)/C(n,k)` ve durum tabanlı doğrulama |
| R65 | `inspect_ai` | 2.535 | MIT | Kod+Desen | `stderr`, `bootstrap_stderr`, `ci_wilson`, `epochs`/`reducer` |

---

## Öncelik C — Derinleştirme, Araştırma & Geniş Ekosistem (`M14`–`M20`, 25 Depo)

### `M14` — Bench Genişletmesi: İzole Konteyner, Assertion DSL & Masaüstü (4 Depo)
| ID | Depo | Dosya | Lisans | İzin | Rol |
|---|---|---:|---|---|---|
| R66 | `terminal-bench` | 4.686 | Apache-2.0 | Kod+Desen | `task.toml`, `environment_mode="separate"`, doğrulayıcı izolasyonu |
| R67 | `promptfoo` | 5.952 | MIT | Kod+Desen | Assertion DSL (`cost`, `latency`, `json`, `regex`, `llm-rubric`) |
| R68 | `OSWorld` | 1.349 | Apache-2.0 | Kod+Desen | Masaüstü `getters → metrics → postprocess` + `postconfig` temizlik |
| R69 | `multi-swe-bench` | 2.636 | Apache-2.0 | Kod+Desen | Çok-dilli test log ayrıştırıcıları |

### `M15` — Yansıma & Prompt Optimizasyonu Araştırma Kodları (4 Depo)
| ID | Depo | Dosya | Lisans | İzin | Rol |
|---|---|---:|---|---|---|
| R70 | `dspy` | 754 | MIT | Kod+Desen | `Example`/`Prediction`/metrik sözleşmeleri |
| R71 | `reflexion` | 434 | MIT | Kod+Desen | `reflect()` enjeksiyonu, 1.600-token scratchpad kısaltma |
| R72 | `self-refine` | 114 | Apache-2.0 | Kod+Desen | Öz-geri-bildirim rafinasyon durma ölçütleri |
| R73 | `textgrad` | 108 | MIT | Kod+Desen | Metinsel gradyanlarla bileşen/prompt iyileştirme |

### `M16` — Prompt/Planlama/Maliyet Ayrıştırma (4 Depo)
| ID | Depo | Dosya | Lisans | İzin | Rol |
|---|---|---:|---|---|---|
| R74 | `PromptWizard` | 104 | MIT | Kod+Desen | Görev-farkındalıklı prompt & örnek optimizasyonu |
| R75 | `ReWOO` | 74 | MIT | Kod+Desen | Planner/Worker/Solver maliyet ayrıştırması |
| R76 | `OpenManus` | 145 | MIT | Kod+Desen | `PlanningTool` ve 4 adım durumu (`not_started/in_progress/completed/blocked`) |
| R77 | `smolagents` | 134 | Apache-2.0 | Kod+Desen | `managed_agents`, `planning_interval`, `step_callbacks`, `final_answer_checks` |

### `M17` — Durumlu Orkestrasyon & Çoklu-Ajan SOP'leri (3 Depo)
| ID | Depo | Dosya | Lisans | İzin | Rol |
|---|---|---:|---|---|---|
| R78 | `langgraph` | 706 | MIT | Kod+Desen | `TimeoutPolicy` (`run_timeout`+`idle_timeout`+heartbeat), checkpoint |
| R79 | `crewAI` | 3.236 | MIT | Kod+Desen | Hiyerarşik yönetici ajan, `planning_config`, `token_counter_callback` |
| R80 | `MetaGPT` | 1.245 | MIT | Kod+Desen | Yazılım şirketi SOP'leri, `write_plan.py`, `cost_manager.py` |

### `M18` — Kod Arama, Araştırma & MCP Spec (4 Depo)
| ID | Depo | Dosya | Lisans | İzin | Rol |
|---|---|---:|---|---|---|
| R81 | `claude-context` | 177 | MIT | Kod+Desen | Anlamsal kod indeksleme MCP eklentisi |
| R82 | `node-DeepResearch` | 82 | Apache-2.0 | Kod+Desen | Araç bazlı `token-tracker.ts` ve araştırma bütçesi |
| R83 | `typescript-sdk` | 1.269 | Apache-2.0 / MIT | Kod+Desen | Resmi MCP v2 (`2026-07-28`) protokol sözleşmesi |
| R84 | `gwq` | 121 | Apache-2.0 | Kod+Desen | Hafif git worktree yaşam döngüsü kalıpları |

### `M19` — Şablon/Görev/Kanca Katalogları (3 Depo)
| ID | Depo | Dosya | Lisans | İzin | Rol |
|---|---|---:|---|---|---|
| R85 | `Fabric` | 946 | MIT | Kod+Desen | `patterns/<ad>/system.md` + `user.md` ve sentinel motoru |
| R86 | `claude-task-master` | 1.252 | **MIT+Commons-Clause** | **YALNIZ DESEN** | `tasks.json` bağımlılık grafı & karmaşıklık puanlama |
| R87 | `claude-code-hooks-mastery` | 124 | **NO_ROOT_LICENSE** | **YALNIZ DESEN** | Meta-ajan & takım doğrulama kanca desenleri |

### `M20` — Dev Katalog / İzleme / Sürü Depoları (3 Depo — Dizin/Çekirdek Örneklemesi)
| ID | Depo | Dosya | Lisans | İzin | Rol |
|---|---|---:|---|---|---|
| R88 | `ruflo` | 9.567 | MIT | Kod+Desen | `claim-service` 9-durumlu iş çalma makinesi (yalnız çekirdek) |
| R89 | `claude-code-templates` | 10.522 | MIT | Kod+Desen | Katalog/kanca tarama düzeni (dizin/örnekleme) |
| R90 | `opik` | 14.199 | Apache-2.0 | Kod+Desen | Ajan izleme & değerlendirme metrikleri (yalnız çekirdek eval/trace) |
