# R75 İnceleme Notu: `ReWOO`

- **Kaynak:** `refs/yenirefs/ReWOO` (74 dosya; `algos/`, `nodes/`, `prompts/`, `utils/`, `alpaca/`)
- **Lisans:** `MIT` (`LICENSE:1-21`, `Copyright (c) 2023` — sahip adı boş) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/orchestrate` için "önce planla, sonra araçları çalıştır, en sonda tek seferde çöz" maliyet ayrıştırması: planlama/çözme tokenı ile araç çağrısı maliyetini ayrı sayaçlarda tutar; `#E` değişkenli plan grameri deterministik yürütmeye izin verir.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `algos/PWS.py` | 142 | `PWS`: Planner→Worker→Solver zinciri, `token_cost`/`tool_cost`/`total_cost`, `wall_time`, `steps` | **kullan (MIT)** |
| `nodes/Planner.py` | 39 | `Planner`: araç açıklamalarından sistem istemi üretir, `Plan:` satırları ister | **kullan (MIT)** |
| `nodes/LLMNode.py` | 74 | `LLMNode.call_llm`: completion / chat / llama-lora üç arka uç; token tahmini `len(...)/4` | **kullan (MIT)** |
| `nodes/Worker.py` | 188 | `WORKER_REGISTRY`, Google/Wikipedia/Wolfram/Calculator/LLM worker'ları ve `description` sözleşmesi | **kullan (MIT)** |
| `nodes/NodeCofig.py` | 7 | `OPENAI_CONFIG = {temperature: 0.5, max_tokens: 256, top_p: 1, ...}` | **kullan (MIT)** |
| `utils/util.py` | 43 | `get_token_unit_price()`: model başına birim fiyat; `LLAMA_WEIGHTS` ücretsiz | **kullan (MIT)** |
| `prompts/planner.py`, `prompts/solver.py` | 7 / 5 | `DEFAULT_PREFIX`, `RESOURCE_RELUCTANT_SUFFIX`, `TOOL_RELUCTANT_SUFFIX` | **kullan (MIT)** |
| `algos/react.py`, `algos/notool.py` | 158 / 50 | Karşılaştırma taban çizgileri (ReAct, CoT/IO) | **test (ablasyon)** |
| `alpaca/*` | 110–194 | LoRA eğitim/çıkarım yardımcıları | **atla (eğitim hattı)** |

*(Kural: Önemli tüm dizinler/dosyalar tabloda gerekçesiyle yer almalı; sessiz atlama yok.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Plan/Worker/Solver maliyet ayrıştırması (`algos/PWS.py:29-72`):**
   - Exact: `PWS.run(input)`; sonuç sözlüğünde `wall_time`, `steps = len(self.plans) + 1`, `total_tokens`, `token_cost`, `tool_cost`, `total_cost`.
   - `token_cost = planner_token_unit_price*(prompt+completion) + solver_... + tool_token_unit_price*(LLM_token + Calculator_token)` (`:66-68`); `tool_cost = tool_counter["Google"] * self.google_unit_price`, `google_unit_price = 0.01` (`:26,69`).
   - Token sayacı: LLM aracı için `len(tool_input + evidence)//4` (`:110-111`), Calculator için istem şablonu + girdi + çıktı `//4` (`:113-116`).
   - Neden değerli: Ofis'te "hangi aşama pahalı" sorusunu LLM'e sormadan yanıtlar; planlayıcı ve çözücü için farklı model kullanıldığında gerçek tasarruf ölçülebilir.

2. **`#E` değişkenli plan grameri ve deterministik yürütme (`algos/PWS.py:74-118`, `nodes/Planner.py:34-39`):**
   - Planlar yalnız `line.startswith("Plan:")` satırlarından toplanır (`:76-79`).
   - Kanıt satırı `#E1 = Tool[input]`; `_parse_planner_evidences` `line[1] == "E" and line[2].isdigit()` ile ayrıştırır; 3 karakterden uzun anahtar → `"No evidence found"` (`:81-91`).
   - `_get_worker_evidences`: `re.findall(r"#E\d+", tool_input)` ile önceki kanıtları `[değer]` olarak yerine koyar (`:102-104`); bilinmeyen araç → `"No evidence found"` (`:117-118`).
   - Neden değerli: LLM'in ürettiği plan, çalıştırma sırasında LLM'e tekrar sorulmadan yorumlanır; `core/orchestrate` için düşük maliyetli, denetlenebilir yürütme şeması.

3. **Kaynak tutumluluğu istem varyantları (`prompts/planner.py:4-7`, `prompts/solver.py:5`):**
   - `RESOURCE_RELUCTANT_SUFFIX = "Begin! Make as few plans as possible if it can solve the problem. Each Plan should be followed by only one #E."`
   - `TOOL_RELUCTANT_SUFFIX` çözücüde "doğrudan yanıtla" talimatı verir.
   - Neden değerli: Aynı kod yoluyla "az araç kullan" ablasyonu; maliyet/kalite dengesini ölçmek için ek altyapı gerektirmez.

4. **Çok arka uçlu düğüm + kaba token tahmini (`nodes/LLMNode.py:32-74`, `nodes/NodeCofig.py:1-7`):**
   - `if self.model_name in OPENAI_COMPLETION_MODELS` → `openai.Completion.create`; `in OPENAI_CHAT_MODELS` → `ChatCompletion.create`; `in LLAMA_WEIGHTS` → `self.al.lora_generate`; aksi halde `ValueError("Model not supported")`.
   - Llama dalında `prompt_tokens = len(prompt)/4`, `completion_tokens = len(output)/4` (`:69-70`).
   - Sabitler: `temperature=0.5`, `max_tokens=256`, `top_p=1`, ceza yok (`NodeCofig.py:1-7`).
   - Neden değerli: Sağlayıcı API'si token döndürmezse bile maliyet tahmini üretir; ofis adaptörlerinde "usage yoksa len/4" yedek yolu olarak kullanılabilir.

5. **Paradigma ablasyon koşucusu (`run_eval.py:6-98`):**
   - `--method choices=['direct','cot','react','rewoo']`, `--sample_size default=10`, `--seed default=2024` (`:7-21,45-48`).
   - `save_data()` her veri kümesi için `preds, em, f1, acc, wall_time, total_tokens, steps, tool_cost, token_cost, total_cost` sütunlarını CSV'ye yazar (`:70-82`).
   - Neden değerli: Tek komutla dört yöntemi aynı örneklem/seed üzerinde karşılaştırır; `core/bench` için adil ablasyon deseni.

## 3. Hasat Kimlikleri
- `R75-001`..`R75-005` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-118` (`plan-and-execute-cost-budget`)
