# R29 İnceleme Notu: `okf-agent-memory`

- **Kaynak:** `refs/yenirefs/okf-agent-memory` (299 dosya — Go CLI + MCP sunucu, OKF v0.3)
- **Lisans:** `MIT` (`LICENSE:1-17`, Copyright (c) 2026 sknr and the OKF Memory Contributors) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** Git-yerel, dosya-tabanlı hafıza için **güven katmanı (trust)**, `superseded_by`/`stale_after` yaşam döngüsü, insan-doğrulama sahteciliği koruması ve kod-kayması (`code_refs`) tespiti.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `pkg/okf/types.go` | 163 | `Concept` şeması: `superseded_by`, `governance`, `code_refs`, `stale_after`, `verified`, `sources` | **kullan (MIT)** |
| `pkg/okf/provenance.go` | 174 | Trust tier (`unverified`/`machine-confirmed`/`human-reviewed`), sahte insan doğrulama koruması, write-protection | **kullan (MIT)** |
| `pkg/okf/freshness.go` | 459 | Git-yerel son-dokunma, toplu `git log`, frontmatter fallback, `code_refs` kayma tespiti | **kullan (MIT)** |
| `pkg/okf/mutate.go` | 31 KB | `ResolveStaleAfter()` (göreli süre → tarih), mutasyon güvenliği | **kullan (MIT)** |
| `pkg/okf/validator.go` | 17 KB | `stale_after` doğrulama/uyarı, semantik doğrulama | **kullan (MIT)** |
| `pkg/okf/parser.go` (30 KB), `bundle.go` (25 KB), `mcp.go` (27 KB) | — | Ayrıştırma/paket/MCP | **desen (arayüz; tüm gövde okunmadı)** |
| `pkg/sync/`, `pkg/vault/`, `pkg/registry/` | — | Senkron/şifreli kasa/registry | **atla (bu turda okunmadı; M11/M12 kapsamı)** |
| `cmd/`, `internal/cli/`, `packaging/` | — | CLI komut yüzeyi | **atla (CLI)** |
| `benchmarks/`, `examples/` | — | Ölçüm/örnek | **atla (doğrulama)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Zaman-duyarlı güven katmanı (`provenance.go:18-88`):**
   - Sabitler: `TrustTierUnverified = "unverified"`, `TrustTierMachineConfirmed = "machine-confirmed"`, `TrustTierHumanReviewed = "human-reviewed"` (`20-22`).
   - `CurrentVerifications()` yalnız `by` geçerli aktör (`IsValidActor`) + `at` geçerli zaman damgası olan ve `verified.at >= generated.at` koşulunu sağlayan olayları "güncel" sayar; `generated.at` bozuksa **hiçbir doğrulama güncel sayılmaz** (`28-59`).
   - `TrustTier()`: güncel olay yoksa `unverified`; herhangi biri insan ise `human-reviewed`; yalnız insan-dışı doğrulamalar varsa `machine-confirmed` (`66-77`).
   - Ofis için değer: hafıza kaydının "kim ne zaman doğruladı" bilgisini **tazelikle** birleştirir; eski insan onayı yeni üretilmiş içeriği otomatik aklamaz.

2. **İnsan-doğrulama sahteciliği ve write-protection (`provenance.go:90-174`, `types.go:68-94`):**
   - `ensureNoForgedHumanVerification()`: insan-dışı aktör, daha önce kayıtlı olmayan bir `verified: {by: human/...}` eklemeye çalışırsa reddeder (`96-110`). Not: aktör kendi beyanıdır; MCP gibi aktörü seçemeyen çağıranları ve kazara/enjeksiyonla sahteciliği korur, CLI `--actor`'ı kimlik doğrulamaz (`93-95`).
   - `ensureWriteAllowed()`: `x-okf-memory-protected: true` veya mevcut `governance: hold` olan kavram, insan-dışı aktörce değiştirilemez/`hold`'dan düşürülemez; `ErrProtectedConcept` döner (`144-174`).
   - `EffectiveGovernance()`: açık değer yoksa `convention/` ile başlayan ID'ler `constraint`, diğerleri `context` (`types.go:51-66`).
   - Ofis için değer: ajanın kendi hafızasına "insan onayladı" yazmasını ve insan-kilitli kuralı düşürmesini engelleyen iki katmanlı kapı.

3. **`stale_after` çözümü ve doğrulaması (`mutate.go:95-135`; `validator.go:289-299`):**
   - `ResolveStaleAfter()` girdiyi `YYYY-MM-DD`, ISO 8601 timestamp veya **göreli süre** (`14d`, `2w`, `3m`, `90d` — `ParseRelativeDuration`) olarak kabul eder; timestamp UTC tarihe normalize edilir (`116-127`).
   - Boş string `""` anahtarı **temizler**; newline ve `---` reddedilir (frontmatter kaçış önlemi) (`101-114`).
   - Geçmiş tarih hata değil **uyarı** üretir (`129-133`). `validator.go`: `stale_after` `YYYY-MM-DD` değilse uyarı; `today >= stale_after` ise `StaleCount++` + "concept is stale"; `StaleWithin` içindeyse "will become stale soon" (`289-299`).
   - `types.go:40` alanı `stale_after` olarak tanımlar. **`review_after` bu sürümde bulunamadı → doğrulanamadı.**
   - Ofis için değer: "90d" gibi insan-dostu göreli süreyi kalıcı tarihe çevirir; bayat hafızayı sessizce doğru saymak yerine uyarı üretir.

4. **Git-yerel tazelik ve kod-kayması (`freshness.go:26-125`, `314-459`):**
   - `StalenessInfo { last_touched_at, commit, provider }`; `provider` `"git"` veya `"frontmatter"` (`29-33`).
   - `gitLogLastCommits()` tek toplu `git log --format=... --name-only -- <pathspecs>` çağrısıyla her dosyanın son commit'ini çıkarır; `gitLogTimeout = 10 * time.Second` (`21-24`, `190-258`).
   - Git yoksa/başarısızsa `FrontmatterStaleness()` `generated.at` veya dosya mtime (UTC RFC3339) kullanır (`41-64`).
   - `checkGitCodeDrift()`: `code_refs` dosyalarının son commit zamanı, kavramın `last_touched_at`'inden **yeniyse** uyarı üretir; mutlak yol ve `..` kaçışları atlanır (`314-459`).
   - Ofis için değer: "kod değişti ama hafıza notu güncellenmedi" kaymasını LLM çağırmadan git geçmişinden yakalar.

5. **`superseded_by` yaşam döngüsü (`types.go:36-42`):**
   - `Concept.Status` (`draft|stable|deprecated`) ve `SupersededBy` (`OKF v0.3 §5.4 replacement concept path`) alanları birlikte tanımlı (`36-37`). Eski bilgi silinmek yerine "şununla değiştirildi" işaretiyle korunur.
   - Ofis için değer: geri getirmede eski kaydı tamamen atmak yerine yönlendirme yapılabilir; çelişki tespitinde "güncel olan hangisi" sorusuna dosya-içi cevap verir.

## 3. Hasat Kimlikleri
- `R29-001`..`R29-005` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-063` (`trust-tier-freshness`)
