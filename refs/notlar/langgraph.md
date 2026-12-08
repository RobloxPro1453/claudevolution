# R78 İnceleme Notu: `langgraph`

- **Kaynak:** `refs/yenirefs/langgraph` (706 dosya; monorepo `libs/{langgraph,checkpoint,checkpoint-sqlite,checkpoint-postgres,prebuilt,...}`)
- **Lisans:** `MIT` (`LICENSE:1-21`, `Copyright (c) 2024 LangChain, Inc.`) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/orchestrate` için iki eksenli zaman aşımı (`run_timeout` sert tavan + `idle_timeout` ilerleme tabanlı) ve `runtime.heartbeat()`; `core/autonomy` için kanal bazlı checkpoint, `durability` modları ve delta-kanal anlık görüntü sıklığı.
- **Kapsam notu:** Bu dev depoda tüm dosyalar okunmadı; yalnız zaman aşımı, retry ve checkpoint çekirdeği örneklendi. `checkpoint-postgres`, `checkpoint-sqlite`, `prebuilt`, `sdk-*`, `cli`, `stream/`, `pregel/main.py` (4.171 satır) **okunmadı** — gerekçe: kapsam dışı altyapı ve zaman bütçesi.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `libs/langgraph/langgraph/types.py` | 926 | `RetryPolicy`, `TimeoutPolicy`, `CachePolicy`, `Durability = Literal["sync","async","exit"]` | **kullan (MIT)** |
| `libs/langgraph/langgraph/pregel/_retry.py` | 765 | `_TimedAttemptScope`, iki watchdog, `NodeTimeoutError`, backoff+jitter | **kullan (MIT)** |
| `libs/langgraph/langgraph/errors.py` | 225 | `NodeTimeoutError` (`kind="idle"/"run"`), `GraphInterrupt` vb. hata tipleri | **kullan (MIT)** |
| `libs/langgraph/langgraph/_internal/_retry.py` | 29 | `default_retry_on()`: 5xx/`ConnectionError` evet; `ValueError/TypeError/...` hayır | **kullan (MIT)** |
| `libs/checkpoint/langgraph/checkpoint/base/__init__.py` | 80+ | `PendingWrite`, `CheckpointMetadata` (`source`, `step`, `parents`, `run_id`) | **kullan (MIT)** |
| `libs/langgraph/langgraph/pregel/_checkpoint.py` | 476 | `create_checkpoint()`, `copy_checkpoint()`, `_DeltaSnapshot` ve bump mantığı | **kullan (MIT)** |
| `libs/langgraph/langgraph/pregel/_loop.py` | 2128 | `PregelLoop`: `durability`, input checkpoint, `put_writes`, sanitize | **desen (çekirdek örnekleme)** |
| `libs/langgraph/langgraph/pregel/_algo.py` | 1366 | Süper-adım planlama/yürütme | **okunmadı (kapsam dışı)** |
| `libs/langgraph/langgraph/pregel/main.py` | 4171 | `Pregel.invoke/stream`, `checkpoint_during`→`durability` | **desen (yalnız ilgili satırlar)** |
| `libs/checkpoint-postgres`, `libs/checkpoint-sqlite` | — | Kalıcı checkpoint adaptörleri | **atla (altyapı bağımlı)** |

*(Kural: Önemli tüm dizinler/dosyalar tabloda gerekçesiyle yer almalı; sessiz atlama yok.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **İki eksenli `TimeoutPolicy` (`types.py:530-593`):**
   - `run_timeout: float | timedelta | None` — "Hard wall-clock cap ... never refreshed by progress signals or `runtime.heartbeat()`" (`:546-550`).
   - `idle_timeout: float | timedelta | None` — "Maximum time a single node attempt may go without observable progress" (`:552-553`).
   - `refresh_on: Literal["auto","heartbeat"] = "auto"`; `"auto"` standart grafik ilerleme sinyalleri + heartbeat, `"heartbeat"` yalnız açık `runtime.heartbeat()` (`:555-559`).
   - `coerce()`: `timedelta`→saniye, `<=0` → `ValueError("{field} must be greater than 0")`, ikisi de yoksa `None` (`:519-527,585-588`).
   - Neden değerli: Uzun ama ilerleyen bir görev ile gerçekten takılmış görev aynı duvar-saati tavanıyla kesilmemeli; iki eksen ofis "takılma tespiti"nin çekirdeği olmalı.

2. **Watchdog yarışı ve yazma geri alma (`_retry.py:414-509`):**
   - `asyncio.wait({bg, *watchdogs}, return_when=asyncio.FIRST_COMPLETED)` (`:461-463`).
   - `_run_timeout_watchdog`: `await asyncio.sleep(run_timeout_s); raise TimeoutError` (`:409-411`).
   - İlerleme yayın tavanı: `progress_min_interval=idle_timeout_s / 4` — "~4 events per idle window" (`:431-433`).
   - Zaman aşımında: `scope.close()`, `task.writes.clear()`, `bg.cancel()`, `NodeTimeoutError(task.name, elapsed, kind=kind, idle_timeout=..., run_timeout=...)` (`:482-494`).
   - `NodeTimeoutError` bilinçli olarak `TimeoutError`/`OSError` türevi değildir; böylece varsayılan `RetryPolicy` onu yeniden dener (`errors.py:232-241`).
   - Neden değerli: İptal edilen düğümün yarım yazmaları checkpoint'e sızmamalı; ofis worktree/checkpoint hattında aynı "önce temizle, sonra hata" sırası gerekir.

3. **Retry politikası: geri çekilme + jitter + seçici yeniden deneme (`types.py:497-516`, `_retry.py:650-692`, `_internal/_retry.py:1-29`):**
   - Varsayılanlar: `initial_interval=0.5`, `backoff_factor=2.0`, `max_interval=128.0`, `max_attempts=3`, `jitter=True` (`:503-512`).
   - `attempts` yalnız başarısız denemeleri sayar; `if attempts >= matching_policy.max_attempts: raise` (`:665-669`).
   - `interval = min(max_interval, initial * backoff_factor ** (attempts - 1))`; `jitter` ise `+ random.uniform(0,1)` (`:671-681`).
   - Birden çok politika varsa ilk eşleşen kullanılır (`:656-660`).
   - `default_retry_on`: `ConnectionError` ve HTTP 5xx evet; `ValueError, TypeError, ArithmeticError, ImportError, LookupError, NameError, SyntaxError, RuntimeError, ReferenceError, StopIteration, StopAsyncIteration, OSError` hayır (`_internal/_retry.py:5-28`).
   - Neden değerli: Deterministik kod hatalarını yeniden denemek kotayı yakar; ofis adaptörlerinde aynı "5xx evet, 4xx/kod hatası hayır" ayrımı kullanılmalı.

4. **Checkpoint meta verisi ve dayanıklılık modları (`checkpoint/base/__init__.py:33-63`, `types.py:100`, `main.py:2839-2849`):**
   - `PendingWrite = tuple[str, str, Any]` (kanal, görev, değer) (`:33`).
   - `CheckpointMetadata.source`: `"input" | "loop" | "update" | "fork"`; `step`: input için `-1`, ilk loop için `0`; `parents`: namespace→checkpoint ID; `run_id` (`:40-64`).
   - `Durability = Literal["sync","async","exit"]` (`types.py:100`); `checkpoint_during` deprecated → `durability = "async" if checkpoint_during else "exit"` (`main.py:2839-2849`).
   - Neden değerli: "Nereden devam ediyorum" sorusu `source`+`step`+`parents` ile LLM'siz yanıtlanır; ofis `core/autonomy/recover` için aynı üçlü şart.

5. **Delta-kanal anlık görüntü sıklığı (`_checkpoint.py:90-117,268-341`):**
   - `delta_channels_to_snapshot`: kanal `updates >= ch.snapshot_frequency` **veya** `supersteps >= DELTA_MAX_SUPERSTEPS_SINCE_SNAPSHOT` ise snapshot (`:112-116`).
   - `create_checkpoint`: snapshot edilecek kanalın sürümü son kayıttan beri değişmediyse `get_next_version(old, None)` ile bump edilir, `_DeltaSnapshot(ch.get())` yazılır (`:313-330`).
   - `_mark_bumps_seen`: bump yalnız snapshot'tır, yazma değildir; `interrupt_before`'ın yeniden tetiklenmemesi ve abonelerin tekrar çalışmaması için `versions_seen` ilerletilir (`:344-379`).
   - Neden değerli: Sadece sayaç/sürüm tutan kanalları her adımda tam kopyalamak yerine seyrek snapshot + yazma günlüğü ile geri kurmak, uzun koşularda disk/IO maliyetini düşürür. Ofis'in "append-only olay günlüğü + periyodik anlık görüntü" hafıza tasarımına doğrudan kanıt.

## 3. Hasat Kimlikleri
- `R78-001`..`R78-005` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-121` (`timeout-policy-heartbeat`)
