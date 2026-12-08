# R40 İnceleme Notu: `agents` (`wshobson/agents`)

- **Kaynak:** `refs/yenirefs/agents` (1.229 dosya)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2024 Seth Hobson) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** 4-platform (`Claude Code`, `Antigravity`, `Codex CLI`, `OpenCode`) tek-kaynak adaptör derleyicisi, yetenek matrisi (`capabilities.py`) ve `yetenekler/` için sıfır-LLM statik beceri kalite denetçisi (`plugin-eval`).

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `tools/adapters/capabilities.py` | 400 | `Capability` matrisi, `TOOL_NAME_MAPS`, `MODEL_ALIASES`, `resolve_model()` | **kullan (MIT)** |
| `tools/adapters/base.py` | 631 | Bağımlılıksız frontmatter ayrıştırıcı, YAML/TOML kaçışlayıcı, `HarnessAdapter`, yol-kapsama güvenliği | **kullan (MIT)** |
| `tools/adapters/codex.py` | 609 | `CodexAdapter`: TOML ajanlar, `sandbox_mode` sezgiseli, 8 KB UTF-8 çit-farkındalıklı beceri bölücü | **kullan (MIT)** |
| `tools/adapters/opencode.py` | 265 | `OpenCodeAdapter`: 16 izinli `permission:` bloğu, `[a-z0-9-]+` ≤64 ad doğrulama | **kullan (MIT)** |
| `tools/adapters/antigravity.py` | 217 | `AntigravityAdapter`: `plugin.json`, `subagent: true`, `inherit/flash/pro` model katmanları, TOML komut içi `$ARGUMENTS`→`{{args}}` | **kullan (MIT)** |
| `tools/generate.py` | 361 | Birleşik üretici CLI, `prune_orphans()`, `_validate_output_root()` | **desen** |
| `tools/validate_generated.py` | 893 | CLI gerektirmeyen yapısal doğrulayıcı + eyleme dönük `remediation` önerileri | **kullan (MIT)** |
| `tools/check_agent_name_collisions.py` | 118 | Eklentiler arası ajan adı çakışma denetçisi | **kullan (MIT)** |
| `tools/install_{antigravity,opencode}.py` | 376 | Güvenli symlink kurucu/kaldırıcı + eski `~/.gemini/antigravity-cli/plugins/` göçü | **desen (Win junction/copy ile)** |
| `plugins/plugin-eval/src/plugin_eval/layers/{static,harness_portability}.py` | 722 | Sıfır-LLM <2sn statik beceri kalite puanlayıcı (7 ağırlıklı alt-puan + 6 anti-desen + taşınabilirlik) | **kullan (MIT)** |
| `plugins/plugin-eval/src/plugin_eval/{parser,models,snapshot}.py` | 726 | CommonMark çit/kod-aralığı farkındalıklı çapraz-referans çıkarımı + SHA-256 içerik-adresli puan anlık görüntüsü | **kullan (MIT)** |
| `tools/adapters/{cursor,copilot,pi}.py` | — | 4 hedef platform dışı adaptörler | **atla** |

## 2. 4-Platform Yetenek Matrisi Özeti (`capabilities.py:45-400`)

- **Sabitler:** `_CODEX_SKILL_CAP = 8192` bayt (`codex.py:255` gövde tavanı `7400` B), `_CONTEXT_LINES_CAP = 150`.
- **Model Eşlemesi:**
  - Claude Code: `fable / opus / sonnet / haiku / inherit` (doğrudan).
  - Codex: `fable / opus / inherit → gpt-5.5`; `sonnet / haiku → gpt-5.4-mini`.
  - OpenCode: `provider/model-id` zorunlu (`anthropic/claude-*`).
  - Antigravity: Yalnız katman takma adları (`inherit | flash | pro`).
- **Araç & İzin Çevirisi:**
  - **Codex:** Gövde metninde araç adı yeniden yazımı + `tools:` yalnızca okuma alt kümesiyse (`Read/Glob/Grep/WebFetch/WebSearch` veya `[]`) `sandbox_mode = "read-only"`, yoksa `workspace-write`.
  - **OpenCode:** 16 izin anahtarı; `tools:` yoksa kısıtsız (`{}`), `tools: []` ise `skill`/`task` hariç hepsi `deny`, explicit listede eşlenenler + `skill`/`task` `allow` geri kalanı `deny`.
  - **Antigravity:** `Read→view_file`, `Edit→replace_file_content`, `Write→write_file`, `Bash→run_command`, `Grep→grep_search`, `Agent/Task→invoke_subagent`.

## 3. `yetenekler/` İçin Sıfır-LLM Statik Kalite Denetçisi (`static.py`)

- **7 Alt-Puan:** `frontmatter_quality` (0.32), `orchestration_wiring` (0.23), `progressive_disclosure` (0.14), `structural_completeness` (0.10), `token_efficiency` (0.09), `ecosystem_coherence` (0.06), `harness_portability` (0.06).
- **6 Anti-Desen (her biri -%5 çarpan, taban 0.5):** `OVER_CONSTRAINED` (>15 MUST/ALWAYS/NEVER), `EMPTY_DESCRIPTION` (<20 kar), `MISSING_TRIGGER`, `BLOATED_SKILL` (>800 satır ve `references/` yok), `ORPHAN_REFERENCE`, `DEAD_CROSS_REF`.
- **Uyarlama:** Sıfır bağımlılıklı ESM JS olarak `core/skills/lint.js` içine aktarılacak; Türkçe + İngilizce tetikleyici/başlık desenleri eklenecek.

## 4. Hasat Kimlikleri
- `R40-001`..`R40-006` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-029` (`skill-quality-rubric` ← `evaluation-methodology`)
