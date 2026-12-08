# R56 İnceleme Notu: `mcp-memory-service`

- **Kaynak:** `refs/yenirefs/mcp-memory-service` (1.880 dosya)
- **Lisans:** `Apache-2.0` (`LICENSE:1-201`, kök lisansta telif satırı yok; `NOTICE:1-3` "Copyright 2024 Heinrich Krupp", kaynak başlıkları `decay.py:1-13`) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `core/memory/` için **hafıza hijyeni** çekirdeği: tip-bazlı üstel çürüme, benzerlik-bandı çelişki tespiti + supersession, kalite-kademeli unutma/arşivleme ve okuma-yolunun durumu kirletmemesi invariantı.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/mcp_memory_service/consolidation/decay.py` | 321 | `ExponentialDecayCalculator`: `math.exp(-age/retention)`, bağlantı/erişim/kalite çarpanları, korunan taban | **kullan (Apache-2.0)** |
| `src/mcp_memory_service/consolidation/contradictions.py` | 262 | 0.4–0.75 benzerlik bandında çelişki → `mark_superseded_batch` + `contradicts` kenarı | **kullan (Apache-2.0)** |
| `src/mcp_memory_service/consolidation/forgetting.py` | 659 | Kalite-kademeli unutma: 365/180/30–90 gün, arşiv önceliği, silinebilirlik | **kullan (Apache-2.0)** |
| `src/mcp_memory_service/consolidation/base.py` | 209 | `ConsolidationConfig` (retention_periods, eşikler), `is_protected_memory()` | **kullan (Apache-2.0)** |
| `src/mcp_memory_service/consolidation/scheduler.py` | 1251 | APScheduler: horizon cron, `misfire_grace_time=3600`, `MCP_HARVEST_SCHEDULE` aralık çözümü | **desen** |
| `src/mcp_memory_service/consolidation/{clustering,compression,quarantine}.py` | 490-659 | kümeleme/özet sıkıştırma/karantina | **desen / seçmeli** |
| `src/mcp_memory_service/config/quality.py` | — | `MCP_QUALITY_RETENTION_*` varsayılanları (365/180/30/90) | **kullan (sabitler)** |
| `src/mcp_memory_service/storage/milvus.py` | 6183 | Milvus backend (en büyük dosya) | **atla (altyapı)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Tip-bazlı üstel çürüme (`decay.py:92-115`):**
   - `age_days` → `retention_period` (`retention_periods.get(retention_type, 30)`) → `decay_factor = math.exp(-age_days / retention_period)`.
   - `retention_periods` (`base.py:61-74`): `decision=365`, `learning=180`, `pattern=90`, `error=30`, `observation=30`, eski adlar `critical=365`, `reference=180`, `standard=30`, `temporary=7`.
   - Alt-tip çözümü: `get_parent_type()` / `get_stored_parent()` ile `insight → learning` gibi eşleme; DB overlay config'i ezmez (`decay.py:105-112`).

2. **Çarpımsal skor ve taban (`decay.py:118-170`):**
   - `connection_boost = 1 + 0.1 * connection_count` (bağlantı başına %10).
   - `access_boost`: ≤1 gün `1.5`, ≤7 gün `1.2`, ≤30 gün `1.1`, aksi `1.0` (`:262-269`).
   - `quality_multiplier = 1.0 + quality_score * 0.5` → 1.0–1.5 (`:163`).
   - `total = base_importance * decay * connection * access * quality` (`:166`); korunan hafızada `max(total, 0.5)` (`:169-170`).
   - Bağlantı ağı etkisi: `connection_count >= MCP_CONSOLIDATION_MIN_CONNECTIONS_FOR_BOOST` ise kalite `min(1.0, q*boost)` (`:143-160`).

3. **Temel önem etiket tablosu (`decay.py:193-230`):**
   - `critical 2.0`, `important 1.5`, `urgent 1.4`, `reference 1.3`, `project 1.2`, `personal 1.1`, `note 0.9`, `draft 0.8`, `temporary 0.7`; en yüksek etiket kazanır, aralık `[0,2]` kırpılır (`:206`).
   - Neden değerli: `## Karar` / `critical` gibi işaretli hafıza, çürüme ile sessizce silinmez — `ofis/` "asla unutma" listesi bu tabloyla ifade edilebilir.

