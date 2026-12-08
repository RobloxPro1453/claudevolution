# R09 — `hindsight-main` İnceleme Notu

- **Depo:** `Hindsight AI (Vectorize) / hindsight` (`refs/hindsight-main`)
- **Lisans:** **MIT** (`LICENSE:1-21`, Copyright © 2025 Vectorize AI, Inc.) — tüm algoritmalar, prompt şablonları ve TypeScript kodlama-ajanı entegrasyonları doğrudan uyarlanabilir.
- **Kapsam:** **5.654 / 5.654 dosya** (`hindsight-api-slim/hindsight_api/engine/{retain,search,consolidation,reflect}`, `fact_budget`, `page_markdown`, `mental_model_refresh`, `decision_model`, `memory_engine`, `mcp_tools` ve `hindsight-integrations/coding-agents/` [266 TS dosyası] dosya bazında; Postgres/Alembic/docs/SDK/UI/Helm/diğer 47 entegrasyon dizin bazında değerlendirildi).
- **Sürpriz Keşif:** Önceki harita raporu yalnız ağır Python/Postgres sunucusundan bahsetmiş ve **`hindsight-integrations/coding-agents/` (266 TypeScript dosyası)** dizinini tamamen atlamış! Bu dizinde **Claude Code, Antigravity CLI, Codex CLI ve OpenCode** (tam 4 hedef platformumuz!) için üretim düzeyinde Node.js kanca, durum satırı, beceri-senkron ve artımlı transcript imleci kodu var.

---

