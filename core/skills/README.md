# core/skills — dinamik beceri kaydı, statik kalite denetçisi ve okuma makbuzu

`yetenekler/` klasörü çalışma anında taranır; yeni bir beceri eklemek **kod değişikliği ve derleme gerektirmez**. Üç modül üç soruyu yanıtlar: *hangi beceriler var* (registry), *hangisi kaliteli* (lint), *seçilen beceri gerçekten okundu ve uygulandı mı* (verify-receipt). Üçü de sıfır LLM, sıfır npm bağımlılığı, sıfır ağ; yalnız `node:` yerleşikleri.

```
yetenekler/
  <kategori>/<ad>/SKILL.md     ← frontmatter: name + description (gövde indekse girmez)
```

Hasat edilen becerilerde frontmatter'ın önünde `<!-- source: ... -->` yorumu olabilir; ayrıştırıcı bunu atlar. `>`, `|`, `>-`, `|-` blok skalerleri ve girintili devam satırları desteklenir.

## registry.js — tarama ve eşleştirme

- `scanSkills(root)` → `{ root, skills, problems }`. Her beceri `{ name, category, path, description, triggers }`; `description` 280 karakterde kırpılır, gövde hiç taşınmaz (token bütçesi).
- `buildIndex(root, { refresh })` → aynı sonuç + `at`; kök başına önbellek, `clearSkillCache()` temizler.
- `parseFrontmatter(text)` → `{ data, body, error }`; bağımlılıksız ayrıştırıcı.
- `detectTriggers(text)` → TR+EN etiketler (`design`, `test`, `migration`, `review`, `accessibility`, ...).
- `matchSkills(task, limit = 3, index)` → en yakın beceriler (`score`: tetikleyici 3, ad 2, açıklama 1 puan).

Bozuk frontmatter **sessizce atılmaz**: eksik `name`/`description`, eşleşmeyen ad, okunamayan dosya `problems` listesinde `E_*` koduyla döner; beceri yine indekste kalır ki denetçi görebilsin.

## Göreve göre kaynak seçimi

`cv kip "<iş>"` kurulumsuz çalışmada da kaynak seçer. `cv select "<iş>" --json` aynı seçiciyi tek başına çalıştırır. `cv intent` metni ve `--apply` ile yazılan niyet kartı önerileri içerir. JSON'da kaynaklar için `cv intent "<iş>" --json --sources` kullanılır. Tarife aktarılan kısa bölüm, kodu yazan modelin ilk mesajına da girer.

`kip --apply`, `intent --apply`, görev ajanı ve kurulu projedeki varsayılan `select`, seçimi Git dışında `.evrim/state/selections/` altına atomik yazar. Anahtar, görev metninin dış boşlukları ve satır sonları düzeltildikten sonraki SHA-256 özetidir. Uzun tarif kendi seçimini alır. `reused` önceki sıralamanın kullanıldığını gösterir. Beceri metni ve araştırma kaydı güncel katalogdan alınır. Değişiklikte eski kararlar `.previous` kopyasına ayrılır. `--limit` ile özel sorgu mevcut kaydı değiştirmez.

```sh
cv select "SQLite migrasyon planı"
cv select "SQLite migrasyon planı" --used dogrulanabilir-plan-tr --file tests/migration.js --evidence "Taşıma sonrası örnek kayıt sayısı korundu"
cv select "SQLite migrasyon planı" --reject R15-002 --reason "Salt okunur prova"
```

`--used` seçilmiş bir beceri adı veya hasat kimliği alır. Commit öncesi Git değişikliği ve dosya özeti denetlenir. Beceri için ayrıca okuma makbuzu doğrulanır. `decisions` içindeki gözlem bir beyandır. Ürün kabulü için davranış ayrıca sınanır. `--reject` gerekçe ister. Son karar aynı kaynak için öncekinin yerini alır.

`select.js` paketli çekirdeği, `skills/library` ve varsa `CV_SKILLS_DIR` veya `yetenekler/` dizinini tarar. Aynı ad için paket önceliklidir. `refs/notlar/HASAT.jsonl` kayıtlarının her biri kaynak kimliği ile aranabilir. R35-002'deki sıra birleştirme fikri, çevrimdışı metin ve görev türü listelerine uygulanır. Varsayılan başlangıç bütçesi üç beceri ve iki yöntemdir. `cv select` ayrıca üçüncü kaydı gösterebilir. Kayıt bir yöntem önerisidir. Lisans ve uyumluluk kullanılacak sürümde ayrıca kontrol edilir.

