# R88 İnceleme Notu: `ruflo` (DEV DEPO — çekirdek örnekleme)

- **Kaynak:** `refs/yenirefs/ruflo` (9.567 dosya; bu incelemede **8 kaynak dosya** açıldı — çekirdek `claims` paketi + CLI servisi)
- **Lisans:** `MIT` (`LICENSE:1-17`, Copyright (c) 2024-2026 ruvnet) — **Kod + Desen (atıfla)**
- **Akıllı Ofis Rolü:** `core/fleet/claims/*` için 9 durumlu iş çalma makinesi, geçiş tablosu, bayat/blok/ilerleme korumalı çalma eşikleri, yük dengeleme ve HLC tabanlı toplam sıra; ayrıca "sahipsiz işi kim alır" kararını deterministik verir.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `v3/@claude-flow/claims/src/domain/types.ts` | 826 | `ClaimStatus` (9 durum), `Claimant`, `IssueClaim`, `WorkStealingConfig` + varsayılanlar | **kullan (MIT)** |
| `v3/@claude-flow/claims/src/domain/rules.ts` | 526 | Saf kural fonksiyonları: kapasite, geçiş tablosu, çalınabilirlik, devir (handoff) | **kullan (MIT)** |
| `v3/@claude-flow/claims/src/application/claim-service.ts` | 753 | `claim/release/handoff/updateStatus/expireStale/autoAssign` | **kullan (MIT)** |
| `v3/@claude-flow/claims/src/application/work-stealing-service.ts` | 825 | `markStealable/steal/contest/resolve`, olay yayını | **kullan (MIT)** |
| `v3/@claude-flow/claims/src/application/load-balancer.ts` | 840 | Ortalama yük, aşırı/düşük yük eşikleri, handoff ile taşıma | **kullan (MIT)** |
| `v3/@claude-flow/claims/src/infrastructure/claim-repository.ts` | 360 | Bellek-içi `claims` + `issueIndex` + `claimantIndex` | **kullan (MIT)** |
| `v3/@claude-flow/claims/src/infrastructure/hlc.ts` | 198 | Hibrit mantıksal saat, 30 sn skew guard, toplam sıra | **kullan (MIT)** |
| `v3/@claude-flow/cli/src/services/claim-service.ts` | 1.139 | Dosya kalıcı (`claims.json`), `rebalance`, `expireStale`, GitHub senkronu | **kullan (MIT)** |
| `v3/@claude-flow/claims/src/api/{mcp-tools,cli-commands}.ts` | — | MCP/CLI yüzeyi; iş mantığı yukarıdaki servislerde | **atla (sarmalayıcı)** |
| `v3/@claude-flow/{memory,hooks,guidance,security,shared}` | — | AgentDB/HNSW, kancalar, politika motoru, güvenlik; bu bulgular için gerekli değil | **atla (kapsam dışı)** |
| `plugins/`, `plugin/`, `ruflo/`, `phone-host/` | 3.400+ | Eklenti/danışma/telefon köprüsü kodu; claim çekirdeğiyle ilgisiz | **atla (gerekçe: dev katalog)** |
| `crates/`, `verification/`, `tests/` | — | Rust yardımcıları, doğrulama koşucuları, testler; mekanizma kanıtı servislerden alındı | **atla** |
| `docs/adr/ADR-101, ADR-325/326` | — | Federated claims/kapasite düzlemi tasarımı; kod karşılığı bu turda izlenmedi | **doğrulanamadı (sonraki tur)** |

**Kapsam notu:** 9.567 dosyanın tamamı okunmadı; kural gereği yalnız `claims` çekirdeği ve onu tüketen CLI servisi örneklendi. Yukarıdaki "atla" satırları gerekçeli; federasyon ADR'leri ile `mcp-tools/cli-commands` uyarlaması bu hasatta **iddia edilmedi**.

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **9 durumlu yaşam döngüsü + iki geçiş tablosu (`types.ts:32-41`, `rules.ts:100-174`):**
   - `ClaimStatus = active | pending_handoff | in_review | completed | released | expired | paused | blocked | stealable`.
   - "Aktif" sayılanlar: `active, paused, blocked, pending_handoff, handoff-pending, in_review, review-requested` (`isActiveClaim`).
   - `getOriginalStatusTransitions`: `completed/released/expired` terminal (boş liste); `stealable → active|completed`; `pending_handoff → active|completed`.
   - `getExtendedStatusTransitions` (ADR-016): `active → paused|blocked|handoff-pending|review-requested|stealable|completed`, `review-requested → active|completed|blocked`.
   - `canTransitionStatus`: aynı duruma geçiş **her zaman geçerli** (no-op); aksi halde iki tablodan biri kabul etmeli, yoksa `INVALID_STATUS_TRANSITION`.

