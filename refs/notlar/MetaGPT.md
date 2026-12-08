# R80 İnceleme Notu: `MetaGPT`

- **Kaynak:** `refs/yenirefs/MetaGPT` (1.245 dosya)
- **Lisans:** `MIT` (`LICENSE:1-21`, `Copyright (c) 2024 Chenglin Wu`) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** Çok-ajanlı "yazılım şirketi" SOP'si; bağımlılık graflı `Plan`/`Task` ilerletme, tek-görev revizyon protokolü, artımlı maliyet sayacı ve bozuk LLM çıktısını yerinde onaran deterministik ayrıştırıcı katmanı. `ofis/` görev grafı ve `core/metrics/` token/maliyet muhasebesi için doğrudan desen kaynağı.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `metagpt/schema.py` | 976 | `Task`, `TaskResult`, `Plan` (topolojik sıralama, önek-birleşimi, bağımlılık sıfırlama), `MessageQueue` | **kullan (MIT)** |
| `metagpt/strategy/planner.py` | 192 | `Planner.update_plan()` plan onay döngüsü, `process_task_result()` üç-dallı inceleme kapısı, `confirm_task()`, `get_plan_status()` | **kullan (MIT)** |
| `metagpt/actions/di/write_plan.py` | 88 | Plan prompt'u + `update_plan_from_rsp()` tek/çok görev ayrımı + `precheck_update_plan_from_rsp()` kuru çalıştırma | **kullan (MIT)** |
| `metagpt/roles/role.py` | 592 | `RoleReactMode` (REACT/BY_ORDER/PLAN_AND_ACT), `_set_state`, `_think`, `_react` `max_react_loop` tavanı, `_observe` haber-tekrarsız filtre | **kullan (MIT)** |
| `metagpt/team.py` | 138 | `Team.run()` tur döngüsü, `_check_balance()` → `NoMoneyException`, `serialize`/`deserialize` | **kullan (MIT)** |
| `metagpt/utils/cost_manager.py` | 149 | `CostManager.update_cost()` model-fiyatlı artımlı maliyet; `TokenCostManager`, `FireworksCostManager` (model boyutu → fiyat kademesi) | **kullan (MIT)** |
| `metagpt/utils/repair_llm_raw_output.py` | 398 | `repair_invalid_json()` konum-tabanlı JSON onarımı, `repair_stop_after_attempt` (3 deneme), `retry_parse_json_text` | **kullan (MIT)** |
| `metagpt/utils/common.py` | 1.243 | `CodeParser.parse_blocks/parse_code/parse_str` (`##` blok + ``` çit ayrıştırma, eşleşmezse ham metin döndürme) | **kullan (MIT)** |
| `metagpt/strategy/tot.py` + `tot_schema.py` | 277 + 30 | Ağaç-arama (BFS/DFS/MCTS) çözücü ve `ThoughtSolverConfig` sert bütçe sabitleri | **desen** (ToT `eval()` kullanır, güvensiz) |
| `metagpt/strategy/{search_space,solver,thinking_command}.py` | — | Arama uzayı komutları, çözücü sarmalayıcı | **atla** (bu turda açılmadı) |
| `metagpt/environment/`, `metagpt/memory/` | 247 + 112 | Env mesaj yönlendirme, kısa/uzun dönem hafıza | **atla (kısmi)** — yalnız envanter başlığı okundu, ayrıntı doğrulanamadı |
| `metagpt/provider/`, `metagpt/rag/`, `metagpt/document_store/`, `metagpt/exp_pool/` | — | LLM sağlayıcıları, RAG, doküman deposu, deney havuzu | **atla (kapsam dışı)** — bu turun odağı SOP/planlama değil |
| `metagpt/actions/*_review.py` (5 dosya) | — | PRD/API/kod inceleme eylemleri | **desen** — açılmadı, `doğrulanamadı` |
| `examples/`, `tests/`, `docs/` | — | Örnek/bench/doküman | **atla** |

*(Kapsam notu: 1.245 dosyanın tamamı okunmadı — yönerge gereği büyük depoda çekirdek SOP/planlama + maliyet + çıktı-onarım alanlarından örneklendi. `rag/`, `provider/`, `document_store/` alanları bu turda `doğrulanamadı`.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Bağımlılık Graflı `Plan` + Topolojik Sıralama (`schema.py:457-522`, `schema.py:640-651`):**
   - `Task.dependent_task_ids: list[str]` (`schema.py:459`), `Plan._topological_sort()` (`schema.py:505-522`) DFS tabanlı `visit()` ile önkoşulları önce üretir.
   - `_update_current_task()` her sıralamadan sonra ilk `not task.is_finished` görevi `current_task_id` yapar (`schema.py:645-650`).
   - `ofis/` görev grafı için: "sıradaki görev" daima türetilir, elle işaretlenmez → ilerleme kayması olmaz.

2. **Bağımlılık Sıfırlama Çağlayanı (`schema.py:569-610`):**
   - `reset_task(task_id)` görevi `reset()` eder ve **onu bekleyen tüm görevleri özyinelemeli** sıfırlar (`schema.py:580-583`); `_replace_task()` de aynı çağlayanı tetikler (`schema.py:605-608`).
   - Kodda açık `FIXME`: döngüsel graf → sonsuz özyineleme (`schema.py:582`). **Uyarlarken ziyaret-kümesi zorunlu.**
   - Değer: "bozulan alt görev → üstündeki her şey yeniden çalışır" kuralı, `claudevolution`'ın yeniden deneme bütçesini doğru kapsama daraltır.

3. **Önek-Birleşimli Plan Güncellemesi (`schema.py:524-567`):**
   - LLM'in ürettiği yeni görev listesi, mevcut planla **ortak önek** (`task_id` **ve** `instruction` eşitliği) kadar korunur, kalanı eklenir (`schema.py:552-561`).
   - Değer: plan yeniden üretiminde tamamlanmış iş kaybolmaz; sadece kuyruk değişir. Bağlam şişmesini önler.

4. **Tek-Görev Revizyon Protokolü (`write_plan.py:54-88`, `planner.py:77-98`):**
   - `update_plan_from_rsp()`: dönen listede **1 görev** varsa veya `tasks[0].dependent_task_ids` doluysa "bu tam plan değil, tek görev yaması" kabul edilir → `replace_task`/`append_task` (`write_plan.py:58-75`); aksi halde `add_tasks` (`write_plan.py:79`).
   - `precheck_update_plan_from_rsp()` planı `deepcopy` üzerinde uygular, hata varsa **gerçek planı bozmadan** `(False, error)` döner (`write_plan.py:82-88`).
   - `Planner.update_plan(max_tasks=3, max_retries=3)`: geçersiz çıktıda hata mesajı çalışma hafızasına eklenip yeniden üretilir; `max_retries` bitince döngü kırılır (`planner.py:77-98`).
   - Değer: LLM'in "planı komple yeniden yaz" eğilimini deterministik olarak sınırlar; `ofis/` plan yamalarında token israfını keser.

5. **Üç-Dallı Görev Sonucu Kapısı (`planner.py:102-153`):**
   - `process_task_result()`: `task_result_confirmed` → `confirm_task()`; `"redo" in review` → görev onaylanmaz, aynı görev yeniden (`planner.py:110-113`); aksi halde `update_plan()` ile plan revize (`planner.py:116-117`).
   - `auto_run` modunda onay yalnız `task_result.is_success` ile verilir (`planner.py:140-141`) — yani **insan yoksa kod çalışması zorunlu şart**.
   - `confirm_task()`: `ReviewConst.CONTINUE_WORDS[0] in review.lower() and review.lower() not in CONTINUE_WORDS[0]` → "confirm + ek talimat" durumunu yakalar (`planner.py:148-153`).
   - Değer: "tamam / yeniden yap / planı değiştir" üçlüsü, `ofis/` doğrulama kapısı (`core/autonomy/gates.js`) için hazır durum makinesi.

6. **ReAct Döngü Tavanı ve Durdurma Durumu (`role.py:106-113`, `role.py:302-379`, `role.py:454-470`):**
   - `state: int = -1` → `-1` **başlangıç ve bitiş** durumu; `todo=None` (`role.py:106`).
   - `max_react_loop: int = 1`; `_set_react_mode("react", max_react_loop=N)` ile ayarlanır, docstring'de açıkça "ajanın sonsuza kadar tepki vermesini engeller" (`role.py:273-275`).
   - `_react()`: `while actions_taken < self.rc.max_react_loop` (`role.py:461`) → döngü **sayaca** bağlı, süreye değil.
   - `_think()` `next_state` çıktısını doğrular: `not next_state.isdigit() and next_state != "-1"` veya aralık dışıysa `-1`'e zorlar (`role.py:371-378`).
   - Değer: bozuk model çıktısının döngüyü kilitlemesini engelleyen "geçersiz → bitir" politikası.

7. **Haber-Tekrarsız `_observe` (`role.py:399-427`):**
   - `news = msg_buffer.pop_all()`; sonra `n not in old_messages` ve `n.cause_by in watch or self.name in n.send_to` filtresi (`role.py:406-412`).
   - `latest_observed_msg` kaydedilir (`role.py:419`); `recovered` durumda `memory.find_news(observed=[...], k=10)` ile yalnız son 10 haber taranır (`role.py:403-404`).
   - Değer: aynı mesajın iki kez işlenmesini (dolayısıyla çift maliyet) engeller.

8. **Artımlı Maliyet Sayacı ve Bütçe Kesme (`cost_manager.py:25-91`, `team.py:98-100`):**
   - `CostManager`: `total_prompt_tokens`, `total_completion_tokens`, `max_budget: float = 10.0`, `token_costs: dict[str, dict[str, float]] = TOKEN_COSTS` (`cost_manager.py:28-33`).
   - Fiyat formülü: `(prompt_tokens * token_costs[model]["prompt"] + completion_tokens * token_costs[model]["completion"]) / 1000` (`cost_manager.py:52-55`). Bilinmeyen model → **uyarı ver, token say ama maliyet ekleme** (`cost_manager.py:48-50`).
   - `Team._check_balance()`: `total_cost >= max_budget` → `NoMoneyException` (`team.py:98-100`).
   - `FireworksCostManager.model_grade_token_costs()`: model adından `-(\d+\.?\d*)b` ile boyut çıkarır; `0 < size <= 16` → "16" kademesi, `16 < size <= 80` → "80", aksi "−1" (`cost_manager.py:112-128`). Bölme 1.000.000 (milyon-token fiyatı).
   - Değer: `core/metrics/usage.js` için "modele göre fiyat + bilinmeyen modelde sessizce 0 yazma" kuralı.

9. **Bozuk LLM JSON'unu Konumla Onarma (`repair_llm_raw_output.py:184-242`, `:283-303`):**
   - `repair_invalid_json()`: hata metninden `line (\d+) column (\d+)` regex'iyle konum çıkarır (`:191-196`); o satırı 8 kurala göre yamar — `],` → `]`; `},` (sondaysa) → `}`; `"""`/`'''` → `"`; kaçışsız tırnak → `\` ekleme; eksik `,` → ekleme (`:204-236`).
   - `repair_stop_after_attempt`: `Config.default().repair_llm_output` **False ise `stop_after_attempt(0)`** → hiç denemez (`:283-284`). Yani onarım **bayrakla kapatılabilir**.
   - Docstring uyarısı: iki katmanlı yeniden deneme → `3*3` denemeye kadar çıkabilir (`:296-300`).
   - Değer: `core/lib/` içinde sıfır-bağımlılık onarım modülü; `bad JSON` yüzünden tur kaybetmeyi önler.

10. **Çit-Farkındalıklı Kod Ayrıştırıcı (`common.py:250-302`):**
    - `parse_blocks()` metni `##` ile böler, başlık/gövde sözlüğü kurar (`:262-280`).
    - `parse_code()` regex ```` ```{lang}.*?\s+(.*?)\n``` ```` (`:286`); **eşleşmezse `return text`** — ham metni kod kabul eder (`:291-294`).
    - `parse_str()` `split("=")[-1]` + tırnak soyma (`:298-302`).
    - Değer: "çit yoksa tüm çıktıyı al" geri-düşüşü, katı ayrıştırıcıların ajanı kilitlemesini önler.

11. **ToT Sert Arama Bütçesi (`tot_schema.py:23-30`):**
    - `max_steps: int = 3`, `n_generate_sample: int = 5` (düğüm başına), `n_select_sample: int = 3` (yol başına), `n_solution_sample: int = 5` (yalnız DFS). `Strategy` = BFS/DFS/MCTS, `MethodSelect` = sample/greedy.
    - `tot.py:67-69`'da geliştirici notu: `n_generate_sample` sınırı **uygulanmıyor** (yorum satırı) — üretimde açık; uyarlarken kapalı tutulmalı.
    - Değer: `ofis/` çoklu-hipotez aramasında sabit üst sınır (patlama koruması).

12. **Tur Döngüsü ve Boşta-Kırılma (`team.py:122-138`):**
    - `while n_round > 0`: `env.is_idle` → `break` (`:128-131`); her turda `_check_balance()` (`:133`); `n_round -= 1`.
    - `serialize_decorator` ile her `run()` sonrası `team.json`'a otomatik kayıt (`:59-65`, `:122`).
    - Değer: sonsuz döngüye karşı **üç bağımsız fren** (tur sayısı, boşta, bütçe) — `core/autonomy/cycle.js` için birebir desen.

## 3. Hasat Kimlikleri
- `R80-001`..`R80-011` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-125` (`plan-dependency-graph`)
