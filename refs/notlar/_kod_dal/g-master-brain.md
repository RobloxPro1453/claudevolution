# g-master-brain raporu (`evrim/km1-km2`)

## Değişen dosyalar

- `core/fleet/master-brain.js` (YENİ, 980 satır — 1000 satır freninin altında)
- `tests/master-brain.test.js` (YENİ, 446 satır, 37 test)

Başka dosyaya dokunulmadı; git komutu çalıştırılmadı. `core/delegate/`, `core/autonomy/` ve D modülleri yalnız okundu/içe aktarıldı.

## Export sözleşmeleri

### `core/fleet/master-brain.js`

| Export | İmza / dönüş | Not |
|---|---|---|
| `DEFAULTS` | `{ handoffThreshold:85, warmBonus:5, maxParallel:4, maxAttempts:3, repeatLimit:2, onWall:"skip", criticalOnWall:"freeze", verifierCapability:null, verifierLimit:4, verify:true, autoHandoff:true }` | dondurulmuş |
| `WALL_ATTEMPTS` | `3` | duvar eşiği |
| `chooseMaster(engines, opts)` | `{ master, engine, score, handoff, reason, threshold, family, crossFamily, warm:{bonus,engines[]}, ranked[] }` | `band-decision.chooseMaster` + `%85` |
| `planTasks(tasks, engines, opts)` | `{ assignments[], lanes[], queued[], unassigned[], conflicts[], groups[], duplicates[], engines[], maxParallel, lanesUsed, threshold }` | çakışma/bağımlılık birleştir-bul |
| `recoverStuck(task, history, opts)` | `{ task, action:"retry"|"skip"|"freeze", stuck, done, blocked, freeze, handoff, attempts, nextAttempt, waitMs, repeats, repeated, wall, kind, signature, reason, mark }` | `classify429` + `stormRamp` |
| `handoff(from, to, state, opts)` | `{ ok, reason, noop, from, to, fromFamily, toFamily, crossFamily, summary, context, tasks, openTasks, locks, worktrees, payload, receipt, handoffReceipt, lossless, losses }` | derin kopya + sha256 makbuz |
| `pickVerifier(task, engines, opts)` | `{ verifier, engine, family, executor, executorFamily, crossFamily, reason }` | `verifier:null` + gerekçe |
| `MasterBrain` | `new MasterBrain({now, random, settings, registry, currentMaster, currentFamily})`; `tick(snapshot)` | seçim→kurtarma→dağıtım→devir→doğrulama |
| `scopesOverlap(a,b)` | `boolean` | dosya/klasör/glob kapsam yardımcısı |

Motor girdisi (her yerde aynı): `{ id, family?, intelligence, efficiency, quotaHealth, warmContext, quotaUsedPct|usedPct|quota.*, capabilities|skills, signals? }`. Kimlik zorunlu; eksik/geçersiz motor sessizce atlanır. Görev: `{ id, priority(0-9, yüksek önce), files|scope, requires|skills, dependsOn, critical }`.

`MasterBrain.tick` dönüşü: `{ at, tick, engines[], selection, plan, recovery[], blocked[], handoff, verifications[], state:{currentMaster,currentFamily,blocked} }`. Motor listesi dizi değilse `plugins` defterindeki `kind:"engine"` kayıtları okunur. `random` yalnız makbuz `nonce`'unda kullanılır; seçim/dağıtım tamamen deterministiktir.

## Test

Komut:

```powershell
node -e "import('./tests/master-brain.test.js').then(async()=>{const {runAll}=await import('./tests/harness.js');process.exit((await runAll())?1:0)})"
```

Sonuç: **37/37 test geçti (0.0 sn)**.

`tests/architecture.test.js` de koşuldu: **4/4 geçti** (1000 satır freni dahil).

Kapsam: en yüksek skor, `%85` sınırı (84.99 vs 85, tümü tükenmiş), eşitlik determinizmi, sıcak bağlam bonusu, `crossFamily` üç durumu, boş/eksik motor, görev dağıtımı, aynı dosya + bağımlılık şeridi, beceri uyumu, `maxParallel`/queued, öncelik, kota, yük dengeleme, kapsam yardımcısı, tekrar deneme + deterministik bekleme, 3-deneme duvarı, tekrar dedektörü, `freeze`/kritik, tamamlanmış görev, 429 dört sınıfı, sıfır kayıplı devir (JSON turu dahil), noop/eksik motor, çapraz-aile seçimi ve süzgeçleri, boş tick, plugins yedeği, enjekte ayarlar ve tam determinizm.

## Bilinen eksikler / `doğrulanamadı`

1. **`tests/run.js` listesine `master-brain` eklenmedi** (ortak dosya, ana ajanın işi). Yeni test tam takımda koşmaz.
2. `handoff` durumu **bellekte** devreder; `.evrim/fleet.state.json` yazmaz (saf sözleşme). Kalıcılık `quota-pool.loadState/saveState` ile çağıranın işi.
3. Çapraz-aile doğrulama **seçim** düzeyinde; gerçek doğrulama işini çalıştırmaz ve sonucu ölçmez (motor/CLI yok).
4. `planTasks` `maxParallel`'i **aynı anda açılan şerit** sayısı olarak yorumlar; aynı motora birden çok şerit düşebilir. `maxParallel=0` tüm işleri `queued` bırakır.
5. `planTasks` dosya listesini boşluk/virgülle ayırır (`scope` metni gelenekle uyumlu); boşluk içeren dosya yolu tırnaklanmazsa bölünebilir.
6. `chooseMaster` kotayı `band-decision` alanlarından okur; `quota.elapsedMs/windowMs` varsa `forecast` projeksiyonu yalnız `ranked[].projectedPct/willExceed` bilgisi olarak taşınır, `%85` kararını değiştirmez (bilinçli).
7. `pickVerifier` yapan aile bilinmiyorsa `null` döner; `opts.allowUnknownFamily:true` ile aynı motor dışlanır ama aile garantisi verilemez (`crossFamily:null`).
8. Gerçek 4 motorla (Claude/Codex/agy/OpenCode) uçtan uca koşu yapılmadı; `core/adapters/` dosyalarına bağımlı olunmadı.
