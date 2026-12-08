# R20 İnceleme Notu: `teamclaude` (`@karpeleslab/teamclaude` v1.1.33)

- **Kaynak:** `refs/yenirefs/teamclaude` (512 dosya — Node.js `>=20`, `"type": "module"`, **sıfır çalışma zamanı bağımlılığı**)
- **Lisans:** `MIT` (`LICENSE:1-21`, Copyright (c) 2026 KarpelesLab) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** Çoklu-motor / çoklu-hesap kota havuzu (`core/fleet/quota-pool.js`) ve yüksek zekâlı Ofis Yöneticisi / Başmimar (`core/fleet/master-brain.js`) için doğrudan uyarlanabilir saf Node.js beyni.

## 1. Ana Modüller ve Kapsam

| Modül | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/band-decision.js` | 186 | Saf son-kullanım basıncı bantlama (`pressureOf`, `decideBand`) — süresi yaklaşan kotayı önceliklendirir | **kullan (MIT)** |
| `src/forecast.js` | 64 | Tek hesap yanma-hızı projeksiyonu (`forecastWindow`, 14g ufuk) | **kullan (MIT)** |
| `src/fleet-forecast.js` + `src/quota-series.js` | 645 | 15 dk örnekli 7g halka dosya (800 örnek/hesap) + 24s UTC günlük şekilli filo tükenme simülatörü (`allOutAt`, `firstBackAt`, `fleetTimeline`) | **kullan (MIT)** |
| `src/adaptive-distribution.js` | 535 | EWMA yanma-hızı öğrenici (`burnAlpha: 0.3`) + AIMD eşzamanlılık tavanı (`initialConcCap: 6`, `concBackoffTo: 0.75`, `concGrowth: 0.05`) | **kullan (MIT)** |
| `src/admission-gate.js` | 70 | Sınırlı FIFO semafor (`DEFAULT_MAX_QUEUE=64`, `5s` zaman aşımı, `AbortSignal`) | **kullan (MIT)** |
| `src/provider.js` + `src/codex-quota.js` + `src/backend-quota.js` + `src/quota-summary.js` | 1.196 | Sağlayıcı ayrımı (`canServeProvider`: OAuth kilitli, API/3. parti ortak yedek), Codex `300m/10080m ±10%` başlık ayrıştırıcı, DeepSeek/Kimi/Z.ai/Moonshot kota yoklayıcı, plan ağırlıklandırma (`Pro=1, Max5x=5, Max20x/Ultra=20`) | **kullan (MIT)** |
| `src/config.js` | 477 | `writeJsonAtomic` (`0o600`, `fsync`, symlink-güvenli `rename`) + `createStatePersister` (birleştiren tek yazıcı) | **kullan (MIT)** |
| `src/account-manager.js` + `src/server.js` | 15.554 | 4-yönlü 429 sınıflandırıcı, fırtına-rampa (`RAMP_DEFAULTS`), `holdSeconds` bekle-ve-devam, dürüst `retryWait()` | **desen / seçmeli kullanım** |
| `src/mcp.js` + `src/mcp-tools.js` | 964 | Bağımlılıksız Streamable HTTP MCP kontrol düzlemi (`read`/`full` kapısı, `WRITE_QUEUE_DEPTH=8`, gizli bilgi maskeleme) | **desen / isteğe bağlı** |

## 2. Kritik Algoritmalar ve Sabitler

1. **4-Yönlü 429 Sınıflandırması (`server.js:5326-5615`):**
   - *Başlıksız 429:* Hesabı durdurmaz, 1 kez 2000ms sonra tekrar dener.
   - *Genel kota tükenmesi (`5h`/`7d` rejected veya Codex `>=100%`):* `markRateLimited` + anında bayrak devri (failover).
   - *Model-kapsamlı kota (`7d_oi` / Codex aile):* Yalnız bu istek için başka hesaba yönlendirir.
   - *Dakikalık hız sınırı patlaması:* **İmleci döndürmez** (sıcak KV önbelleğini korur!), `pauseAccount(≤60s)` + en fazla 1 boş kardeş sıçraması + aynı hesapta satır-içi bekleme.
2. **Fırtına-Rampa (Thundering-Herd Koruması — `account-manager.js:513-534,1736-1777`):**
   - Yeni devredilen veya duraklamadan çıkan motorda `startConc: 1`, her `250ms`'de `+1` (`windowMs: 30_000`) ile ~4 istek/sn yumuşak açılış.
3. **Dürüst Sıfırlanma Sayacı & `holdSeconds` (`server.js:4911-4952,6804-6899`):**
   - Hesap içi en uzun engel (`max`), filo genelinde en erken açılış (`min`); `holdSeconds` aktifken 60 sn aralıkla erken açılış yoklanır.
4. **Atomik Durum Kalıcılığı (`config.js:80-161`):**
   - `writeJsonAtomic` + `createStatePersister` ile `.evrim/fleet.state.json` Windows'ta çökme/yarış güvenliğiyle saklanır.

## 3. Hasat Kimlikleri
- `R20-001`..`R20-010` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-032` (`fleet-engine-switch` ← `claude-code/skills/switch/SKILL.md`)