4. **Çelişki benzerlik bandı (`contradictions.py:24-26`, `:50-63`):**
   - `SIMILARITY_MIN=0.4`, `SIMILARITY_MAX=0.75`, `KNN_K=10` (env ile ayarlanabilir: `MCP_CONTRADICTION_SIM_MIN/MAX/KNN_K`).
   - Yorum (`:1-8`): bant "bağımsız olmak için çok benzer, kopya olmak için çok farklı" bölgedir.
   - Aynı `content_hash` atlanır, tip uyumu `None` joker (`:45-47`), eski/yeni `created_at` ile sıralanır (`:80-84`).
   - **Kendini bulma koruması** (`:73-77`): hafıza komşuları arasında kendini görmüyorsa (retrieval'dan gizlenmiş) hiçbir şeyi supersede edemez — sessizce tüm hafızayı öldürmeyi engeller.
   - Her çift ve her kaybeden en fazla bir kez (`:103-120`); superseded olan ne kazanır ne kaybeder (`:113-115`).
   - Uygulama: `mark_superseded_batch([(newer, older)])` + `store_association(relationship_type="contradicts")` (`:153-164`); `dry_run` varsayılan `True` (`:167`).

5. **Kalite-kademeli unutma (`forgetting.py:110-199`):**
   - `quality >= 0.7` → `MCP_QUALITY_RETENTION_HIGH=365` gün; `0.5–0.7` → `MEDIUM=180`; `<0.5` → `LOW_MIN=30 + (q/0.5)*(LOW_MAX-LOW_MIN)` = 30–90 gün (`config/quality.py:35-38`).
   - `days_since_access > threshold_days` → `old_access`; `> threshold_days * 2` → `archive_priority=1`, `can_be_deleted=True` (`:188-199`).
   - `relevance_score.total_score < relevance_threshold (0.1)` → `low_relevance`, öncelik 2 (`:151-153`).
   - `forgetting_min_age_days=365` alanı config'te tanımlı (`base.py:97`, "floor for forgetting candidate age") — bu dosyada kullanımı görülmedi; uyarlamada "çok genç kaydı unutma" tabanı olarak ele alınmalı.
   - Eylem kümesi: `archived | compressed | deleted | skipped` (`:41-46`), silmek yerine arşiv + denetim izi.

6. **Korunan hafıza tanımı (`base.py:30-52`):**
   - Etiketler: `{critical, important, reference, permanent}`.
   - `memory_type == 'mistake'` ve `metadata.failure_count >= 3` → kanıtlanmış hata deseni korunur (`:44-52`).
   - Neden değerli: `claudevolution` "3 kez tekrarlanan hata" derslerini otomatik arşivden muaf tutabilir.

7. **Okuma yolu durumu kirletmez (`decay.py:287-321`):**
   - `update_memory_relevance_metadata()` yalnız `relevance_score`/`decay_factor` yazar; `memory.touch()` **çağrılmaz** (`:319-320`, "#604").
   - Gerekçe: `updated_at`'i ilerletmek yaş hesabını bozup erişim boost'unu şişirir → skor kendi kendini besleyen döngüye girer.
   - Ayrıca ilişki boost'u yalnız tutma sinyali; arama `quality_score`'su değişmez (`:301-317`, "#1349").

8. **Zamanlayıcı sözleşmesi (`scheduler.py:181`, `:282-301`, `:775-785`):**
   - `misfire_grace_time = 3600` (kaçırılan iş 1 saat içinde telafi).
   - `MCP_HARVEST_SCHEDULE` / `MCP_SYNC_SCHEDULE`: `"6h" | "30m" | "90s" | "6"` (çıplak sayı = saat); boş/`disabled` → iş kurulmaz; geçersiz spec loglanıp atlanır.
   - Horizon cron: `daily` `"HH:MM"`, haftalık `gün "HH:MM"` (`:898-929`).

## 3. Hasat Kimlikleri
- `R56-001`..`R56-006` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-096` (`memory-hygiene-sweep`)