## Önceki Harita Raporundaki (`claudevolution — Açık Kaynak Haritası.md`) İddiaların Doğrulaması
- **Doğrulandı ve Derinleştirildi:** Mental model/page (`page_markdown.py`), RRF+reranking+konsolidasyon (`fusion.py`, `reranking.py`, `consolidation/`), ve `verbose` çıkarım maliyet uyarısı (`missions.ts:81-83`: Claude Code'da ~$150/saat tuttuğu için varsayılan `concise` yapılmış!).
- **Düzeltildi / Eksik Tamamlandı:** Sunucu artık `hindsight-embed` (`pg0`) ile Docker'sız yerel Postgres çalıştırabiliyor ama sıfır-bağımlılıklı CLI için yine de fazla ağır; buna karşın haritanın atladığı `hindsight-integrations/coding-agents/` saf Node/TS olarak 4 platformumuza doğrudan uyarlanabilir.

---

## Bulgular

### R09-001 — 4-Kollu RRF (`k=60`) + `interleave_fusion` + Sıra-Uzayı Boost + Çarpımsal Çürüme/Kanıt Puanı + Token-Bütçeli Paketleme
- **Kaynak:** `hindsight-api-slim/hindsight_api/engine/search/{fusion.py:10-197,recall_boost.py:59-185,reranking.py:39-313,bm25_term_selection.py:82-130}`; `engine/{fact_budget.py:43-87,memory_engine.py:1864-1895}`
- **Ne yapıyor (tamamı ~150 satır saf, sıfır bağımlılıklı JS'e port edilebilir matematik):**
  - **`reciprocal_rank_fusion(lists, k=60)`:** 4 kol (dosya/yol, BM25/IDF, varlık/etiket grafı, zamansal/tazelik); `_merge_retrieval` yinelenen kayıtlarda kol puanlarını kaybetmeden birleştirir.
  - **`interleave_fusion` (round-robin):** Konsolidasyon tekilleştirme aramasında RRF'in anlamsal-#1 ikizi ortalamayla eşiğin altına düşürüp kopya yaratması hatasını çözer!
  - **Sıra-uzayı RRF boost (`recall_boost.py`):** `delta = 1/(k + rank/divisor) - 1/(k + rank)` (`low: 2.0/0.05`, `medium: 4.0/0.2`, `high: 8.0/0.5`); skor-uzayı çarpımı recall@20'yi `0.97→0.40` çökerttiği için sıra-uzayı şart! Zamansal kol Aşama-2'de düz kalır (`_FLAT_STAGE2_STRATEGIES = {"temporal"}`).
  - **Çarpımsal tazelik/zaman/kanıt formülü (`reranking.py:292-312`):**
    - `recency`: doğrusal `max(0.1, 1 - days/365)` veya üstel `0.5**(days/90)` (`halflife=90g`); kaba takvim dönemi (`2026-03` vb.) `occurred_end`'den hesaplanıp `min(0.5, recency)` ile sınırlanır.
    - `proof_norm = min(1.0, max(0.0, 0.5 + log(proof_count)/10))` (`1` kanıtta nötr `0.5`, `~148`'de `1.0`).
    - `combined = base_norm * (1 + 0.2*(recency-0.5)) * (1 + 0.2*(temporal-0.5)) * (1 + 0.1*(proof_norm-0.5))`.
    - **Passthrough RRF tohumlama (yapay zeka cross-encoder olmadan!):** `base_norm = 1.0 - (0.9 * rank / max(1, n - 1))` → ikincil sinyallerin sıralamayı salt tarihe çevirmesini önler!
  - **IDF BM25 terim budama (`bm25_term_selection.py`):** `df > max_doc_freq` terimleri at (en nadir 1 terimi koru), en düşük-DF terimleri özgün sırada tut.
  - **Sıra-bazlı token paketleme (`fact_budget.py`):** Sığmayan büyük olguyu `continue` ile atla (arkasındaki kısa olguları öldürme!); hiçbiri sığmazsa en üstteki 1 olguyu bütün olarak taban koy (`low/mid/high` bütçe oranları `0.025/0.075/0.25`).
- **Neden gerekli:** `core/autonomy/memory.js:149-186` ham `+10/+6/+4` toplaması ve sabit `limit=12` kullanıyor; `knowledge.js:110` doğrusal `helpfulCount*10` ve sıfır tazelik çürümesiyle çalışıyor.
- **Nasıl uyarlanır:** `core/autonomy/memory.js` ve `knowledge.js` içine doğrudan saf JS olarak port et; `cv prime --budget low|mid|high` ekle.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R09-002 — Sıfır-Sürüklenmeli Yaşayan Markdown Sayfaları (`8` Blok-ID Delta İşlemi + Saf Renderer + Filigran Yenileme)
- **Kaynak:** `hindsight-api-slim/hindsight_api/engine/reflect/delta_ops.py:1-295`; `engine/{page_markdown.py:1-192,mental_model_refresh.py:27-238}`
- **Ne yapıyor:**
  - Yaşayan Markdown sayfaları `StructuredDocument { sections: [{ id, heading, level, blocks: [{ id: "b"+8_hex, text }] }] }` olarak ayrıştırılır.
  - **8 sıkı delta işlemi (`extra="forbid"`):** `append_block`, `insert_block`, `replace_block`, `remove_block`, `add_section`, `remove_section`, `replace_section_blocks`, `rename_section`.
  - **Sayısal indeks yerine 9-karakter hex blok ID'si (`#3273`):** off-by-one indeks komşu bloğu sessizce bozar; anılmayan bloklar fiziksel olarak aynen kopyalanır → **düzyazı sürüklenmesi yapısal olarak imkânsız**, 0 işlem = bayt-bayt aynı dosya!
  - İki katmanlı doğrulama (şema hatası tüm yığını reddeder, bilinmeyen ID yalnız o işlemi atlar); YAML frontmatter + `index.md` + `<id>.log.md` + dizinlenmeyen `EMPTY_PAGE_NOTICE`.
  - Filigranlı yenileme (`created_after = last_memory_seen_at`) + geri çekme (`MentalModelRetraction`).
- **Neden gerekli:** `DERSLER.md` ve `OZET.md` baştan yazıldığında eski dersler sessizce kaybolup sürüklenebiliyor.
- **Nasıl uyarlanır:** `core/autonomy/pages.js` (~200 satır saf JS) ile `.evrim/pages/{feature-work,decision,convention,component,concept}.md` + derlenmiş `DERSLER.md` yönetimi.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R09-003 — Olgu-Bazlı Karar Konsolidasyon Prompt'u (`29/40 → 38/40`), 5W Şema, Dil-Kayma Koruması ve Görev Misyonları
- **Kaynak:** `hindsight-api-slim/hindsight_api/engine/consolidation/{prompts.py:100-217,triage.py:41-235}`; `engine/retain/{fact_extraction.py:99-300,1194-1350,entity_processing.py:39-86}`; `hindsight-integrations/coding-agents/src/core/missions.ts:12-194`
- **Ne yapıyor:**
  - **Olgu-bazlı karar şeması (`effect: unrelated|repeats|changes|ends`, `kind: momentary|lasting`, `adds: yes|no`):** Küçük model (`gemma-4`) doğruluğunu `29/40 → 36-38/40`'a çıkardı! Kısa ID (`F1`, `O1`) UUID'ye göre ~20 token/ID kurtarır.
  - **Kod-tarafı tarih koruması:** Eski haber tuzaklarını kod `(stated after this fact)` ile işaretler (`#5938`). `changes`/`ends` eski gerçeği silmez, geçmiş zamana/satır içi tarihe `(YYYY-MM-DD HH:MM: ...)` çevirir; `deletes` yalnız birebir kopya birleştirmede!
  - **5W olgu + dil koruması:** Düz `entities: string[]` (`_MAX_ENTITY_NAME_CHARS = 512`), geriye-dönük `caused_by` (`target_index < self_index`), 14 göreceli tarih regex'i, `_DEFAULT_LANGUAGE_RULE` (hiçbir dil adı vermez — `#181` priming önleme!) + içerik sonrasına `_LANGUAGE_REMINDER` (Gemma-4 dil kaymasını `4/12 → 0/12` düşürdü).
  - **Kodlama ajanı misyonları (`missions.ts`):** `CONVERSATION_MISSION` (son-durum kazanır; elenen öneriler yalnız tek reddedilen-alternatif olgusunda kalır), `GIT_MISSION` (karar + değişmez + `#issue`), `REFLECT_MISSION` (1 cümlelik dürüst "bilmiyorum", uydurma yakın eşleşmeden iyidir), sabit 5 sayfa etiketi `knowledge:{feature-work, decision, convention, component, concept}`.
  - **3-katmanlı geri çağırma + mizaç (`reflect/prompts.py`, `think_utils.py`, `agent.py`):** `pages → observations → raw facts`; `skepticism/literalism/empathy` (1–5) davranış metniyle yazılır; paralel araç-çağrı tavanı `max(1000, min(16000, remaining // concurrent))`; mekanik çıkarım `temperature=0` (`#4054`).
- **Neden gerekli:** `knowledge.js` yalnız Jaccard≥0.8 kopya birleştiriyor; çelişki/sürümleme/tarih koruması ve dil-kayma önlemi yok.
- **Nasıl uyarlanır:** `core/autonomy/consolidate.js` + `knowledge.js` (yeni `occurredStart/End`, `entities`, `causedBy` alanları) + `skills/{tr,en}/damit` güncellemesi + `council.js` rollerinde mizaç metinleri.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R09-004 — Sayı-Sadece Sayfa Enjeksiyonu (`0-arama` Hatasını Çözer), 1-Satırlık Periyodik Hatırlatma ve Öz-Düzeltme Protokolü
- **Kaynak:** `hindsight-integrations/coding-agents/src/core/page-injection.ts:26-200`; `skill/hindsight-coding-agent/SKILL.md:51-73`
- **Ne yapıyor:**
  - **Ampirik bulgu (`L29-48`):** 40 gerçek Claude Code turunda sayfa başlıklarını/ID'lerini listelemek **3 sayfada 0, 12 sayfada 0 arama** üretti (model listeden ID kopyaladı). Yalnız *"N sayfa bu projeyi kapsıyor — bilerek listelenmedi"* demek arama-önce davranışını zorluyor!
  - **5 Sessiz-Hata Anı:** hata/yanlış yanıt, test yazma/değiştirme, yeni/entegrasyon geliştirme, "X neden böyle / ne kaldı", commit öncesi.
  - **1 satırlık periyodik yenileme (`#6597`):** Tam rehber yalnız `SessionStart`'ta; sonraki `UserPromptSubmit` turlarında ~5 KB yerine 1 satırlık `<refresh>` etiketi.
  - **Zorunlu kaynak atfı + 3 parçalı `"Correction: <konu>"` protokolü** (hafıza ne dedi / şimdi ne doğru / doğrulanan kanıt).
- **Neden gerekli:** `core/lib/hooks.js` yalnız `PreToolUse`/`PostToolUse` kuruyor; `SessionStart`/`UserPromptSubmit` akıllı yenileme ve hafıza öz-düzeltme protokolü yok.
- **Nasıl uyarlanır:** `core/lib/hooks.js` + `core/evolve/lesson.js` (`cv lesson --corrects <id>`) + `BECERI_ADAYLARI.md`.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R09-005 — Birleşik 4-Platform Kanca Kayıt Defteri, `SKILL_DIRS` Haritası, Sıfır-Ağlı `antigravity-statusline` ve SHA-1 Artımlı Transcript İmleci
- **Kaynak:** `hindsight-integrations/coding-agents/src/{harness/hook-lifecycle.ts:29-86,core/skill-dirs.ts:27-59,installer.ts:1-86,antigravity-statusline.ts:1-47,core/retain-cursor.ts:47-200,core/turn-journal.ts:36-103}`
- **Ne yapıyor:**
  - **Tam 4 platform kanca ve beceri sözleşmeleri:**
    - `claude-code`: `nested` `~/.claude/settings.json` (`SessionStart`, `UserPromptSubmit`, `Stop`) + `[.claude, skills]`.
    - `codex`: `nested` `~/.codex/hooks.json` + `config.toml` `[features] codex_hooks = true` + `[.agents, skills]`.
    - `antigravity-cli`: `flat` (`PreInvocation`, `Stop`) + `[.gemini, config, skills]` + sıfır-ağlı `antigravity-statusline` (`stdin` JSON `{ cwd, workspace: { current_dir } }`, bozuk JSON'da sessiz çıkış).
    - `opencode`/`opencode2`: `~/.config/opencode/opencode.json` yerel eklenti girişi.
    - Açık `timeoutUnit: "seconds" | "milliseconds"` + `MARKER` tabanlı idempotent kurulum/kaldırma + `<dosya>.backup`.
  - **Artımlı Transcript İmleci (`retain-cursor.ts`, `turn-journal.ts`):** Akışlı SHA-1 önek parmak izi (transcript ortası düzenlemeyi yakalar), `PENDING_MAX_AGE_MS=12h`, `PENDING_MAX_BYTES=256KB`, `MAX_CURSOR_PATHS=16` (Codex devam rollout'ları), çoklu-repo `segments: [{ bank, from }]`, `JOURNAL_MAX_BYTES=8MB` (önden kesme yok, parmak izi bozulmaz).
- **Neden gerekli:** `core/lib/hooks.js` yalnız Claude Code'u, `setup.js` ise 3 platformu ayrı ayrı elle yönetiyor; Antigravity statusline ve artımlı transcript imleci yok.
- **Nasıl uyarlanır:** `HookHarnessSpec` + `SKILL_DIRS` + `antigravity-statusline` sözleşmesini `core/lib/hooks.js`, `core/cli/setup.js` ve `core/autonomy/livestatus.js`'ye; `retain-cursor` (~150 satır) mantığını `.evrim/cursor.json`'a port et.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

---

## Dosya ve Dizin Bazında Karar Tablosu (5.654 / 5.654 Dosya)

| Yol / Dizin | Dosya | Karar | Gerekçe |
|---|---:|---|---|
| `hindsight-api-slim/hindsight_api/engine/{retain,search,consolidation,reflect}/` + `{fact_budget,page_markdown,mental_model_refresh,decision_model,memory_engine}.py` | 53 | `kullan` | 5W çıkarım, RRF+interleave, sıra-uzayı boost, çarpımsal çürüme/kanıt, token bütçesi, olgu-bazlı konsolidasyon, 8 blok-ID delta işlemi, saf Markdown renderer. |
| `hindsight-integrations/coding-agents/` | 266 | `kullan` | **Altın keşif:** Claude Code, Antigravity, Codex ve OpenCode için üretim TS kancaları, `SKILL_DIRS`, `antigravity-statusline`, `retain-cursor`, `page-injection`, `missions`. |
| `hindsight-api-slim/hindsight_api/mcp_tools.py` + kök dosyalar (`LICENSE`, `README.md` vb.) | 22 | `desen` | MIT doğrulandı; `_ALL_TOOLS` beyaz listesi ve HTTP/MCP eşlik denetimi. |
| `hindsight-system-tests/`, `hindsight-integration-tests/`, `hindsight-system-evals/`, `hindsight-dev/` | 332 | `test` | Konsolidasyon/hafıza değerlendirme koşumu referansları. |
| `hindsight-api-slim/` (kalan 1.148 Postgres/FastAPI/Alembic/provider), `hindsight-integrations/` (diğer 47 entegrasyon: 795), `hindsight-docs/` (1.509), `hindsight-clients/` (680), `hindsight-control-plane/` (374), `skills/` (171), `hindsight-embed/` + `hindsight-cli/` (110), `docker/helm/monitoring/extensions` (93), `scripts/ci/cookbook/meta` (100) | 4.981 | `atla` | Postgres/pgvector sunucusu, Next.js UI, üretilmiş SDK'lar, Docker/Helm, 47 dışı entegrasyon ve belge aynaları. |

---

## En İyi 3 Alım
1. **8 Blok-ID Delta İşlemi (`b`+8 hex) ile sıfır-sürüklenmeli yaşayan Markdown sayfaları + olgu-bazlı karar konsolidasyonu (`29/40 → 38/40`)** (`R09-002`, `R09-003`).
2. **4-kollu RRF (`k=60`) + `interleave_fusion` + sıra-uzayı boost + çarpımsal tazelik/kanıt puanı + 1-olgu tabanlı token paketleme** (`R09-001`).
3. **`coding-agents/` 4-platform birleşik kanca/beceri/imleç paketi (Claude, Antigravity, Codex, OpenCode): sayı-sadece enjeksiyon, 1-satır yenileme, `antigravity-statusline`, SHA-1 `retain-cursor`** (`R09-004`, `R09-005`).

## Alınmayacaklar
- PostgreSQL / pgvector / Alembic / `pg0` gömülü daemon; yerel PyTorch/MLX cross-encoder modelleri; `verbose` tur-başı çıkarım (~$150/saat); Docker/Helm/Next.js Control Plane ve 47 dış çerçeve entegrasyonu.

## Projenin Hangi Eksiğini Kapatır
- `core/autonomy/memory.js` & `knowledge.js`: sabit `+10/+6/+4` & `limit=12` yerine kalibreli RRF + tazelik/kanıt + token bütçesi + çelişki/tarih korumalı konsolidasyon.
- `DERSLER.md` / `.evrim/pages/`: baştan yazma kaynaklı düzyazı sürüklenmesi.
- `core/lib/hooks.js` & `core/cli/setup.js` & `livestatus.js`: 4 platformun tamamında (Claude, Antigravity, Codex, OpenCode) birleşik kanca, beceri dizini ve durum satırı sözleşmesi.
