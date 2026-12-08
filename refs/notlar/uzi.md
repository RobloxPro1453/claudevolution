# R60 İnceleme Notu: `uzi`

- **Kaynak:** `refs/yenirefs/uzi` (36 dosya — Go CLI, `go.mod` + `cmd/` + `pkg/`; kökte derlenmiş `uzi` ikilisi)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2025 Devflow, Inc) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/worktree/registry.js` + `core/runtime/stall.js` için **canlı gerçeklik uzlaştırması**: `state.json` tek defter, ama "canlı mı?" kararı tmux sorgusundan gelir; ayrıca SHA-256 pane hash'i ile takılma tespiti ve onay istemine otomatik Enter.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `pkg/state/state.go` | 237 | `AgentState` şeması, `SaveState`/`RemoveState`, `GetActiveSessionsForRepo` (tmux canlılık filtresi) | **kullan (MIT)** |
| `cmd/ls/ls.go` | 278 | Oturum listesi, diff istatistiği, durum sezgiseli, 1 sn'lik watch modu | **kullan (desen + dikkat: index'e dokunuyor)** |
| `cmd/kill/kill.go` | 193 | Sıralı söküm: tmux → worktree → branch → dizinler → state kaydı | **kullan (MIT)** |
| `cmd/watch/auto.go` | 251 | Pane içeriği SHA-256 + onay deseni → otomatik Enter; 5 sn oturum yenileme | **kullan (MIT)** |
| `cmd/{run,prompt,checkpoint,broadcast,reset}/` | 67-324 | Oturum başlatma/ipucu/checkpoint | **desen** |
| `pkg/agents/agents.go` | 134 | 118 isimli gömülü ajan adı listesi, `GetRandomAgent()` | **atla (kozmetik)** |
| `uzi` (kökte ikili) | 51.943 satır | Derlenmiş çıktı | **atla (kaynak değil)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Durum defteri şeması (`state.go:15-25`):**
   - `AgentState{git_repo, branch_from, branch_name, prompt, worktree_path, port, model, created_at, updated_at}`; anahtar `sessionName` (map).
   - Yol: `~/.local/share/uzi/state.json` (`:38`); yazım `json.MarshalIndent(...,"  ")` + `os.WriteFile(...,0644)` (`:151-156`).
   - Güncellemede `created_at` korunur, yalnız `updated_at` yenilenir (`:137-141`).

2. **Canlılık uzlaştırması (`state.go:74-106`):**
   - `isActiveInTmux(session)`: `tmux has-session -t <ad>` çıkış kodu 0 ise canlı (`:74-77`).
   - `GetActiveSessionsForRepo()`: state dosyasını okur, **`state.GitRepo == currentRepo` ve tmux canlı** olanları döndürür; repo kimliği `git config --get remote.origin.url` (`:47-55`, `:93-103`).
   - Kural: state dosyası tek başına doğru kabul edilmez — çökmüş oturumlar listeye girmez, farklı repo'nun kayıtları sızmaz.
   - `branch_from` tespiti `git symbolic-ref refs/remotes/origin/HEAD`, hata → `"main"` (`:57-72`).

3. **Sıralı söküm (`kill.go:30-106`):**
   - Sıra: `tmux kill-session` → `git worktree remove --force <path>` → `git branch -D <agent>` → config/worktree dizinleri `os.RemoveAll` → `state.RemoveState(session)`.
   - Worktree yoksa (ya da `git` işlemi başarısızsa) hata döner ve state **silinmez** — yarım kalan temizlik kaydı kaybettirmez (`:46-72`).
   - `kill all`: yalnız bu repo'nun canlı oturumları (`:109-145`); her oturum hatası döngüyü durdurmaz, sayaçla raporlanır (`:134-143`).

4. **Pane hash'i ile takılma tespiti (`auto.go:46-49`, `:69-122`):**
   - `hashContent = sha256.Sum256(content)`; `capture-pane -t <session>:agent -p` her turda.
   - `SessionMonitor` alanları: `prevOutputHash`, `lastUpdated`, `updateCount`, `noUpdateCount` (`:30-36`); ilk gözlemde yalnız hash kaydedilir, "güncellendi" denmez (`:95-105`).
   - Hash değişmediyse `noUpdateCount++` (`:119`) — sayaç bugün kullanılmıyor ama takılma dedektörünün çekirdeği burada.
   - Neden değerli: ekran metnini her turda LLM'e sormadan "ilerliyor mu?" sorusunu sıfır tokenla yanıtlar.

5. **Onay istemi desenleri + otomatik Enter (`auto.go:75-91`, `:145-152`):**
   - Desenler: `"Do you trust the files in this folder?"`, `"Press Enter to continue"`, `"Continue? (Y/n)"`, `"Do you want to proceed?"`, `"Allow command"` (ve `"Thinking"` **yoksa**), `"Do you want to"`, `"Proceed? (y/N)"`.
   - `send-keys -t <session>:agent Enter` ile onaylanır (`:60-67`).
   - Döngü aralığı **500 ms** (`:154`); oturum kümesi **5 sn**'de bir `refreshActiveSessions()` ile yenilenir (`:203`); kapanan oturumun izleyicisi haritadan silinir (`:166-180`).
   - Risk notu: `"Allow command"` gibi geniş desen + otomatik Enter, gerçekten yıkıcı bir komutu onaylayabilir; `ofis/` uyarlamasında **beyaz liste** (yalnız trust/continue istemleri) gerekir.

6. **Durum sezgiseli ve diff istatistiği (`ls.go:94-104`, `:37-83`):**
   - `running`: pane `"esc to interrupt"` veya `"Thinking"` içeriyorsa; değilse `ready`; `capture-pane` hatası → `"unknown"`.
   - Diff: worktree dizininde `git add -A . && git diff --cached --shortstat HEAD && git reset HEAD` çalıştırılıp `(\d+) insertion(s)(+)` / `(\d+) deletion(s)(-)` regex'iyle sayılır (`:53-80`).
   - **Dikkat:** bu yaklaşım geçici olarak index'i değiştirir (`add` + `reset`); paralel bir commit ile yarışabilir. `ofis/` için `git diff --numstat HEAD` (index'e dokunmayan) tercih edilmeli.
   - `formatTime`: <1s `Xm`, <24s `Xh`, <7g `Xd`, sonrası `Jan 02` (`:117-129`).

7. **İzleme modu (`ls.go:222-263`):**
   - `--watch`: 1 sn ticker, her turda ekranı temizleyip yeniden çizer; `ctx.Done()` ile temiz çıkış.
   - `UpdatedAt`'e göre azalan sıralama (`:152-155`) — en son dokunulan oturum üstte.

## 3. Hasat Kimlikleri
- `R60-001`..`R60-005` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-100` (`prompt-autopilot-reconcile`)
