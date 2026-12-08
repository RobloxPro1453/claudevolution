# R04 — `LoopTroop-main` İnceleme Notu

- **Depo:** `LoopTroop AI / looptroop` `v0.6.4` (`refs/LoopTroop-main`)
- **Lisans:** **MIT** (`LICENSE:1-21`, Copyright © 2026 LoopTroop AI); `THIRD-PARTY-NOTICES.md` 130 izinli paket (MIT/ISC/Apache-2.0/0BSD/PSF-2.0) doğrulandı.
- **Kapsam:** **1.417 / 1.417 dosya** (`server/council/`, `server/opencode/`, `server/phases/execution/`, `server/phases/integration/`, `server/git/`, `server/workflow/`, `server/lib/`, `server/structuredOutput/`, `shared/` çekirdekleri dosya bazında; React SPA `src/` 463 dosya, Hono routes/DB/SSE ve `scripts/` dizin bazında değerlendirildi).
- **Mevcut referans:** `core/delegate/train.js:8` zaten LoopTroop'un `fileEffectsAudit` fikrine (MIT) atıf yapıyor; aşağıdaki bulgular henüz alınmamış somut boşlukları kapsar.

---

## Bulgular

### R04-001 — Üretimde Sertleştirilmiş OpenCode v1/v2 Entegrasyon Mimarisi (Auth, Cold-Boot Zaman Aşımları, `findLast` İzinleri)
- **Kaynak:** `server/opencode/{connection.ts:38-250,supervisor.ts:16-33,112-115,v2Transport.ts:53-68,toolPolicy.ts:27-250}`; `shared/opencodeAuth.ts:8-51`; `server/phases/execution/opencodeStepsConfig.ts:11-200`
- **Ne yapıyor:**
  - **v2/v1 protokol otomatik anlaşması:** Önce `GET /api/info` (`2_000` ms, `redirect: 'manual'`, Basic Auth `opencode` + `OPENCODE_PASSWORD` / `OPENCODE_SERVER_PASSWORD`); 404/405 ise v1 `GET /global/health`. Elle başlatılan `opencode serve` her çalışmada rastgele şifre üretir → orkestratör `OPENCODE_PASSWORD` geçmeli.
  - **OpenCode 2.2.5 üretim zaman aşımları:** `SESSION_CREATE_TIMEOUT_MS = 180_000`, `PROMPT_DISPATCH_TIMEOUT_MS = 180_000` (ilk prompt POST'ta eklenti/model kataloğu 6–8 sn soğuk başlar), `PERMISSION_REPLY_TIMEOUT_MS = 15_000` (`3` deneme), `EVENT_CONNECT_TIMEOUT_MS = 30_000` (`3` yeniden bağlanma), `IDLE_WAIT_TIMEOUT_MS = 60_000`. Sunucu gözetmeni: `MAX_RESTART_ATTEMPTS = 3`, `READY_TIMEOUT_MS = 30_000`, `RESTART_BACKOFF_MS = 1_000`, `GRACEFUL_EXIT_MS = 5_000`.
  - **Kritik `findLast` izin kuralı:** OpenCode izin kurallarını sırayla değerlendirir ve **son eşleşeni** uygular (`*` jokerinde bile!). Gözetimsiz koşuda `question: false` ve `doom_loop: false` fail-closed zorunlu; 4 politika (`default`, `disabled`, `read_only`, `execution_setup_online`), ReDoS-siz O(P×R) glob eşleyici.
  - Çökme güvenli `opencode.json` adım tavanı: `0o600` SHA-256 geri yükleme yan dosyasıyla çıkışta/açılışta bayt-bayt geri alır.
- **Neden gerekli:** `core/delegate/choose.js:18-19` `LOCAL_CLIS = ["claude", "codex", "agy", "gemini"]` listesinde **`opencode` hiç yok**; `council.js`'de de yok.
- **Nasıl uyarlanır:** `"opencode"`'u `choose.js` ve `council.js`'ye ekle; sıfır bağımlılıklı `core/delegate/opencode.js` (yerleşik `fetch` ile v1/v2 probe, Basic Auth, `findLast` izin üretici ve cold-boot zaman aşımları) oluştur.
- **Efor:** `M` | **Platformlar:** `opencode`.

### R04-002 — Tohumlanmış Kör Meclis Oylaması, 5×20=100 Rubrik, `minQuorum=2` ve Kırpma Duyarlı Yeniden Deneme
- **Kaynak:** `server/council/{voter.ts:58-107,621-666,quorum.ts:3-50,types.ts:24-25,81-89,135-199,refiner.ts:175-258}`; `server/structuredOutput/voteOutput.ts:24-227`; `server/lib/structuredOutputRetry.ts:13-70`
- **Ne yapıyor:**
  - **Pozisyon önyargısını kırma:** FNV-1a (`2166136261`, `16777619`) + Mulberry32 (`0x6D2B79F5`) ile her oy verene taslakları tekrarlanabilir `{ seed, order }` ile farklı sırada `Draft 1..N` olarak sunar.
  - **Deterministik eşitlik bozma (`selectWinner`):** Asla `Promise.all` varış sırasına bakmaz; sabit üye öncelik sırasıyla bozar; `minQuorum = 2`.
  - **5×20=100 puan kartı doğrulayıcı:** `0..20` tam sayı sınırı, yanlış toplanmış `total_score`'u yeniden hesaplar, `looksLikePromptEcho` ile prompt yankısını ve eksik/yinelenen taslak etiketini reddeder. `steeredByOperator` anonim notu.
  - **`output_truncated` vs `validation_error` ayrımı:** `finish_reason` `/^(length|max[_ -]?tokens?|output[_ -]?limit|token[_ -]?limit)$/i` ise "JSON'ı düzelt" prompt'u **göndermez** (`useStructuredRetryPrompt: true` yalnız `validation_error` için); boş rafinasyonu sessizce kazananla değiştirmez.
- **Neden gerekli:** `core/orchestrate/council.js` yalnızca tek sentez yapıyor (nicel oylama, pozisyon karıştırma ve `minQuorum=2` yok); `agent.js`/`council.js` kesilmiş çıktıyı şema hatası sanıp boşa tur yakabilir.
- **Nasıl uyarlanır:** `core/orchestrate/council.js`'ye isteğe bağlı oylama + FNV-1a/Mulberry32 karıştırma + puan doğrulayıcı ekle; `classifyStructuredFailure` yardımcısını `agent.js` ve `council.js`'de paylaş.
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R04-003 — Ralph-Loop Bağlam Sıfırlama, Hata Özeti Aktarımı, İptal-Onay Bariyeri ve İdempotent Checkpoint
- **Kaynak:** `server/phases/execution/{executor.ts:153-289,455-918,checkpoint.ts:10-130,completionChecker.ts:18-91}`; `shared/profileDefaults.ts:27,36-38`; `server/lib/constants.ts:18-40`; `server/lib/processTree.ts:35-250`
- **Ne yapıyor:**
  - Dış yineleme (`maxIterations = 5`, `perIterationTimeout = 1_200_000` ms) + iç devam + yapısal yeniden deneme (`1`).
  - Worktree'yi `beadStartCommit`'e sıfırlamadan önce en fazla 5 son başarısız araç/test alıntısını (ANSI temizlenmiş, `320` karakter/alıntı, `600` karakter not, `PROMPT_MAX_TIMEOUT_MS = 30_000`) toplayıp bir sonraki temiz oturuma taşır.
  - **İptal-Onay Bariyeri (`executor.ts:856-872`):** Ajan oturumunun gerçekten durduğu onaylanmadan `git reset --hard` yapmaz (hala yazan süreçle yarışmaz).
  - **İdempotent Checkpoint (`checkpoint.ts`):** Test/derleme geçip commit öncesi süreç ölürse görevi baştan koşmak yerine sonlandırmadan devam eder; `<BEAD_STATUS>` görev kimliğine bağlanır (`expectedBeadId`).
  - **Süreç Güvenliği:** `FORCE_KILL_DELAY_MS = 5000`, **`PROCESS_ABANDON_GRACE_MS = 2000`** (Windows'ta torun süreç pipe'ı açık tutarsa sonsuz asılmayı önler), `MAX_COMMAND_OUTPUT_BYTES = 1_000_000`, `readProcessStartToken` (PID yeniden kullanım koruması).
- **Neden gerekli:** `core/delegate/agent.js` `LOOP_STOP=4` sonrası temiz sıfırlama+not aktarımı yapmıyor, `sh()` stdout'u 1MB ile sınırlamıyor; `core/autonomy/recover.js` testi geçmiş ama commit'i kalmış şeridi kurtaramıyor; `core/lib/process.js` PID start token doğrulamıyor.
- **Nasıl uyarlanır:** `agent.js` + `lanes.js`'ye `startCommit` + 5-alıntı not aktarımı + 1MB stdout tavanı; `recover.js`'ye `hazir-checkpoint` kurtarma; `core/lib/process.js`'ye `PROCESS_ABANDON_GRACE_MS=2000` + start token.
- **Efor:** `M` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R04-004 — İşlemsel `.git/index` Geri Alma, TOCTOU-Güvenli Worktree Silme ve 47-Kök Üretilmiş Gürültü Sınıflandırıcısı
- **Kaynak:** `server/git/{indexSnapshot.ts:26-139,worktreeRemoval.ts:8-259,worktreeChanges.ts:15-71,225-249}`; `server/phases/execution/gitOps.ts:122-215`; `server/phases/integration/{candidateFileAudit.ts:21-256,squash.ts:68-250}`
- **Ne yapıyor:**
  - `withGitIndexRollbackAsync`: `git rev-parse --absolute-git-dir` ile `.git/worktrees/<ad>/index` dosyasını geçici dizine kopyalar; `git add`/commit başarısız olursa bayt-bayt geri yükler (snapshot alınamazsa fail-closed).
  - TOCTOU-güvenli worktree silme: `lstatSync(..., { bigint: true })` ile `(dev, ino, birthtimeNs)` doğrular, symlink takip etmez, salt-okunur dosyaları temizler, `git worktree remove` zaman aşımına uğradıysa körlemesine `rmSync` yapmaz.
  - `git status --porcelain=v1 -z` (tırnaklı/Unicode yollar için güvenli) + 47 üretilmiş gürültü kökü + `.env`/`.env.*` (`.env.example`/`.sample` hariç) + `*.log` sınıflandırıcısı.
  - `GIT_ADD_BATCH_SIZE = 100` + izlenmeyen dosya ezilme ön kontrolleri.
- **Neden gerekli:** `core/delegate/train.js:27,44` `-z` olmadan porcelain ayrıştırıyor ve zaman aşımı/symlink koruması olmadan `rmSync` yapıyor; `agent.js`/`lanes.js` başarısız commit'te kirli index bırakabilir.
- **Nasıl uyarlanır:** `core/lib/util.js`'ye `withGitIndexRollback` (~45 satır); `train.js` ve `verify.js`'de `--porcelain=v1 -z` + 47-kök gürültü denetimi + sertleştirilmiş worktree temizliği.
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

### R04-005 — Tek Kaynak Sağlayıcı Hata Taksonomisi ve Devam Edilebilir HTTP Kodları
- **Kaynak:** `server/opencode/{failureSignals.ts:18-40,sessionContinuation.ts:14-143,retryPolicy.ts:11-56}`
- **Ne yapıyor:** ReDoS-siz düz regex üçlüsü (`PERMANENT`, `BILLING`, `TRANSIENT`); devam edilebilir HTTP kodları `{402, 408, 429, 500, 502, 503, 504, 529}` vs edilemez `{400, 401, 403, 404, 413, 422}`; `PENDING_CONTINUATION_TTL_MS = 30 dk`, `MAX_OPENCODE_RETRY_LIMIT = 50` (varsayılan `10`), `MAX_OPENCODE_RETRY_DELAY_MS = 3_600_000` (varsayılan `60_000`).
- **Neden gerekli:** `core/delegate/choose.js` (402/401/403 handoff) ve `agent.js` (retry) hata sınıflandırmasını ayrı yapıyor.
- **Nasıl uyarlanır:** Ortak `classifyProviderError(status, message)` yardımcısını `core/delegate/choose.js` içine taşı.
- **Efor:** `S` | **Platformlar:** `claude`, `antigravity`, `codex`, `opencode`.

---

## Dosya ve Dizin Bazında Karar Tablosu (1.417 / 1.417 Dosya)

| Yol / Dizin | Dosya | Karar | Gerekçe |
|---|---:|---|---|
| `LICENSE`, `THIRD-PARTY-NOTICES.md` | 2 | `kullan` | MIT + 130 izinli bağımlılık doğrulandı. |
| `package.json` | 1 | `desen` | Yığın, `licenses:check`, `verify:no-native-addons`, Node `>=24.19.0`. |
| `server/council/{types,quorum,voter,refiner}.ts` | 4 | `kullan` | FNV-1a/Mulberry32 kör oylama, 5×20=100 rubrik, `minQuorum=2`, boş rafinasyon koruması. |
| `server/council/{drafter,draftUtils,memberControl}.ts` (3), `{members,sessionStop}.ts` (2), `__tests__/*` (9) | 14 | `desen`/`test`/`atla` | Bütçe/deadline/test vektörleri (2 DB yapıştırıcısı `atla`). |
| `server/opencode/{connection,toolPolicy,failureSignals,retryPolicy}.ts` | 4 | `kullan` | OpenCode v1/v2 anlaşma, `findLast` izinler, düz hata taksonomisi, retry sınırları. |
| `server/opencode/{supervisor,permissionGuard,v2Transport,adapter,sessionContinuation}.ts` | 5 | `desen` | Cold-boot `180s` zaman aşımları, sunucu gözetmeni, devam edilebilir HTTP kodları. |
| `server/opencode/` (1 `runtimeConfig.ts` `atla` + 19 yardımcı taşıma/katalog `okunmadı` + 31 `__tests__` `test`) | 51 | `okunmadı`/`test` | Çekirdek sözleşmeler üstteki 9 dosyadan doğrulandı. |
| `server/phases/execution/{executor,checkpoint,completionChecker,gitOps}.ts` + `finalTest/fileEffectsAudit.ts` | 5 | `kullan` | Ralph-loop sıfırlama+not, iptal bariyeri, idempotent checkpoint, `<BEAD_STATUS>`, dosya etkisi denetimi. |
| `server/phases/execution/{opencodeStepsConfig,scheduler}.ts` + `integration/{candidateFileAudit,squash}.ts` | 4 | `desen` | SHA-256 `opencode.json` yan dosyası, aday dosya denetimi, 100'lük squash. |
| `server/phases/` (kalan 121 dosya: `interview`, `prd`, `beads`, `manualQa`, `preflight`, `__tests__`) | 121 | `okunmadı` | LoopTroop'un web uygulaması bilet akışına özgü fazlar. |
| `server/git/{indexSnapshot,worktreeRemoval,worktreeChanges}.ts` | 3 | `kullan` | `.git/index` geri alma, TOCTOU-güvenli silme, 47-kök gürültü + `-z` porcelain. |
| `server/git/{repository,hookPolicy}.ts` (2 `desen`) + diğer 25 (`okunmadı`) | 27 | `desen`/`okunmadı` | CRLF-koruyan ignore, hook politikası; kalanlar `gh` PR sarmalayıcıları & testler. |
| `server/lib/{constants,structuredOutputRetry,processTree}.ts` + `structuredOutput/voteOutput.ts` + `shared/{opencodeAuth,profileDefaults}.ts` | 6 | `kullan` | `PROCESS_ABANDON_GRACE_MS=2000`, `1MB` tavan, `output_truncated` ayrımı, PID start token, puan kartı tamiri, OpenCode auth. |
| `server/workflow/{workBudget,phases/councilDrafts,phases/pipelineRecovery}.ts` + `shared/errorCodes.ts` + `server/io/*` (14) | 18 | `desen` | Duraklatılabilir `WorkBudget`, atomik I/O, standart hata kodları. |
| `server/workflow/` (kalan 86), `server/lib/` (kalan 54), `server/structuredOutput/` (kalan 32), `shared/` (kalan 71) | 243 | `okunmadı` | Hono/SSE/SPA DTO'ları, YAML yardımcıları ve birim testleri. |
| `server/machines/*` (7), `src/*` React SPA (463), `server/{routes,storage,db,log,middleware,sse,cli,assistant,daemon,prompts,ticket,root}` (185), `scripts/` (102), `.github/` (38), kök (19), `public/` (3) | 817 | `atla` | XState v5, React SPA, Hono HTTP daemon, Drizzle SQLite, SSE, CI/paketleme. |
| `tests/` (88) + `server/test/` (11) | 99 | `test` | Vitest entegrasyon/E2E ve test fabrikaları. |

---

## En İyi 3 Alım
1. **OpenCode v1/v2 üretim entegrasyon paketi** (`connection.ts`, `v2Transport.ts`, `toolPolicy.ts`) — `opencode`'u `choose.js` + `council.js` + `core/delegate/opencode.js` ile birinci sınıf platform yapar (`R04-001`).
2. **Ralph-Loop bağlam sıfırlama + 5-alıntı hata aktarımı + iptal-onay bariyeri + idempotent checkpoint + `PROCESS_ABANDON_GRACE_MS=2000`** (`R04-003`).
3. **Sıfır bağımlılıklı Git & Meclis sertleştirme** (`.git/index` geri alma, TOCTOU worktree temizliği, `--porcelain=v1 -z` + 47-kök gürültü filtresi, FNV-1a/Mulberry32 kör oylama, `output_truncated` ayrımı) (`R04-002`, `R04-004`).

## Alınmayacaklar
- React SPA (`src/`), Hono HTTP daemon, Drizzle/SQLite, SSE tekrar tamponu, 31 durumlu XState v5 makinesi, Interview→PRD→ManualQA töreni ve 3.054 satırlık bash ayrıştırıcısı (`permissionGuard.ts`).

## Projenin Hangi Eksiğini Kapatır
- `core/delegate/choose.js` & `opencode.js`: OpenCode'un `LOCAL_CLIS`'te hiç olmaması ve v2 cold-boot/auth/`findLast` tuzakları.
- `core/orchestrate/council.js`: pozisyon önyargısız nicel oylama, `minQuorum=2` ve kesilmiş çıktı ayrımı.
- `core/delegate/train.js` & `lanes.js` & `core/autonomy/recover.js`: kirli `.git/index`, tırnaklı dosya yolları, yarım worktree temizliği, Windows pipe asılması ve testi geçmiş ama commit'i kalmış şerit kurtarma.
