# g10 — Grup Özeti (R80–R87)

**Durum:** ✅ TAMAMLANDI
**Dal:** `evrim/arastirma` · **Ajan:** g10 · **Kapsam:** 8 depo (M17–M19 blokları)

## Sayılar

| Ölçü | Değer |
|---|---:|
| Depo | **8** |
| Hasat kaydı | **95** |
| Beceri adayı | **8** (BA-125..BA-132) |
| Doğrulanan JSONL | **8/8** `bad=0, miss=0` |
| Lisans kısıtlı depo (yalnız desen) | **2** (R86, R87) |
| `dedup_key` çakışması | **0** |

## Hasat Dağılımı

| Depo | Hasat | En değerli 3 mekanizma |
|---|---:|---|
| R80 `MetaGPT` | 12 | Bağımlılık graflı `Plan` + topolojik sıralama · tek-görev revizyon protokolü (kuru çalıştırma) · bozuk JSON'u konumla onarma |
| R81 `claude-context` | 12 | Merkle DAG + kök-özet kısa yolu · `CHUNK_LIMIT=450000` + dürüst `limit_reached` · arama sonucu %50 satır-kesişimi tekilleştirme |
| R82 `node-DeepResearch` | 11 | Token-bütçe döngüsü (`budget*0.85`) · kötü-deneme kontenjanı + hata analizi enjeksiyonu · 3 katmanlı JSON kurtarma (JSON→jsonrepair→Hjson) |
| R83 `typescript-sdk` | 12 | `SKILL_LIMITS` 512 dosya / 16 MiB + `sha256:` özet · doğrulama merdiveni "veri olarak" · sembol-anahtarlı görünmez önbellek ipucu |
| R84 `gwq` | 12 | `prune` üç koruması (ana/kirli/dry-run) · `.git` dosyası-dizini ayrımıyla keşif · `(yol, sha256)` güven defteri + symlink reddi |
| R85 `Fabric` | 13 | Tek-geçişli yeniden-taramayan şablon motoru · `InputSentinel` girdi izolasyonu · Windows'a özel depolama-adı reddi (CON/ADS/sondaki nokta) |
| R86 `claude-task-master` | 11 | Çok anahtarlı "sıradaki görev" sıralaması · `<loop-complete>` sentinel'i · TDD RED'de en az bir başarısız test zorunluluğu |
| R87 `claude-code-hooks-mastery` | 12 | Çıkış kodu 2 = engelle · `validate_file_contains` teslim kapısı · `disallowedTools` ile yapısal salt-okunur doğrulayıcı |

## Beceri Adayları

`BA-125` `plan-dependency-graph` · `BA-126` `incremental-index-gate` · `BA-127` `budget-loop-with-giveup` · `BA-128` `skill-bundle-contract` · `BA-129` `worktree-lifecycle-guard` · `BA-130` `template-injection-guard` · `BA-131` `next-task-selection` · `BA-132` `hook-exit-code-contract`

> BA-131 ve BA-132 lisans kısıtlı depolardan türetildi; metin sıfırdan yazılmalı.
> `BA-133`..`BA-134` boş bırakıldı.

## Yeni Ortaya Çıkan Ortak Desenler (gruplar arası)

1. **"Dürüst kısmi başarı"** — R81 `limit_reached`, R86 `coverage yoksa açıkça atla`, R83 `rationale` zorunluluğu: yarım işi "tamam" saymayan üç bağımsız örnek.
2. **"Sert tavan + iki uygulama"** — R82 (`MAX_*` hem zod `.max()` hem runtime), R83 (`SKILL_LIMITS`), R81 (`CHUNK_LIMIT`): sabit tanımlayıp uygulamamak (R80 ToT) anti-desen olarak da belgelendi.
3. **"Hash-pin'li güven"** — R84 `(path, sha256)`, R85 (config+executable çift özet), R81 (snapshot anahtarı): içerik değişti ⇒ güven/önbellek düşer.
4. **"Önce geri düş, sonra patla"** — R80 `parse_code` çit yoksa ham metin, R82 `jsonrepair`/`Hjson`, R85 şablon hatasında varsayılan ad. Karşı örnek: R83 `frontmatter` fail-closed (güvenlik gerektiren yerde geri düşüş **yok**).

## Öneri (ana ajana)

- **Öncelik 1:** R87-001/008/012 + R81-006/007 → `core/autonomy/gates.js` ve `core/lib/hook-protocol.js`. Kanca sözleşmesi + fail-closed + teslim kapısı tek turda uygulanabilir (`effort: S/M`).
- **Öncelik 2:** R85-001..005 (şablon enjeksiyonu) + BA-128/BA-130 → `core/skills/template.js`, `core/skills/contract.js`. `yetenekler/` güvenliği için en yüksek getiri.
- **Öncelik 3:** R86-001/002 + R80-001..003 → `core/orchestrate/next-task.js`, `task-graph.js`. Lisans kısıtı nedeniyle **sıfırdan** yazılmalı.
- **Kaçınılacak:** R87-012 (fail-open kancalar, kullanılmayan `stop_hook_active`, tüm dosyayı yeniden yazan log), R84 §3 (`Registry.save` atomik değil), R80-011 (tanımlı ama uygulanmayan ToT tavanı).

## Kısıt Beyanı

- Git komutu çalıştırılmadı; paylaşılan 4 dosyaya yazılmadı; `core/`, `bin/`, `tests/`, `skills/`, `yetenekler/` dokunulmadı.
- 8 depo için de en az **6 gerçek kaynak dosya** açıldı (R82 en az 8, R83 en az 9); hiçbir inceleme yalnız README'ye dayanmaz.
- Okunmayan alanlar kapsam tablolarında gerekçesiyle ve/veya `doğrulanamadı` etiketiyle belirtildi.
