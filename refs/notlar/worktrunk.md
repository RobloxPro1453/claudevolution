# R38 İnceleme Notu: `worktrunk`

- **Kaynak:** `refs/yenirefs/worktrunk` (1.883 dosya, Rust CLI)
- **Lisans:** `MIT OR Apache-2.0` (`LICENSE-MIT:1-21`, Copyright (c) 2025 Maximilian Roos; `LICENSE-APACHE` Apache-2.0) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/fleet/worktree.js` ve `yetenekler/` için onay-sonrası dondurulmuş kanca planı (TOCTOU kapatma), üç durumlu merge bayrakları, squash→rebase→ff birleştirme hattı ve atomik/symlink-güvenli yazma.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/commands/hook_plan.rs` | 543 | Seçim→yetki→yürütme ayrımı; `ApprovedHookPlan` yalnız `approve()` ile üretilir | **kullan (MIT/Apache-2.0)** |
| `src/commands/hooks.rs` | 666 | Hangi kancanın hangi worktree'de koştuğu, plan-backed vs invocation-resolved, arka plan partileri | **kullan (MIT/Apache-2.0)** |
| `src/config/hooks.rs` | 182 | 10 kanca türü, `User`/`Project` kaynağı, birleştirme | **kullan (MIT/Apache-2.0)** |
| `src/commands/merge.rs` | 564 | Altı üç-durumlu bayrak, commit→squash→rebase→pre-merge→ff/merge-commit→temizlik | **kullan (MIT/Apache-2.0)** |
| `src/commands/step/squash.rs` | 546 | Squash/commit ortak yolu; işlem-içi ve unmerged-path ön kontrolleri | **kullan (MIT/Apache-2.0)** |
| `src/utils.rs` | 431 | `write_atomically`, `write_new_atomically`, symlink/mode/fsync kuralları | **kullan (MIT/Apache-2.0)** |
| `src/commands/command_executor.rs`, `process.rs` | — | Kanca/komut yürütme, ayrık süreç | **desen (bu tur yalnız çağrı yerleri okundu)** |
| `src/git/`, `src/commands/list/` | — | Git sarmalayıcıları / listeleme | **atla (kapsam dışı)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Dondurulmuş onaylı kanca planı — TOCTOU kapatma (`src/commands/hook_plan.rs:1-180`):**
   - Modül başlığı tehdidi açıkça yazar: proje kancası, kullanıcının yeni klonladığı repodan gelen rastgele koddur; seçim ikinci kez `load_project_config()` ile yapılırsa, arada değişen dosya **onaylanmamış** komut seçebilir → uzaktan kod çalıştırma.
   - Çözüm: `HookPlanBuilder::add()` config→komut seçiminin **tek** yeri; `HookPlan::approve()` / `approve_readonly()` dışında `ApprovedHookPlan` üretilemez; yürütücü `ProjectConfig` tutmaz, `load_project_config()` çağırmaz, yalnız dondurulmuş `Vec<(HookSource, CommandConfig)>` üzerinden render eder.
   - Seçim `(HookType, anchor)` çiftiyle anahtarlanır; aynı çift tekrar eklenirse `HookSource`a göre kararlı sıralanır (User < Project).
   - Onay istemi aynı template birden çok anchor'da olsa bile **tek kez** gösterilir (`approvable()` dedupe).
   - Ofis için: `yetenekler/` veya proje kancaları onaylandıktan sonra dosya değişse bile yalnız onaylanan küme koşmalı.

2. **Üç durumlu merge bayrakları (`src/commands/merge.rs:30-73`):**
   - `MergeFlagOverrides` altı `Option<bool>`: `squash`, `commit`, `rebase`, `remove`, `ff`, `verify`.
   - `resolve()` zinciri: **CLI açık değeri → proje+global efektif config → varsayılan true**. `--no-commit` ayrıca `--no-squash` anlamına gelir (`merge.rs:246-247`).
   - `verify`, `--no-hooks` veya `--no-verify` ile kapanır; bayrağın "verilmedi" ile "false verildi" hali ayrı tutulur.
   - Ofis için: çok kaynaklı (CLI/env/proje) ayar çözümlemede tri-state deseni; yanlışlıkla varsayılana düşmeyi engeller.

