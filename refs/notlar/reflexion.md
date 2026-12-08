# R71 İnceleme Notu: `reflexion`

- **Kaynak:** `refs/yenirefs/reflexion` (434 dosya — Python; `programming_runs/`, `hotpotqa_runs/`, `alfworld_runs/`, `webshop_runs/`)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2023 Noah Shinn) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/fleet` ve `yetenekler/` için "başarısız denemeden ders çıkar → belleğe ekle → sonraki denemede enjekte et" döngüsü ve bağlamı şişirmeyen deterministik scratchpad kısaltma (1.600 token).

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `programming_runs/reflexion.py` | 101 | `run_reflexion`: dış `pass_at_k` döngüsü, iç `max_iters` yansıma döngüsü, erken çıkış | **kullan (MIT)** |
| `programming_runs/simple.py` | 45 | `run_simple`: yansımasız taban çizgi (aynı executor/skor) | **kullan (MIT)** |
| `programming_runs/generators/generator_utils.py` | 208 | Reflexion prompt kurulumu (chat + completion), `generic_generate_self_reflection`, iç test üretimi | **kullan (MIT)** |
| `programming_runs/utils.py` | 74 | `enumerate_resume` (JSONL'den kaldığı yerden), `write_jsonl(append=True)`, `resume_success_count` | **kullan (MIT)** |
| `hotpotqa_runs/agents.py` | 393 | `format_reflections`, `format_last_attempt`, `truncate_scratchpad(n_tokens=1600)` | **kullan (MIT)** |
| `hotpotqa_runs/react.py` | 172 | ReAct ajanı: `_format_scratchpad()` 1.600 token sınırı, yansıma prompt'u | **kullan (MIT)** |
| `programming_runs/executors/*` | — | Test koşumu (py/rs/leet) | **desen** (altyapı) |
| `alfworld_runs/`, `webshop_runs/` | — | Diğer alan ortamları | **atla** (bu turda incelenmedi) |
| `figures/`, `human-eval/`, `root/` logları | — | Görsel, veri, deney logları | **atla** (veri) |

*(Kural: 434 dosya; yansıma döngüsü ve bağlam kısaltmadan örneklendi. Okunmayan alan: `alfworld_runs/`, `webshop_runs/`, executor'lar, `lazzzy/`.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **İki katmanlı döngü: `pass_at_k` × `max_iters` (`reflexion.py:26-91`):**
   - Dış döngü `while cur_pass < pass_at_k and not is_solved` (33); her turda iç testler üretilir (`gen.internal_tests(item["prompt"], model, 1)`, 37) ve ilk uygulama `gen.func_impl(..., "simple")` ile yazılır (40).
   - İlk deneme geçerse gerçek testlerle `exe.evaluate(..., timeout=10)` doğrulanır ve **erken çıkılır** (47-52).
   - İç döngü `while cur_iter < max_iters`: `gen.self_reflection(cur_func_impl, cur_feedback, model)` → yansıma; sonra `strategy="reflexion"` ile yeni uygulama (57-71).
   - Son iç turda (`cur_iter == max_iters - 1`) geçmese bile gerçek testler denenir (81-88).
   - Neden değerli: "Kaç kez baştan dene" (pass@k) ile "her denemede kaç kez kendini düzelt" (max_iters) ayrı bütçeler; `ofis/` ajan döngüsünde bu iki eksen karıştırılmamalı.

2. **Yansıma enjeksiyonu — chat ve completion biçimleri (`generator_utils.py:32-87, 148-186`):**
   - Chat `reflexion` yolu 6 mesajlık diziyi kurar: system talimat + few-shot, asistan `prev_func_impl`, kullanıcı "unit test results from previous impl", asistan `self_reflection`, kullanıcı "[improved impl]" (38-63).
   - Completion yolu tek prompt'a sıkıştırır: `prev_func_impl` + `unit tests: feedback` + `hint: self_reflection` + `# improved implementation` (81).
   - `generic_generate_self_reflection(func, feedback, model, ...)`: chat'te system + `[function impl]` + `[unit test results]` + `[self-reflection]:`; completion'da `... Explanation:` (157-186).
   - Neden değerli: Aynı "yansıma" içeriği iki farklı taşıyıcıya (mesaj listesi / tek metin) güvenle yerleştirilir; Codex/Claude/OpenCode adaptörlerinde de bu ikili gerekir.

3. **1.600-token scratchpad kısaltma — en büyük gözlemi buda (`hotpotqa_runs/agents.py:351-371`, `react.py:149-156`):**
   - `truncate_scratchpad(scratchpad: str, n_tokens: int = 1600, tokenizer=gpt2_enc)`: satırları böler, `Observation` ile başlayanları token uzunluğuna göre sıralar; toplam > `n_tokens` iken **en büyük gözlemi** `"Observation: [truncated wikipedia excerpt]"` ile değiştirir (363-371).
   - ReAct varyantı `_format_scratchpad()` aynı eşiği (`1600`) kullanır, en büyük satırı `line.split(':')[0] + ': ...'` yapar (151-155).
   - `format_last_attempt()` bu kısaltılmış metni önceki deneme başlığı altına koyar (358-361).
   - Neden değerli: Bağlamı şişirmeden "önceki turun özeti" verir; LLM çağrısı yok, deterministik. `ofis/` `condenser` için doğrudan desen.

4. **Yansıma belleği biçimi (`agents.py:351-356`):**
   - `format_reflections(reflections, header=REFLECTION_HEADER)`: boşsa `''`; değilse `header + 'Reflections:\n- ' + '\n- '.join(r.strip() ...)`.
   - `ReAct.prompt_reflection()` → `format_step(self.reflect_llm(self._build_reflection_prompt()))`; `_build_agent_prompt()` yansımaları `format_reflections(self.reflections)` ile enjekte eder (`react.py:130-147`).
   - Neden değerli: Bellek "serbest metin yığını" değil, madde işaretli, kesilebilir bir blok; her turda büyümesi `format_last_attempt` + kısaltma ile sınırlanır.

5. **JSONL ile kaldığı yerden devam (`programming_runs/utils.py:48-73`, `reflexion.py:93-98`):**
   - `enumerate_resume(dataset, results_path)`: dosya varsa satır sayısını sayar ve `i < count` olanları atlar (51-65).
   - `resume_success_count(dataset)` daha önce `is_solved` olanları sayar (68-73); `run_reflexion` her öğe sonunda `write_jsonl(log_path, [item], append=True)` yazar (98).
   - Neden değerli: Uzun koşu çökerse baştan başlamaz; `ofis/` bench'inde `--resume` davranışı için minimum desen.

6. **Test üretimi ve gerçek test doğrulaması ayrımı (`reflexion.py:37-49, 75-88`):**
   - İç testler LLM ile üretilir (`gen.internal_tests(..., 1)`) ve yalnız hızlı geri bildirim içindir; nihai karar `exe.evaluate(item["entry_point"], cur_func_impl, item["test"], timeout=10)` ile **gerçek** testlere bırakılır (48-49).
   - `simple.py` taban çizgisi aynı executor'ı `timeout = 20 if is_leetcode else 10` ile kullanır (34).
   - Neden değerli: Ajanın kendi ürettiği testlerle "başardım" demesi engellenir; iç test sadece yönlendirme sinyali.

## 3. Hasat Kimlikleri
- `R71-001`..`R71-005` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-111` (`reflection-memory-loop`), `BA-114` (`scratchpad-truncation`)
