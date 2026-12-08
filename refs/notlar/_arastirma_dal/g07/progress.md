# g07 — İlerleme

Görev: 8 depo (R55, R56, R57, R58, R59, R60, R62, R63) — `refs/notlar/ARASTIRMA_YONERGESI.md` 6 kırmızı çizgisine uygun inceleme.
Durum: **TAMAMLANDI** (8/8). Tarih: 2026-12-09.

| ID | Depo | Lisans | Not dosyası | Hasat | Kayıt | Doğrulama |
|---|---|---|---|---:|---:|---|
| R55 | `LLMLingua` | MIT | `refs/notlar/LLMLingua.md` | `R55-001`..`R55-006` | 6 | `bad=0 miss=0` |
| R56 | `mcp-memory-service` | Apache-2.0 | `refs/notlar/mcp-memory-service.md` | `R56-001`..`R56-006` | 6 | `bad=0 miss=0` |
| R57 | `graphiti` | Apache-2.0 | `refs/notlar/graphiti.md` | `R57-001`..`R57-006` | 6 | `bad=0 miss=0` |
| R58 | `mem0` | Apache-2.0 | `refs/notlar/mem0.md` | `R58-001`..`R58-006` | 6 | `bad=0 miss=0` |
| R59 | `basic-memory` | **AGPL-3.0-or-later (yalnız desen)** | `refs/notlar/basic-memory.md` | `R59-001`..`R59-006` | 6 | `bad=0 miss=0` |
| R60 | `uzi` | MIT | `refs/notlar/uzi.md` | `R60-001`..`R60-005` | 5 | `bad=0 miss=0` |
| R62 | `claude-squad` | **AGPL-3.0 (yalnız desen)** | `refs/notlar/claude-squad.md` | `R62-001`..`R62-005` | 5 | `bad=0 miss=0` |
| R63 | `SWE-bench` | MIT | `refs/notlar/SWE-bench.md` | `R63-001`..`R63-006` | 6 | `bad=0 miss=0` |

**Toplam:** 46 hasat kaydı, 46 benzersiz `dedup_key`, 8 beceri adayı (BA-095..BA-102).
**Çakışma kontrolü:** mevcut `HASAT.jsonl` (114 benzersiz anahtar) ile karşılaştırıldı → 0 çakışma; grup içi 0 çakışma.

## Kırmızı çizgi uyumu
1. **Sıfır uydurma:** her depoda en az 3 gerçek kaynak dosya açıldı ve `dosya:satır` kanıtı yazıldı. Doğrulanamayan hiçbir satır/fonksiyon yazılmadı.
2. **Lisans kilidi:** her depoda önce kök `LICENSE*` okundu. `basic-memory` ve `claude-squad` (AGPL) için `adapt` alanları **sıfırdan yazım** ister, ifadelerde kod kopyalama yok; not dosyalarında uyarı bloğu var.
3. **Salt-okunur:** depo içinde kod çalıştırılmadı, kurulum/ağ isteği yok. Yalnız dosya okuma + kendi JSON doğrulaması.
4. **Kanıtlı hasat:** 46 kaydın tümü gerçek mekanizma/sabit/eşik; boilerplate ("Go kullanıyor", "MCP sunucusu var") hasat edilmedi.
5. **Tekilleştirme:** yeni anahtarlar `kebab-case`; mevcut 114 anahtarla çakışma yok.
6. **Gizlilik:** çıktılarda kişisel yol/e-posta/anahtar yok; yalnız `refs/yenirefs/<depo>/...` görece yolları.

## Dokunulmayan dosyalar
`refs/notlar/HASAT.jsonl`, `refs/notlar/BECERI_ADAYLARI.md`, `refs/notlar/PROGRESS.md`, `refs/notlar/YENI_ENVANTER.md`, `core/`, `bin/`, `tests/`, `skills/`, `yetenekler/` — hiçbiri değiştirilmedi. Git komutu çalıştırılmadı.

## Sorunlar / dikkat
- `uzi` ve `claude-squad` Go/TUI depoları; depo içinde derlenmiş ikili (`uzi`, 51.943 "satır") var — kaynak sayılmadı, `atla` işaretlendi.
- `claude-squad/session/tmux/tmux.go` ve `ui/**` AGPL + tmux bağımlı olduğu için `atla`; desen `session/instance.go` + `storage.go` üzerinden çıkarıldı.
- `mcp-memory-service` 1.880 dosya; inceleme `consolidation/` çekirdeğine odaklandı, `storage/milvus.py` (6.183 satır) `atla`.
- `graphiti`/`mem0`/`SWE-bench` çok sayıda sürücü/parser dosyası barındırıyor; notlarda bu dizinler gerekçeyle `atla/desen` olarak işaretlendi (sessiz atlama yok).
