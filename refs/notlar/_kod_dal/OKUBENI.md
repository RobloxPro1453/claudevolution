# KM1 + KM2 Paralel Kod Protokolü (`evrim/km1-km2`)

Bu klasör, `core/` ve `tests/` üzerinde paralel çalışan alt ajanların **çakışmadan** ilerlemesi için ayrılmıştır.

## 1. Dal ve Git

- Dal: **`evrim/km1-km2`** (ana ajan açtı; `main`'e dokunulmaz).
- Ajanlar **hiçbir git komutu çalıştırmaz**: `add`, `commit`, `checkout`, `switch`, `stash`, `reset` yok.
- Commit ve birleştirme ana ajanda.

## 2. Dosya Sahipliği

Her ajan yalnız kendi listesindeki dosyaları yazar. Listede olmayan bir dosyaya dokunmak yasak. Yeni klasör açarken `core/<alan>/README.md` (>10 satır, yer tutucu değil) eklemek zorunludur; `tests/docs.test.js` bunu denetler.

| Ajan | Yalnız yazabileceği dosyalar |
|---|---|
| `a-metrics` | `core/metrics/blocks.js`, `core/metrics/usage.js`, `core/delegate/slots.js`, `core/autonomy/guard.js`, `tests/km1-metrics-guard.test.js` |
| `b-check` | `core/delegate/verify.js`, `core/check/check.js`, `core/check/pe.js`, `core/orchestrate/council.js`, `tests/km1-verify-check-council.test.js` |
| `c-skills` | `core/skills/registry.js`, `core/skills/lint.js`, `core/skills/verify-receipt.js`, `core/skills/README.md`, `tests/skills-registry.test.js` |
| `d-fleet-pure` | `core/fleet/plugins.js`, `core/fleet/quota-pool.js`, `core/fleet/band-decision.js`, `core/fleet/forecast.js`, `core/fleet/admission-gate.js`, `core/fleet/README.md`, `tests/fleet-pure.test.js` |
| `e-adapters` | `core/adapters/capabilities.js`, `core/adapters/claude.js`, `core/adapters/antigravity.js`, `core/adapters/codex.js`, `core/adapters/opencode.js`, `core/adapters/README.md`, `tests/adapters.test.js` |
| `f-efficiency` | `core/evolve/efficiency-lab.js`, `tests/efficiency-lab.test.js` |
| `g-master-brain` | `core/fleet/master-brain.js`, `tests/master-brain.test.js` *(2. dalga)* |
| `h-project-manager` | `core/fleet/project-manager.js`, `tests/project-manager.test.js` *(2. dalga)* |
| `i-adaptive-interview` | `core/intent/adaptive-interview.js`, `tests/adaptive-interview.test.js` *(2. dalga)* |

Ortak dosyalar (`tests/run.js`, `package.json`, `docs/`, `PROGRESS.md`, `bench/`, `bin/`, `core/lib/`, mevcut test dosyaları) **hiçbir ajana ait değildir**. Gerekiyorsa ana ajana bildir.

## 3. Kod Kuralları

- Node ESM, **yalnız `node:` yerleşikleri ve kendi dosyaları**; yeni npm bağımlılığı yok.
- Ağ isteği yok; testler çevrimdışı.
- `core/` iş mantığı `core/cli/`'yi içe aktarmaz; `core/lib/` yalnız `core/lib/`'e bakar.
- Dosya 1000 satırı geçmez.
- Mevcut kod stiline uy: sade isimler, kısa yorumlar, Türkçe kullanıcı mesajları.
- Her düzeltme/özellik için **yeni** test dosyası yaz; mevcut test dosyalarını düzenleme.
- Testler `tests/harness.js`'deki `test`, `eq`, `ok`, `tmpDir` desenini kullanır.

## 4. Hedefli Test Çalıştırma

Tam takım yavaş (≈285 sn) ve paralelde çakışır. Yalnız kendi test dosyanı çalıştır:

```powershell
node -e "import('./tests/<dosya>.test.js').then(async()=>{const {runAll}=await import('./tests/harness.js');process.exit((await runAll())?1:0)})"
```

## 5. Rapor

Her ajan bitince `refs/notlar/_kod_dal/<ajan>.md` dosyasına kısa rapor yazar:
- Değişen dosyalar
- Eklenen testler ve sonuç (`x/y geçti`)
- Bilinen eksik / `doğrulanamadı`
- Ana ajanın bilmesi gereken arayüz sözleşmeleri (export adları, parametreler)
