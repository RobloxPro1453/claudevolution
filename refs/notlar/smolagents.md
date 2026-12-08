# R77 İnceleme Notu: `smolagents`

- **Kaynak:** `refs/yenirefs/smolagents` (134 dosya; `src/smolagents/` çekirdek + `tests/` + `examples/`)
- **Lisans:** `Apache-2.0` (`LICENSE:1-201`; dosya başlıkları `Copyright 2024 HuggingFace Inc.` — ör. `agent_types.py:2`) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/autonomy` için tek yerde toplanmış ajan bütçesi: `max_steps`, `planning_interval`, `final_answer_checks`, `step_callbacks`, `managed_agents`; `core/bench` için AST tabanlı sıfır-LLM araç doğrulama kapısı.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/smolagents/agents.py` | 1627 | `MultiStepAgent`: `max_steps=20`, `_run_stream()`, `_handle_max_steps_reached()`, `_validate_final_answer()`, planning adımı | **kullan (Apache-2.0)** |
| `src/smolagents/memory.py` | 260 | `ActionStep`/`PlanningStep`/`TaskStep`; `summary_mode` ile bağlam dışı bırakma; hata sonrası "tekrar etme" ipucu | **kullan (Apache-2.0)** |
| `src/smolagents/monitoring.py` | 229 | `TokenUsage`, `Timing`, `Monitor.update_metrics()`, `LogLevel` | **kullan (Apache-2.0)** |
| `src/smolagents/tool_validation.py` | 228 | `MethodChecker(ast.NodeVisitor)`: tanımsız ad, yerel import, yasak modül denetimi | **kullan (Apache-2.0)** |
| `src/smolagents/agents.py` (serialization bölümü) | 944–1055 | `to_dict`/`from_dict`/`save`/`from_folder`, `managed_agents` klasörü | **desen** |
| `src/smolagents/models.py` | 2057 | Sağlayıcı modelleri, `ChatMessage`, streaming | **desen (yalnız sözleşme)** |
| `src/smolagents/tools.py`, `default_tools.py` | 1206 / 586 | `Tool`, `FinalAnswerTool`, `PythonInterpreterTool` | **desen** |
| `src/smolagents/local_python_executor.py` | 1584 | Kum havuzlu Python yürütücü | **atla (güvenlik bağımlı)** |
| `tests/test_final_answer.py` | 45 | `FinalAnswerTool` tür dönüşümü ve `_AGENT_TYPE_MAPPING` testi | **test** |

*(Kural: Önemli tüm dizinler/dosyalar tabloda gerekçesiyle yer almalı; sessiz atlama yok.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Adım tavanı ve tavanda zorunlu final cevap (`agents.py:542-613,627-639`):**
   - `while not returned_final_answer and self.step_number <= max_steps:` (`:547`); `max_steps: int = 20` varsayılanı (`:300`).
   - Tavan dolunca `_handle_max_steps_reached(task)` → `provide_final_answer(task)` + `error=AgentMaxStepsError("Reached max steps.", ...)` (`:627-639`).
   - `RunResult.state` `"max_steps_error"` olur; adımlardan biri `token_usage=None` ise toplam `token_usage=None` (`:508-528`).
   - Neden değerli: "Sessizce kes" yerine son bir cevap üretir ve sonucu açıkça hata olarak etiketler; ofis raporlamasında başarı/başarısızlık ayrımı net kalır.

2. **Planlama aralığı ve kalan adım enjeksiyonu (`agents.py:551-569,683-715`):**
   - Koşul: `self.step_number == 1 or (self.step_number - 1) % self.planning_interval == 0` (`:552-554`).
   - Güncelleme isteminde `"remaining_steps": (self.max_steps - step)` (`:709`).
   - İlk plan `stop_sequences=["<end_plan>"]` ile kesilir (`:662,674`).
   - Neden değerli: Model, kalan bütçesini bilerek plan yapar; sabit aralık, her adımda planlama maliyetini önler.

3. **Final cevap doğrulama + adım kancaları (`agents.py:591-594,615-625,416-436`):**
   - `final_answer_checks` listesi kabulden önce sırayla çalışır: `assert check_function(final_answer, self.memory, agent=self)`; hata `AgentError(f"Check {name} failed with error: {e}")` (`:615-620`).
   - `step_callbacks` listesi → `ActionStep` için kaydedilir; sözlük → sınıf başına kayıt (`:416-432`).
   - Varsayılan olarak `self.monitor.update_metrics` hem `ActionStep` hem `PlanningStep` için kayıtlıdır (`:435-436`).
   - Neden değerli: "Cevap kabul kapısı" ile "gözlem kancası" aynı arayüzde; ofis `yetenekler/` doğrulama kapısına doğrudan desen.

4. **`managed_agents` kaydı ve araç olarak sunumu (`agents.py:369-380,404-414,492-494`):**
   - `assert all(agent.name and agent.description for agent in managed_agents)`; `self.managed_agents = {agent.name: agent for agent in managed_agents}` (`:373-376`).
   - Ad çakışması: `tool_and_managed_agent_names += [agent.name for agent in managed_agents]` (`:406-407`).
   - Kod yürütücüye `self.python_executor.send_tools({**self.tools, **self.managed_agents})` (`:494`).
   - Neden değerli: Alt ajanlar araçla aynı isim alanında; çakışma erkenden yakalanır. Ofis'in çoklu-motor kayıt defteri için sade bir model.

5. **Bellek özetleme ve hata sonrası strateji ipucu (`memory.py:92-150,174-183`):**
   - `ActionStep.to_messages(summary_mode=True)` model çıktısını atlar (`:94-97`); `PlanningStep.to_messages(summary_mode=True)` boş liste döndürür (`:174-176`).
   - Hata varsa: `"Error:\n" + str(self.error) + "\nNow let's retry: take care not to repeat previous errors! If you have retried several times, try a completely different approach.\n"` (`:138-143`).
   - Neden değerli: Özet modunda sistem promptu ve eski planlar dışarıda kalır; bağlam şişmeden yeniden plan yapılır.

6. **AST tabanlı sıfır-LLM araç doğrulama (`tool_validation.py:11-30`, `agents.py:404-414`):**
   - `_BUILTIN_NAMES = set(vars(builtins))` (`:8`); `MethodChecker(ast.NodeVisitor)` yalnız tanımlı adları, sınıf özniteliklerini ve beyaz listedeki modülleri kabul eder.
   - `visit_Import`/`visit_ImportFrom` yerel importları kaydeder; `errors` listesiyle raporlar (`:38-47`).
   - Neden değerli: Araç kodu çalıştırılmadan önce yapısal denetim; ağ/LLM maliyeti sıfır. Ofis `yetenekler/` indekslemesinde aynı kapı kullanılmalı.

## 3. Hasat Kimlikleri
- `R77-001`..`R77-006` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-120` (`bounded-agent-loop`)
