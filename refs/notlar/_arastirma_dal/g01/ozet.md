# g01 Grup Özeti

## Kapsam
- Taranan depo: **6** (`R19` claude-auto-retry, `R23` mini-swe-agent, `R24` claude-code-hooks, `R25` superpowers, `R30` codex, `R41` skills)
- Toplam hasat: **47** (R19: 10, R23: 8, R24: 8, R25: 8, R30: 7, R41: 6)
- Beceri adayı: **8** (`BA-035`..`BA-042`)

## Lisans Durumu
- `R19`, `R23`, `R24`, `R25` → **MIT** (kod + desen, atıfla)
- `R30` → **Apache-2.0** (kod + desen, atıfla; `NOTICE:1-2` Copyright 2025 OpenAI)
- `R41` → **NO_ROOT_LICENSE** (kök LICENSE yok; `skills/skill-creator/LICENSE.txt` Apache-2.0 olsa da yönerge gereği **YALNIZ DESEN**; hasat `license` alanı `NO_ROOT_LICENSE`)

## Doğrulama
- 6 JSONL dosyasının her biri OKUBENI §6 komutuyla ayrı ayrı doğrulandı: **bad=0, miss=0**.
- Çapraz kontrol: 47 kayıtta **dupIds=0**, **kendi içinde dedup_key çakışması=0**, mevcut `HASAT.jsonl` anahtarlarıyla **çakışma=0**.

## Eksik / Risk / Dikkat
- `R30 codex` bir **dev depodur**; 10.798 dosyanın tamamı okunmadı. `tui/`, `app-server/`, `cli/`, `exec/`, `plugin/`, `memories/`, `protocol/` alanları **okunmadı — dev depo örneklemesi** olarak işaretlendi. Ayrıca bu kopyadaki `rollout_budget/work_gate.rs` büyük ölçüde **stub**; gerçek üretim politikası doğrulanamadı (notta açıkça yazıldı).
- `R41 skills` yalnız **desen** olarak hasat edildi; kod kopyalama önerilmedi.
- `R25 superpowers` 15 becerinin tamamı değil, 4 kod dosyası + 2 SKILL.md örneklendi.
- Hiçbir git komutu çalıştırılmadı; `core/`, `bin/`, `tests/`, `skills/`, `yetenekler/` dosyalarına dokunulmadı. Yalnız izin verilen not/hasat/progress/özet dosyaları yazıldı.
