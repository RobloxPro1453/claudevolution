# R39 İnceleme Notu: `workmux`

- **Kaynak:** `refs/yenirefs/workmux` (564 dosya)
- **Lisans:** `MIT` (`LICENSE:1-17`, Copyright (c) 2025 workmux contributors) — **Kod + Desen (atıfla)**
- **Akıllı Ofis Rolü:** `working|waiting|done` kanca protokolü, idempotent kanca birleştirme, iş paketi (`worktree`) başına ajan durumu ve `wait` tabanlı "bitene kadar bekle" akışı; `core/fleet/status-*` ve `core/worktree/*` için doğrudan desen.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/agent_setup/hooks.rs` | 727 | Kanca JSON'unu idempotent ekleme/silme/birleştirme (matcher kapsamı korunur) | **kullan (MIT)** |
| `src/state/sent.rs` | 111 | `TurnFence`: `send` sonrası hangi durumun "bu tur" sayılacağı; `LAPSE = 120s` | **kullan (MIT)** |
| `src/agent_staleness.rs` | 106 | Ortak `is_stale()` sınıflandırması (sınır kesin, `done` bayatlamaz) | **kullan (MIT)** |
| `src/state/types.rs` | 401 | `PaneKey` -> dosya adı, `AgentState` (status/status_ts/activity_ts/pid/command) | **kullan (MIT)** |
| `src/command/set_window_status.rs` | 1.235 | Durum yazımı + `auto_clear` eşlemesi + RPC/oturum çözümleme | **kullan (MIT)** |
| `src/command/wait.rs` | 289 | `wait <status> --timeout`: 2 sn yoklama, birleşme/çökme ayrımı, çıkış kodları | **kullan (MIT)** |
| `src/workflow/merge.rs` | 517 | Birleştirme önkoşulları, rebase→fast-forward, squash + hata halinde reset | **kullan (MIT)** |
| `src/multiplexer/{tmux,wezterm,zellij,kitty,rex}.rs` | — | Arka uç adaptörleri; bu incelemede yalnız `AgentStatus` tipi okundu | **desen (ayrı adaptör katmanı)** |
| `src/sandbox/*`, `src/remote/*`, `src/sidebar/*` | — | Konteyner/uzak düğüm/UI; claim-durum makinesiyle ilgisi ikincil | **atla (kapsam dışı)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Üç durumlu makine + otomatik temizleme (`multiplexer/types.rs:70-88`, `command/set_window_status.rs:192-242`):**
   - `enum AgentStatus { Working, Waiting, Done }`; `name()` sırasıyla `"working" | "waiting" | "done"`.
   - `apply_status()` eşlemesi: `Working => (working_icon, auto_clear=false)`, `Waiting => (waiting_icon, true)`, `Done => (done_icon, true)`.
   - `SetWindowStatusCommand::Clear` → `status=None` → `mux.clear_status()` + `state::clear_agent_status(...)`.
   - `working` kalıcıdır; `waiting/done` pencereye odaklanınca temizlenir — "kullanıcı gördü" sinyali.

2. **Tur çiti (`TurnFence`) ve saat sınırı (`state/sent.rs:13-66`):**
   - `TurnFence { status, status_ts, sent_at }`, `LAPSE = Duration::from_secs(120)`.
   - `admits()`: baseline yoksa her durum kabul; `Working` için `ts >= baseline`, diğerleri için **kesin** `ts > baseline` (aynı saniyedeki eski `done` yeni tur sanılmaz).
   - `same_second()`: `done|waiting` ve `status_ts >= now` ise gönderim öncesi `sleep_to_next_second()` ile bir sonraki tam saniyeye kadar beklenir; böylece saniye çözünürlüklü zaman damgaları çakışmaz.
   - `lapsed(now)`: `now >= sent_at + 120` ise çit düşer, `wait` daha fazla bloklanmaz.
   - Ofis'te "gönderdim ama eski `done` durumunu gördüm" yarışını (stale-read) kapatır.

3. **Bayat ajan sınıflandırması (`agent_staleness.rs:6-31`, `config.rs:27-28`):**
   - `DEFAULT_STALE_AFTER_SECS = 60 * 60` (3600 sn).
   - `is_sleeping` → derhal bayat; `is_interrupted` değilse ve durum `Working|Waiting|Done` ise **asla** bayat değil; aksi halde `now - activity_ts > stale_after` (sınırda eşitlik bayat değil; test: 200/100 → false, 201/100 → true).
   - `Done` "kullanıcı odaklanıp temizleyene kadar" eyleme dönük kalır; test bunu açıkça doğrular (`agent_staleness.rs:64-77`).

4. **Idempotent kanca birleştirme (`agent_setup/hooks.rs:10-289`):**
   - `is_workmux_hook_command`: yalnız `workmux set-window-status` veya `workmux register-agent` içeren komutlar "bizim".
   - `remove_workmux_hooks`: iç listelerden yalnız kendi komutlarını çıkarır, boş grup → boş olay → boş `hooks` sarmalayıcısı sırasıyla temizlenir (`remove_empty_hooks_wrapper`).
   - `has_required_hook_commands` / `merge_missing_hook_commands`: aynı `matcher` kapsamında komut zaten varsa eklemez; kullanıcı kancalarıyla aynı grupta olsa bile çoğaltmaz.
   - `merge_hook_groups`: `serde_json::Value` eşitliğiyle çoğaltma engeller; `hooks.<event>` dizi değilse hata verir.
   - Testler idempotentliği ayrıca doğruluyor (`hooks.rs:434-447, 471-480, 625-640`).

5. **`wait` komutu: kapanış kanıtı (`command/wait.rs:150-229`):**
   - 2 saniyede bir yoklama (`thread::sleep(Duration::from_secs(2))`), opsiyonel `--timeout` kesin sınır.
   - Hedef duruma ulaşınca `name: <status> (<elapsed>)` yazıp döner; `--any` ile ilk ulaşan yeter.
   - Ajan kayboldu ve worktree yoksa → `merged` sayılır (başarı); worktree duruyorsa → `agent exited unexpectedly` + `exit(3)`.
   - `sent` çiti varsa yalnız o tura ait durum sayılır; çit `lapsed` ise filtre kalkar.

6. **Birleştirme önkoşulları ve geri dönüş (`workflow/merge.rs:263-329`):**
   - Hedef worktree'de izlenen değişiklik varsa **abort** (untracked serbest; çakışırsa git zaten güvenli durur).
   - Hedef dal açıkça switch edilir; ön-kancalar tüm doğrulamalardan sonra, birleştirmeden önce çalışır (`run_hooks()`).
   - `rebase` modu: özellik dalı kendi worktree'sinde rebase → çakışma orada tespit edilir → başarılıysa hedefe fast-forward.
   - `squash` modu: squash başarısızsa hedef worktree `reset_hard` ile temizlenir ve kullanıcıya rebase/merge + yeniden dene komutu verilir.
   - Ofis "birleştirme treni" için: kirli hedefi reddet, çakışmayı özellik tarafında patlat, hedefi asla yarım bırakma.

## 3. Hasat Kimlikleri
- `R39-001`..`R39-006` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-072` (`turn-fence-wait`)
