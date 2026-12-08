# R76 İnceleme Notu: `OpenManus`

- **Kaynak:** `refs/yenirefs/OpenManus` (145 dosya; `app/agent`, `app/flow`, `app/tool`, `app/sandbox`, `app/llm.py`)
- **Lisans:** `MIT` (`LICENSE:1-21`, `Copyright (c) 2025 manna_and_poem`) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/orchestrate` için 4 durumlu (`not_started/in_progress/completed/blocked`) plan aracı ve adım yürütme akışı; `core/autonomy` için tekrar-içerik "takıldı" dedektörü, kümülatif token bütçesi ve adım tavanı.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `app/tool/planning.py` | 363 | `PlanningTool`: `create/update/list/get/set_active/mark_step/delete`, 4 adım durumu, ilerleme yüzdesi | **kullan (MIT)** |
| `app/flow/planning.py` | 361 | `PlanningFlow`: ilk aktif adımı bulur, `in_progress` işaretler, uygun ajanı seçer, hata halinde depodan onarır | **kullan (MIT)** |
| `app/agent/base.py` | 196 | `BaseAgent`: `max_steps`, `duplicate_threshold=2`, `is_stuck()`/`handle_stuck_state()`, `state_context` | **kullan (MIT)** |
| `app/agent/toolcall.py` | 258 | `ToolCallAgent`: `max_steps=30`, araç çağrısı yürütme, `max_observe` kırpma, token limitinde `FINISHED` | **kullan (MIT)** |
| `app/llm.py` | 647 | `TokenCounter` (metin/görsel token), `max_input_tokens` kümülatif kontrol, `tenacity` 6 deneme | **kullan (MIT)** |
| `app/tool/bash.py` / `app/sandbox/core/terminal.py` | 127 / 276 | Bash `_timeout=120.0` + `asyncio.timeout`; terminal `default_timeout=60` | **kullan (MIT)** |
| `app/tool/str_replace_editor.py`, `app/tool/file_operators.py` | 376 / 129 | Dosya düzenleme ve `subprocess` zaman aşımı (120 s) | **desen** |
| `app/agent/manus.py`, `app/agent/browser.py`, `app/agent/mcp.py` | 177 / 95 / 154 | Üst düzey ajan varyantları; aynı taban sınıfı kullanır | **desen** |
| `app/daytona/*`, `app/sandbox/*` | 133–376 | Uzak kum havuzu istemcisi | **atla (altyapı bağımlı)** |
| `protocol/a2a/*` | 114–167 | A2A protokol sunucusu | **atla (kapsam dışı)** |

*(Kural: Önemli tüm dizinler/dosyalar tabloda gerekçesiyle yer almalı; sessiz atlama yok.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **4 durumlu plan aracı ve durum koruma (`app/tool/planning.py:20-67,120-157,160-203`):**
   - `step_status` enum: `["not_started", "in_progress", "completed", "blocked"]` (`:57`); `plan = {..., "step_statuses": ["not_started"] * len(steps), "step_notes": [""] * len(steps)}` (`:145-151`).
   - `_update_plan`: aynı konumdaki adım metni değişmediyse `old_statuses[i]`/`old_notes[i]` korunur, aksi halde sıfırlanır (`:192-199`).
   - `_format_plan`: `completed/total` yüzdesi ve `[ ] [→] [✓] [!]` işaretleri (`:322-359`).
   - Neden değerli: Plan güncellemesi sırasında tamamlanmış adımın durumunu kaybetmemek, LLM'in planı yeniden yazması durumunda ilerlemeyi korur.

2. **Adım akışı: ilk aktif adımı bul → işaretle → yürüt (`app/flow/planning.py:213-304`):**
   - `for i, step in enumerate(steps): if status in PlanStepStatus.get_active_statuses():` (`:232-238`); `get_active_statuses() = ["not_started","in_progress"]` (`:29-32`).
   - Adım türü `re.search(r"\[([A-Z_]+)\]", step)` ile çıkarılır (`:245-247`).
   - `mark_step(... step_status=IN_PROGRESS)` başarısız olursa doğrudan `step_statuses[i]` güncellenir (`:250-267`).
   - `_execute_step` yalnız o adımı yapmasını söyler ve başarıda `_mark_step_completed()` çağırır (`:284-301`).
   - Plan üretilemezse 3 adımlı varsayılan: `["Analyze request", "Execute task", "Verify results"]` (`:200-211`).
   - Neden değerli: Planlama ile yürütmeyi ayrı sorumluluklara böler; tek adım hatası tüm planı düşürmez.

3. **Tekrar-içerik "takıldı" dedektörü (`app/agent/base.py:40-43,136-154,163-186`):**
   - `duplicate_threshold: int = 2` (`:43`).
   - `is_stuck()`: son asistan mesajıyla aynı içeriğe sahip önceki asistan mesajlarını sayar; `duplicate_count >= self.duplicate_threshold` → `True` (`:170-186`).
   - `handle_stuck_state()`: `next_step_prompt`'un başına "Observed duplicate responses. Consider new strategies and avoid repeating ineffective paths already attempted." ekler (`:163-168`).
   - Ana döngü her adımdan sonra `if self.is_stuck(): self.handle_stuck_state()` (`:143-145`).
   - Neden değerli: Token tüketmeden, yalnız mesaj metnini karşılaştırarak döngü yakalar; strateji değiştirme talimatı bir sonraki turda modele enjekte edilir.

4. **Kümülatif token bütçesi + görsel token tahmini (`app/llm.py:45-116,203-214,249-262`):**
   - Sabitler: `BASE_MESSAGE_TOKENS = 4`, `FORMAT_TOKENS = 2`, `LOW_DETAIL_IMAGE_TOKENS = 85`, `HIGH_DETAIL_TILE_TOKENS = 170`, `MAX_SIZE = 2048`, `HIGH_DETAIL_TARGET_SHORT_SIDE = 768`, `TILE_SIZE = 512` (`:47-55`).
   - Görsel: 2048'e ölçekle → kısa kenarı 768 → `512px` karo sayısı → `tiles*170 + 85` (`:95-116`).
   - `check_token_limit`: `(self.total_input_tokens + input_tokens) <= self.max_input_tokens`; `max_input_tokens=None` ise daima `True` (`:249-254`).
   - Tokenizer: `tiktoken.encoding_for_model(self.model)`, `KeyError` → `cl100k_base` (`:210-214`).
   - Neden değerli: Görsel içeren ajanlarda maliyeti önceden hesaplar; bilinmeyen modelde sabit kodlamak yerine güvenli varsayılana düşer.

5. **Adım tavanı + token limitinde zarif bitiş (`app/agent/toolcall.py:36-37,57-73`, `app/agent/base.py:128-154`):**
   - `max_steps: int = 30` (`toolcall.py:36`); taban `10` (`base.py:40`); `swe.py:24` → `20`.
   - Döngü: `while self.current_step < self.max_steps and self.state != AgentState.FINISHED:`; tavan aşılırsa `"Terminated: Reached max steps (N)"` (`base.py:136-152`).
   - `TokenLimitExceeded` `RetryError.__cause__` içinde yakalanırsa mesaj eklenir, `state = AgentState.FINISHED`, `return False` (`toolcall.py:60-72`).
   - `@retry(wait=wait_random_exponential(min=1, max=60), stop=stop_after_attempt(6), retry=retry_if_exception_type((OpenAIError, Exception, ValueError)))` (`llm.py:354-360`) — `TokenLimitExceeded` yorumda hariç tutulduğu belirtilir.
   - Neden değerli: Hem adım hem token bütçesi ayrı tavan; biri diğerini kurtaramaz. Ofis'te "sert bütçe" iki eksende uygulanmalı.

6. **Araç zaman aşımı varsayılanları (`app/tool/bash.py:24,82`, `app/sandbox/core/terminal.py:257`, `app/llm.py:648`):**
   - Bash: `_timeout: float = 120.0`; `async with asyncio.timeout(self._timeout):`; aşımda "must be restarted" mesajı (`bash.py:82-97`).
   - Terminal: `default_timeout: int = 60`.
   - LLM çağrısı: `timeout: int = 300` saniye (`llm.py:648`).
   - Neden değerli: Katman başına farklı tavan (komut 120 s, LLM 300 s) gerçekçi; tek global timeout yanlış katmanı keser.

## 3. Hasat Kimlikleri
- `R76-001`..`R76-006` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-119` (`plan-state-machine`)
