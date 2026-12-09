# `ofis-mock` — mockClient raporu (`evrim/km3-ofis-iskelet`)

## Yazılan dosyalar
- `ofis/src/api/mockClient.ts` (tek üretim dosyası; `types.ts` ve `client.ts` değişmedi)

## Dışa aktarımlar
- `export const mockClient: OfficeApi` — `OfficeApi` sözleşmesindeki **21 metot** eksiksiz uygulandı.
- `client.ts` zaten `mockClient`'ı dışa aktarıyor; ek bağlantı gerekmiyor.

## Sahte veri özeti
- **Projeler:** `atlas` (Atlas Paneli, `C:/projeler/atlas`, çalışıyor, öncelikli) ve `nova` (Nova Servisi, `C:/projeler/nova`, duraklatılmış).
- **Motorlar (4):**
  - `claude` Claude Code — Başmimar, `coding`, skor 92 (94/90/78/91).
  - `antigravity` Antigravity — `waiting_quota`, skor 81.
  - `codex` Codex CLI — `reviewing`, skor 84.
  - `opencode` OpenCode — `idle`, skor 76.
  - Her motorda 5s/7g kota yüzdeleri ve göreli ISO sıfırlanma tarihleri var.
- **KPI:** master, fivePct, fiveReset, parallel (3), quality, evolution dolu.
- **Görevler (8):** queued/running/review/done/skipped dağılımı; `task-102` ve `task-108` dosya + hunk + satır düzeyinde `diff` ve `reviewComments` taşıyor.
- **Beceri 9, evrim turu 4, arşiv 3 (payload'lı), genel kural 3.**
- **Onboarding:** 4 motor; Antigravity `installed:false`, `done:false`.
- **Ayarlar:** `theme:"dark"`, `autoStart:true`, `sleepPrevention:false`, `quotaPolicy:"wait"`, `stuckPolicy:"skip"`, `notifications:true`.

## Davranış notları
- `getSnapshot` 120 ms gecikme + `structuredClone` ile derin kopya.
- Mülakat proje başına bellekte tutuluyor. İlk 3 soru; yanıt uzunluğu/anahtar kelime/ek sayısına göre `basit → orta → karmasik` (3→5→7 soru). `q1..q7`, her soruda ≤7 seçenek. Yanıtlar `answer`, `needs`, `scope.v1/v2` alanlarına işleniyor.
- `lockSpecAndStart`: açık soru varsa Türkçe hata fırlatır; yoksa `locked`, FNV-1a tabanlı `specHash`, projeyi `running`, Başmimar'a uygulama görevi.
- `handoffTask`: görevi hedef motora taşır, hedef `coding`, eski motor (Başmimar değilse) `idle`.
- `pauseEngine` → `paused`; `resumeEngine` → `idle` (görev/worktree temizlenir).
- `leaveDeskNote`: notlar `deskNotes` dizisinde tutulur (snapshot'ta görünmez).
- `submitInlineReviews`: boş `id`/`createdAt` tamamlanır, görev `review` + %100.
- `rollbackArchiveEntry`: önce mevcut hâli **yeni arşiv kaydı** olarak ekler (sıfır silme), sonra hedef payload'ı geri yükler (`setting`→settings, `doc`→rules, `evolution`→evolution).
- `triggerKillSwitch`: `{active:true, reason:"Kullanıcı acil durdurma istedi"}`, tüm motorlar `paused`.
- `rescanCliEngines`: Antigravity dahil 4 motoru `installed:true`; `completeOnboarding` → `done:true`.
- `runGeneratedApp`: projeyi `running` yapar ve `{ok:true, message}` döner.

## Doğrulama
- `ofis/node_modules/typescript/bin/tsc -p ofis/tsconfig.json --noEmit` → **çıkış 0** (mockClient dahil tüm `src`).
- Ek olarak esbuild ile geçici bundle alınıp bellek içi duman testi çalıştırıldı: **34/34 kontrol geçti** (proje/motor sayıları, mülakat + kilit, diff/yorum, handoff, arşiv geri alma, kill switch, rescan, onboarding, run app). Test dosyası TEMP'te tutuldu ve silindi; depoya yazılmadı.
- `npm`/`cargo`/`git` komutu çalıştırılmadı.

## Bilinen eksikler
- Gerçek zamanlayıcı yok: kota geri sayımı ve motor durumları elle tetiklenmedikçe sabit kalır (mock doğası).
- `kpis` alanları mutasyonlardan sonra yeniden hesaplanmıyor; sabit örnek değerler.
- Masa notları (`deskNotes`) ve mülakat `attachments` yalnız bellekte; snapshot/`Brief` içine yansıtılmıyor (sözleşmede alan yok).
- `getInterview` bilinmeyen proje kimliğinde hata fırlatır (geçerli proje beklenir).
- `resumeEngine` görev geri yüklemez; sözleşme gereği `idle` durumuna döner.
