# R33 İnceleme Notu: `gepa` (`GEPA — Genetic-Pareto Self-Evolution`)

- **Kaynak:** `refs/yenirefs/gepa` (608 dosya)
- **Lisans:** `MIT` (`LICENSE:1-7`, Copyright © 2025 Lakshya A Agrawal) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** **"Kendi cıvatasını sıkan robot"** (`core/evolve/efficiency-lab.js`) için çok boyutlu Pareto öz-evrim, ham izden (ASI) öğrenme, 3-yönlü aday birleştirme ve aşırı-optimizasyon koruması.

## 1. Ana Modüller ve Kapsam

| Dosya | İşlev | Durum |
|---|---|---|
| `src/gepa/core/adapter.py` + `optimize_anything_adapter.py:876-905` | `EvaluationBatch` (`trajectories`, `objective_scores`) + `SideInfo` ASI şeması + `make_reflective_dataset()` | **kullan (MIT)** |
| `src/gepa/gepa_utils.py:54-135` + `core/state.py:918-969,1038-1059` | Hibrit Pareto sınırı (`instance` + `objective`), `remove_dominated_programs`, frekans-ağırlıklı Pareto seçici | **kullan (MIT — ~55 satır JS)** |
| `src/gepa/proposer/reflective_mutation/reflective_mutation.py:289-724` + `instruction_proposal.py:43-121` | 2-aşamalı minibatch→valset mutasyon, `skip_perfect_score`, round-robin bileşen seçimi, kesilme-korumalı çit ayrıştırıcı | **kullan (MIT)** |
| `src/gepa/proposer/merge.py:27-298` + `core/engine.py:1031` | Ortak-ata 3-yönlü bileşen birleştirme (`MergeProposer`) + 3-kovalı katmanlı doğrulama (`new_sum >= max(parent_sums)`) | **kullan (MIT — ~90 satır JS)** |
| `src/gepa/utils/stop_condition.py:13-230` + `oa/budget.py:1-87` + `core/state.py:385-400,600-746` | Çift bütçe (eval vs USD), `CompositeStopper`, bölünmüş `EvaluationCache`, atomik `iterations/` + `pareto/` arşivi | **kullan (MIT)** |
| `.claude/skills/gepa-optimize-anything/SKILL.md` | Bütçe boyutlandırma + anti-reward-hacking & sinyal doygunluğu denetim listesi | **beceri adayı (`BA-033`)** |

## 2. Akıllı Ofis'te Çözdüğü Kritik Problem ("Eldeki Bulgurdan Olmama")

- **Sert Kalite Tabanı + Çok Boyutlu Pareto:** Her hedef (`passRate`, `trapFree`, `invTokens`, `invLatency`) ayrı Pareto kovasıdır. Token kısarken kaliteyi/işlev tamlığını düşüren bir aday asla yüksek kaliteli adayı ezemez.
- **Sıfır Silme Arşivi:** Her evrim turu atomik olarak `.evrim/lab/iterations/<id>/` ve `pareto/front.json` altına yazılır; geçmişte neyin neye sebep olduğu her zaman analiz edilebilir.
- **`bench/` Dokunulmazlığı:** Arama döngüsü `bench/` çekirdeğini asla değiştiremez; yalnızca hızlı minibatch'i geçen, tekilleştirilmiş adaylarda tam `cv bench --json` çalıştırılır.

## 3. Hasat Kimlikleri
- `R33-001`..`R33-005` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-033` (`efficiency-lab-pareto`)
