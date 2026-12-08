# R64 İnceleme Notu: `tau-bench`

- **Kaynak:** `refs/yenirefs/tau-bench` (113 dosya — Python 3, `setup.py` paketi; iki alan: `retail` ve `airline`)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2024 Sierra) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/bench/` için durum-tabanlı (dize değil, veritabanı hash'i) doğrulama, `pass^k` çok-deneme ölçümü ve LLM kullanıcı-simülatörü sözleşmesi; "ajan kendi kendine 'bitti' diyemeden" biten görev tanımı.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `tau_bench/run.py` | 203 | Deneme döngüsü, görev başına izole env, JSON checkpoint, `pass^k` hesabı | **kullan (MIT)** |
| `tau_bench/envs/base.py` | 164 | `Env` sözleşmesi: `step/reset`, `to_hashable`, `consistent_hash`, `calculate_reward` | **kullan (MIT)** |
| `tau_bench/envs/user.py` | 353 | `Human` / `LLM` / `ReAct` kullanıcı simülatörleri, `###STOP###` protokolü | **kullan (MIT)** |
| `tau_bench/envs/retail/env.py` | 41 | `MockRetailDomainEnv`, `terminate_tools = ["transfer_to_human_agents"]` | **kullan (MIT)** |
| `tau_bench/agents/tool_calling_agent.py` | 93 | Native tool-calling ajanı, `max_num_steps: int = 30` | **kullan (MIT)** |
| `tau_bench/types.py` | 90 | `Action/Task/EnvResponse/RewardResult/RunConfig` pydantic şemaları | **kullan (MIT)** |
| `tau_bench/envs/tool.py` | 9 | `Tool` ABC: `invoke()` + `get_info()` | **kullan (MIT)** |
| `tau_bench/envs/*/tools/*.py` | — | 11+13 alan aracı (rezervasyon, iade, ürün vb.) | **desen** (alan mantığı taşınmaz) |
| `tau_bench/envs/airline/data/*.json` | — | Sentetik uçuş/rezervasyon/kullanıcı verisi | **atla** (veri) |
| `historic..._trajectories/`, `few_shot_data/` | — | Hazır izler ve few-shot gösterimleri | **atla** (veri) |

*(Kural: önemli dizinlerin hepsi gerekçesiyle listelendi.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **`pass^k` kombinatoryal tahmincisi (`tau_bench/run.py:180-203`):**
   - Exact fonksiyon: `display_metrics(results: List[EnvRunResult])`
   - Exact eşik: `is_successful(reward)` → `(1 - 1e-6) <= reward <= (1 + 1e-6)`
   - Formül: her görev için `c` = başarılı deneme sayısı; `pass_hat_k = comb(c, k) / comb(num_trials, k)`, sonra görevler üzerinden ortalama (`run.py:194-199`). `num_trials = len(set(r.trial for r in results))`.
   - Neden değerli: Akıllı Ofis bench'i tek koşu yerine `k` tekrarlı ölçüm ister; bu formül "en az k kez tutarlı başarı" olasılığını yansız tahmin eder. `core/bench/stats.js` içine bağımlılıksız `comb` ile taşınabilir.

2. **Durum-tabanlı ödül: eylem listesi değil, veritabanı hash'i (`tau_bench/envs/base.py:27-41, 121-164`):**
   - `to_hashable()` sözlükleri sıralı `(key, value)` demetine, listeleri demete, kümeleri sıralı demete çevirir; `consistent_hash()` bunun `sha256` hex'ini alır.
   - `calculate_reward()` önce ajanın bıraktığı `data`'nın hash'ini alır, sonra veriyi sıfırlar ve **altın eylem dizisini kendisi uygulayarak** `gt_data_hash` üretir (`base.py:133-137`). `r_actions = (data_hash == gt_data_hash)`.
   - Çıktı kontrolü ayrı: her `output`, ajanın `respond` içeriğinde (küçük harfe çevrilip virgüller silinerek) alt-dize olarak aranır; biri yoksa ödül 0 (`base.py:144-162`).
   - Neden değerli: LLM-as-judge'a sapmadan, deterministik ve 0-token doğrulama. Aynı desen `ofis/` "dosya son durumu" kapılarında (ör. üretilen `package.json`, göç dosyası) kullanılabilir.

3. **LLM kullanıcı simülatörü ve `###STOP###` sözleşmesi (`tau_bench/envs/user.py:37-85`):**
   - `LLMUserSimulationEnv.build_system_prompt()` 7 kural içerir: tek satırlık yanıt, bilgiyi damla damla verme, **uydurmama**, hedef sağlanınca tek başına `'###STOP###'` üretme, talimatı birebir tekrarlamama (`user.py:61-68`).
   - `reset()` konuşmayı "Hi! How can I help you today?" ile açar ve ilk kullanıcı mesajını üretir (`user.py:70-78`); `step(content)` ajan mesajını ekleyip sıradaki kullanıcı mesajını döndürür (`user.py:80-82`).
   - `Env.step()` yalnızca `RESPOND_ACTION_NAME` dalında `done = "###STOP###" in observation` yapar (`envs/base.py:96-99`) — yani bitişi kullanıcı belirler.
   - Neden değerli: `ofis/` çok-turlu insan-benzeri kabul testlerinde ajanın "kullanıcıyı ikna edip erken kapatması" engellenir; simülatör prompt'u doğrudan uyarlanabilir.

4. **Görev başına izole env + artımlı checkpoint (`tau_bench/run.py:58-121`):**
   - Her görev için `get_env(..., task_index=idx)` yeniden kurulur (`run.py:66-74`) — `self.data` paylaşılmaz.
   - Sonuç, kilit altında (`multiprocessing.Lock`) mevcut JSON'a okunup eklenerek yazılır (`run.py:103-109`); çökme sonrası kaldığı yerden devam edilebilir.
   - Hata yakalanır ve `reward=0.0` + `traceback` ile kaydedilir (`run.py:89-96`), böylece tek bozuk görev tüm koşuyu düşürmez.
   - Neden değerli: `core/fleet` paralel koşularda "yarıda kalan bench" sorununu çözer; kilitli artımlı yazma Windows'ta da güvenli.

5. **Adım tavanı ve sonlandırıcı araç (`tool_calling_agent.py:27-80`, `retail/env.py:41`):**
   - `solve(..., max_num_steps: int = 30)`; döngü `for _ in range(max_num_steps)` ve `if env_response.done: break` (`tool_calling_agent.py:39,73-74`).
   - `terminate_tools = ["transfer_to_human_agents"]` → `Env.step` içinde `done=True` (`envs/base.py:108-109`).
   - Neden değerli: "Takılma Tespiti & Sert Bütçe" maddesi için minimum uygulanabilir desen: adım tavanı + anlamlı sonlandırıcı eylem.

## 3. Hasat Kimlikleri
- `R64-001`..`R64-005` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-106` (`bench-pass-hat-k`)