Dosya yolları paket köküne göredir. `sha256` seçicinin okuduğu sürümü gösterir. Görev raporundaki `References provided` modele iletilen kaynakları listeler. Uygulama iddiası için değişiklik ve davranış kanıtı gerekir. Kayıt veya uygun beceri yoksa iş devam eder.

## lint.js — `agents` R40-003 uyarlaması

`lintSkill(text, { dir, name, known })` tek beceriyi, `lintSkills(root)` tüm ağacı puanlar. Yedi alt-puan ağırlıklarıyla toplanır:

| alt-puan | ağırlık | ne ölçer |
|---|---:|---|
| `frontmatter_quality` | 0.32 | ad, açıklama, tetikleyici kalıbı, 1024 karakter tavanı |
| `orchestration_wiring` | 0.23 | tetikleyici, devir/yerine kullanım, adı geçen beceriler, iş akışı |
| `progressive_disclosure` | 0.14 | `references/` işareti, gövde uzunluğu, başlık sayısı |
| `structural_completeness` | 0.10 | H1, ≥2 H2, "ne zaman" bölümü, kontrol listesi |
| `token_efficiency` | 0.09 | token tahmini (karakter/4), uzun paragraf, tekrar satır |
| `ecosystem_coherence` | 0.06 | ad/dizin uyumu, tek dil, kardeş beceriye atıf |
| `harness_portability` | 0.06 | mutlak yol, `installed_path`, işletim sistemine özel komut, araç adı |

Altı anti-desen her biri **-0.05 çarpan** (taban `0.5`): `OVER_CONSTRAINED` (>15 MUST/ALWAYS/NEVER), `EMPTY_DESCRIPTION` (<20 karakter), `MISSING_TRIGGER`, `BLOATED_SKILL` (>800 satır ve `references/` yok), `ORPHAN_REFERENCE` (var olmayan `references/…`, `assets/…` vb.), `DEAD_CROSS_REF` (ölü başlık bağlantısı veya bilinmeyen `skill:<ad>`). Çit içindeki kod başlık/paragraf sayılmaz (CommonMark farkındalığı).

Dönüş: `{ score, percent, grade, subscores, antiPatterns, findings, lines, tokens }`. `lintSkills` ayrıca `count`, `average`, `worst` (en zayıf 3) verir. 33 beceri ≈ 150 ms; hedef <2 sn.

## verify-receipt.js — 10/10 okuma makbuzu

- `readSkill(name, { root, index })` beceriyi okur, `{ path, sha256, bytes, text }` döner.
- `createReceipt(skillNames, task, { root, index, now, reads })` → `{ version, id, task, at, skills: [{ name, path, sha256, bytes, readAt }], problems, vanilla }`.
- `markApplied(receipt, name, note)` uygulama kanıtını ekler (varsayılmaz, işaretlenir).
- `verifyReceipt(receipt, { requireRead, requireApplied, maxAgeMs, now, root, requiredSkills })` → `{ ok, reasons, message, checked }`.

Ret nedenleri: `E_EMPTY_RECEIPT` / `E_VANILLA_FALLBACK` (sessiz vanilla düşüşü), `E_UNRESOLVED` (istenen beceri okunamadı), `E_SKILL_MISSING`, `E_STALE_CONTENT` (dosya makbuzdan sonra değişti), `E_NOT_READ`, `E_EXPIRED` (varsayılan 30 dk), `E_NOT_APPLIED`, `E_REQUIRED_MISSING`.

## Sınırlar

- Yalnız `yetenekler/` ağacı; proje `.claude/skills/` kopyaları ayrı bir kurulum adımıdır.
- Lint anlamsal kaliteyi değil yapıyı ölçer; LLM hakem gerektiren "iyi mi" sorusu kapsam dışıdır.
- Makbuz okumayı ve içerik değişmezliğini kanıtlar; "doğru uygulandı" iddiası `markApplied` notuna dayanır (LLM'siz sistemde kanıtlanabilir üst sınır budur).
