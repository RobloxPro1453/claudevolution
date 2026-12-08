# R23 İnceleme Notu: `mini-swe-agent`

- **Kaynak:** `refs/yenirefs/mini-swe-agent` (220 dosya; Python ≥3.10, `pydantic`, `jinja2`, `litellm`, `tenacity`)
- **Lisans:** `MIT` (`LICENSE.md:1-3`, Copyright (c) 2025 Kilian A. Lieret and Carlos E. Jimenez) — **Kod + Desen (atıfla)**
- **Akıllı Ofis Rolü:** Sert adım/maliyet/duvar-saati bütçeleri, artımlı `preds.json` ile `--resume`, ardışık format-hatası tavanı ve süreç-grubu timeout'u için minimal referans. `core/fleet/budget-guard.js` ve `core/bench/` için doğrudan uyarlanabilir.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/minisweagent/agents/default.py` | 190 | Ana döngü, `step_limit` / `cost_limit` / `wall_time_limit_seconds`, format-hatası sayacı, trajectory serileştirme | **kullan (MIT)** |
| `src/minisweagent/agents/interactive.py` | 209 | `human/confirm/yolo` kipleri, `whitelist_actions` regex'i, limit aşımında yeni bütçe sorma | **kullan (MIT)** |
| `src/minisweagent/run/benchmarks/swebench.py` | 275 | Artımlı `preds.json`, mevcutları atlama / `--redo-existing`, thread pool, kilitli yazma | **kullan (MIT)** |
| `src/minisweagent/config/mini.yaml` | 151 | Varsayılan ajan prompt'u, `step_limit: 0`, `cost_limit: 3.`, uzun çıktı head/tail kırpma | **kullan (MIT)** |
| `src/minisweagent/environments/local.py` | 92 | `timeout: 30`, POSIX'te `start_new_session` + `killpg(SIGKILL)`, `COMPLETE_TASK_AND_SUBMIT_FINAL_OUTPUT` yakalama | **kullan (MIT)** |
| `src/minisweagent/models/utils/retry.py` | 25 | `tenacity.Retrying`: 10 deneme, `wait_exponential(min=4,max=60)`, abort istisnaları | **kullan (MIT)** |
| `src/minisweagent/models/litellm_model.py` | 164 | Tool-call ayrıştırma, maliyet hesaplama, `FormatError`'da response+cost koruma | **kullan (MIT)** |
| `src/minisweagent/utils/serialize.py` | 29 | `recursive_merge()` + `UNSET` sentinel, iç içe sözlük birleştirme | **kullan (MIT)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Üçlü sert bütçe (`src/minisweagent/agents/default.py:26-31,130-151`):**
   - `step_limit: int = 0`, `cost_limit: float = 3.0`, `wall_time_limit_seconds: int = 0` (0 = sınırsız).
   - `query()` her çağrıdan önce `0 < step_limit <= n_calls` veya `0 < cost_limit <= cost` ise `LimitsExceeded`, duvar saati aşıldıysa `TimeExceeded` fırlatır; her ikisi de `exit_status` taşıyan `role=exit` mesajı üretir.
2. **Artımlı `preds.json` + resume (`src/minisweagent/run/benchmarks/swebench.py:97-119,229-233`):**
   - `update_preds_file()` `_OUTPUT_FILE_LOCK` altında dosyayı okuyup tek instance girdisini günceller; `remove_from_preds_file()` işe başlamadan eski girdiyi temizler.
   - `--redo-existing` yoksa mevcut `preds.json` anahtarları atlanır; yani kesilen koşu kaldığı yerden devam eder.
3. **Ardışık format-hatası tavanı (`src/minisweagent/agents/default.py:32-33,96-124`):**
   - `max_consecutive_format_errors = 3`; her `FormatError` sayacı artırır, temiz adımda sıfırlar. Tavana gelince `RepeatedFormatError` exit mesajı eklenir.
   - Faturalanmış ama ayrıştırılamamış çağrının maliyeti `e.messages[0].extra.cost` üzerinden `self.cost`'a eklenir; böylece bütçe kaçağı olmaz.
4. **Tenacity retry (`src/minisweagent/models/utils/retry.py:9-24`):**
   - `stop_after_attempt(MSWEA_MODEL_RETRY_STOP_AFTER_ATTEMPT || "10")`, `wait_exponential(multiplier=1, min=4, max=60)`, `reraise=True`.
   - `abort_exceptions` (auth, context-window, permission, keyboard) yeniden denenmez (`litellm_model.py:50-57`).
5. **Uzun çıktı head/tail kırpma (`src/minisweagent/config/mini.yaml:112-128`):**
   - `output | length < 10000` ise tam metin; değilse `output[:5000]` + `output[-5000:]` + `elided_chars` + `warning: "Output too long."`.
6. **Süreç-grubu timeout (`src/minisweagent/environments/local.py:72-91`):**
   - `timeout: 30` saniye; POSIX'te `start_new_session=True` ve `TimeoutExpired`'da `os.killpg(pid, SIGKILL)`, aksi halde `process.kill()`; yetim çocuk süreç bırakmaz.
7. **Etkileşim kipleri ve whitelist (`src/minisweagent/agents/interactive.py:24-34,58-94,162-182`):**
   - `mode: Literal["human","confirm","yolo"] = "confirm"`, `whitelist_actions: list[str] = []` (regex ile eşleşen komut sorulmaz), `confirm_exit: bool = True`.
   - Limit aşımında `_stdin_is_interactive()` false ise (CI, `--yolo`, `/dev/null`) soru sormak yerine temiz `LimitsExceeded` ile durur; aksi halde yeni step/cost limiti ister.
8. **Trajectory sözleşmesi (`src/minisweagent/agents/default.py:159-190`; `src/minisweagent/utils/serialize.py:1-29`):**
   - `trajectory_format: "mini-swe-agent-1.1"`, `info.model_stats.instance_cost/api_calls`, `info.config.agent_type`, `messages`.
   - `recursive_merge()` `UNSET` değerlerini atlar; sonraki sözlük öncekini ezer, iç içe sözlükler birleşir.

## 3. Hasat Kimlikleri
- `R23-001`..`R23-008` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-037` (`hard-budget-runner`)