2. **Çalınabilirlik eşikleri ve ilerleme koruması (`types.ts:329-370`, `rules.ts:183-286`):**
   - `DEFAULT_WORK_STEALING_CONFIG`: `staleThresholdMinutes = 30`, `blockedThresholdMinutes = 60`, `overloadThreshold = 5`, `gracePeriodMinutes = 10`, `minProgressToProtect = 75`, `contestWindowMinutes = 5`, `allowCrossTypeSteal = true`, çiftler `[coder,debugger]`, `[tester,reviewer]`.
   - `canMarkAsStealable`: `stealable/completed/released` → `null`; son etkinlikten `>= 30 dk` → `"stale"`; `blockedAt` + `blockedReason` ve `>= 60 dk` → `"blocked"`.
   - `canStealClaim`: durum `stealable` veya `stealInfo` yoksa `NOT_STEALABLE`; `now < stealableAt` ise `IN_GRACE_PERIOD`; `progress >= 75` ise `PROTECTED_BY_PROGRESS`; kendi işini çalma `UNAUTHORIZED`; açık itiraz `CONTEST_PENDING`.
   - `requiresStealContest`: `stale/timeout/manual` nedenlerinde **itiraz yok**; `progress > 0` ise itiraz gerekir.
   - Kapasite: `maxConcurrentClaims ?? 5`; `currentWorkload >= 100` ise `CLAIMANT_AT_CAPACITY`.

3. **Çalma yürütümü + itiraz penceresi (`work-stealing-service.ts:250-348`):**
   - `steal()` sırası: kayıt var mı → `stealInfo` var mı → açık itiraz var mı → grace period → ilerleme koruması → çapraz-tip kuralı → **hırsız aşırı yüklü mü** (`countByAgentId >= overloadThreshold` → `STEALER_OVERLOADED`).
   - Başarılı çalmada sahiplik devredilir, `stealInfo/stealableAt` temizlenir ve `contestInfo.windowEndsAt = now + 5 dk` yazılır.
   - Eski sahip bu pencerede itiraz edebilir; çözüm `queen | human | timeout` otoritesine bağlı (`ContestResolution` tipi).
   - `getStealable()` aynı filtreleri uygular (grace + ilerleme + tip), yani "listelenen ama çalınamayan" iş üretmez.

4. **Hibrit mantıksal saat ve skew guard (`hlc.ts:19-198`):**
   - `DEFAULT_MAX_SKEW_MS = 30_000`.
   - `now()`: duvar saati ilerlediyse `physicalMs = wall, logical = 0`; ilerlemedi/geri gittiyse `physicalMs = last, logical++`.
   - `update(received)`: `received.physicalMs > wall + 30_000` ise `HlcSkewError` — **yerel saat ileri atılmaz** (bozuk eş düğüm tüm zaman çizelgesini kirletmesin).
   - `compareHlc`: `physicalMs → logical → nodeId` sözlüksel; düğümler arası **toplam sıra**.
   - Tek düğümde `logical = 0` ve `physicalMs` duvar saatiyle aynı → mevcut `Date` tabanlı çağrılara geçiş bozulmadan yapılabilir.

5. **Yük dengeleme: 1.5x / 0.5x / %25 (`load-balancer.ts:325-344`, `cli/src/services/claim-service.ts:617-669`):**
   - `DEFAULT_REBALANCE_OPTIONS`: `maxProgressToMove = 25`, `preferSameType = true`, `overloadThreshold = 1.5`, `underloadThreshold = 0.5`, `maxMovesPerRebalance = 10`, `useHandoff = true`.
   - Algoritma: ajan tipi başına ortalama kullanım → `> 1.5x` aşırı, `< 0.5x` düşük → aşırının `progress < 25` işlerini ilerleme artan sırada → kapasitesi olan düşük ajana **handoff** öner.
   - Doğrudan yeniden atama yok; devir kaydı ve kabul/ret akışı korunur.

6. **Süre aşımı temizliği (`cli/src/services/claim-service.ts:707-716`):**
   - `expireStale(maxAgeMinutes?)`: eşik verilmezse `config.staleThresholdMinutes` (30).
   - `stealable` ve `completed` atlanır; yaş `statusChangedAt`den dakika cinsinden hesaplanır.
   - Terminal durumdaki işi "süresi geçti" diye ikinci kez kapatmaz.

7. **Bellek-içi dizinler ve yarış penceresi (`claim-repository.ts:34-116`, `claim-service.ts:159-240`):**
   - Üç indeks: `claims: Map<ClaimId, ...>`, `issueIndex: "issueId:repo" -> claimId`, `claimantIndex: claimantId -> Set<ClaimId>`.
   - `findByIssueId` yalnız **aktif** durumdaki kaydı döndürür; `save()` indeksleri günceller, `delete()` temizler.
   - **Gözlem (risk):** `claim()` önce `findByIssueId` + `countByClaimant` okuyup sonra `save()` yazıyor; bu serviste sürüm/`expectedVersion` karşılaştırması görülmedi. İki eşzamanlı `claim()` aynı işi alabilir. Bu yüzden uyarlamada "oku-sonra-yaz" yerine iyimser kilit (version alanı + compare-and-set) şart; aksi halde `R88-007` uygulanmamalı. Deponun federasyon katmanında (`federated-claim-repository.ts`) ayrı bir çözüm olup olmadığı **doğrulanamadı**.

## 3. Hasat Kimlikleri
- `R88-001`..`R88-007` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-071` (`claim-steal-protocol`)