3. **Squash→rebase→ff birleştirme hattı (`src/commands/merge.rs:415-549`):**
   - Sıra: kirli ağaç varsa commit → `handle_squash_in()` → `handle_rebase(target)` → `pre-merge` kancası (fail-fast) → `ff` ise `PushKind::MergeFastForward`, değilse `handle_no_ff_merge()` (commit-tree + update-ref) → `finish_after_merge()` (kaldırma/temizlik).
   - `--no-rebase` seçilirse hedefin kaynağın atası olduğu `is_ancestor_by_sha()` ile doğrulanır; değilse `GitError::NotRebased` — sessizce kirli grafik itilmez.
   - `pre-merge` kapıları commit/squash/rebase **sonrasında** çalışır; yani itilecek son hâl doğrulanır.
   - İlerleme `MergeProgress { committed, squashed, rebased, merged, removed }` ile yapısal raporlanır.

4. **Git mutasyon ön kontrolleri (`src/commands/merge.rs:208-217`, `step/squash.rs:94-106`):**
   - `repo.ensure_no_operation_in_progress("merge")` — rebase/bisect sırasında HEAD detached olduğu için branch kontrolünden **önce** çalışır; aksi hâlde hata yanlış yeri suçlar.
   - `current_wt.ensure_no_unmerged_paths("merge")` — `git add -A` çakışma işaretlerini çözer; bu yüzden unmerged path varken işlem reddedilir.
   - Squash tarafında da aynı iki kapı; onay istemi "yapılamayacak işlem" için sorulmaz.

5. **Hangi kanca nerede koşar (`src/commands/hooks.rs:1-120`, `src/config/hooks.rs:50-147`):**
   - 10 tür: `pre-switch`, `post-switch`, `pre-start`/`pre-create`, `post-start`/`post-create`, `pre-commit`, `post-commit`, `pre-merge`, `post-merge`, `pre-remove`, `post-remove`.
   - Bloklayan/fail-fast: `pre-*` + `pre-start`; arka plan: `post-*`.
   - İki yürütme modeli: (a) mutasyon öncesi kapı → `ApprovedHookPlan` (pre/post merge, remove, switch, start), (b) çağrı-anında çözülen (pre/post commit, pre-switch, `wt hook`), çünkü arada config'i değiştiren mutasyon yok ve aynı `Repository` önbelleği kullanılır.
   - `post-remove` istisnası: plan anahtarı kaldırılan worktree, koştuğu yer kaldırma hedefi.
   - Kanca seçimi **her zaman çağıran worktree'nin** `.config/wt.toml`'undan yapılır; kancanın "hakkında" olduğu worktree'den değil.

6. **Atomik, symlink-güvenli, mod koruyan yazma (`src/utils.rs:118-269`):**
   - `write_atomically()` = yan dizinde `.wt-tmp.*.tmp` oluştur → yaz → `flush` → mevcut hedefin modunu kopyala → `sync_all` → `persist` (rename).
   - `dunce::canonicalize` ile symlink hedefi çözülür; rename **gerçek dosyaya** iner, symlink korunur. Kırık symlink düz dosyayla değiştirilir.
   - Yeni dosya `0600`, mevcut dosyanın modu korunur; geçici dosya hedefle **aynı dizinde** (dosya sistemi sınırı yok).
   - `write_new_atomically()` yarışta `AlreadyExists` döner; "yokluğu gördüm, üzerine yazma" sözleşmesi.
   - Log yolları için `prepare_log_file()` dizinleri `0700`, mevcut dosyayı `0600` yapar; symlink dizin reddedilir.

7. **Arka plan kanca partileri — kaynak başına (`src/commands/hooks.rs:116-160` + `AGENTS.md` sözleşmesi):**
   - `HookAnnouncer` tek `◎ Running …` satırı basar, partileri `register` eder, komut sonunda bir kez `flush` eder.
   - Her kaynak için ayrı ayrık süreç; bağımsız kaynaklar serileştirilmez (biri süresiz kalabilir).
   - Kaldırılan anchor `flush` öncesi işaretlenir; artık çözülmeyen worktree'de kanca çalıştırılmaz, düşen parti raporlanır.
   - Ofis olay kuyruğunda "tek satır özet + kaynak başına paralel iş + ölü hedefi düşür" deseni.

## 3. Hasat Kimlikleri
- `R38-001`..`R38-007` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-080` (`dondurulmus-kanca-plani`), `BA-081` (`merge-treni-squash-rebase-ff`)
