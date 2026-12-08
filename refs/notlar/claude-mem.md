# R26 İnceleme Notu: `claude-mem`

- **Kaynak:** `refs/yenirefs/claude-mem` (4.356 dosya — TypeScript/Bun, çoklu-host eklentisi)
- **Lisans:** `Apache-2.0` (`LICENSE:1-169`; `NOTICE:1-7`, Copyright 2026 Alex Newman) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** Kanca stdout'unu bağlam şişirmeden sığdıran `ContextBudget` (10.000 karakter sert tavan), IDF-ağırlıklı yakın-yinelenme tespiti ve nadir-token veto'su ile hafıza tekilleştirme.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `src/services/context/ContextBudget.ts` | 130 | Kanca çıktısını 10.000 karaktere sığdıran "ölçerek sığdır" bütçeleyici | **kullan (Apache-2.0, atıfla)** |
| `src/services/dedup/idf.ts` | 24 | Düzgünleştirilmiş IDF: `log(1 + N/(df+0.5))` | **kullan (Apache-2.0, atıfla)** |
| `src/services/dedup/tfidfCosine.ts` | 34 | IDF-ağırlıklı TF-IDF kosinüs benzerliği | **kullan (Apache-2.0, atıfla)** |
| `src/services/dedup/idfVeto.ts` | 29 | Nadir ayırt edici token vetosu (Fellegi-Sunter blocking key) | **kullan (Apache-2.0, atıfla)** |
| `src/services/dedup/nearDuplicate.ts` | 75 | Tier-0 exact / Tier-1 candidate sınıflandırma + eşikler | **kullan (Apache-2.0, atıfla)** |
| `src/services/worker/SearchManager.ts` (56 KB), `SessionSearch.ts` (55 KB) | — | Arama orkestrasyonu | **desen (yalnız arayüz; bu turda tüm gövde okunmadı)** |
| `src/services/worker/search/`, `deep-search/` | — | Vektör/FTS/hibrit arama | **atla (bu turda okunmadı; M11 kapsamı)** |
| `src/cli/`, `src/ui/`, `src/web/` | — | CLI/TUI/viewer | **atla (UI katmanı)** |
| `plugin/`, `integrations/`, `install/` | — | Host eklenti paketleme | **atla (mevcut `yetenekler/` kapsamı dışı)** |

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Kanca çıktısı 10K sığdırıcı (`ContextBudget.ts:1-130`):**
   - `CONTEXT_OUTPUT_LIMIT = 10_000` (`9`): Claude Code hook stdout'u bu sınırın bir karakter üstüne çıkarsa bloğu diske yazıp ~2 KB önizleme stub'ı ile değiştirir; model **hiç bağlam almaz** ama hook "başarılı" görünür (sessiz hata).
   - `TERMINAL_BANNER_RESERVE_CHARS = 512` (`18`): terminal önizlemesinin üstüne eklenen satırlar için pay.
   - `fitContextToBudget()` önce render eder; fazla ise `reduceConfig()` sırasıyla tam gözlem anlatıları → son-oturum özeti → son mesaj → oturum sayısını yarıya → gözlem sayısını yarıya düşürür (`56-73`). Sığınca **ikili arama** ile en büyük sığan öneki geri kazanır (`108-126`). Tümü bittiyse `overBudget: true` (`93-97`).
   - Ofis için değer: `yetenekler/` ve kanca çıktıları için "sessizce kesilme" yerine ölçerek sığdırma; tek parça item'lar asla yarıdan kesilmez, blok her zaman iyi-biçimli kalır.

2. **Düzgünleştirilmiş IDF (`idf.ts:1-24`):**
   - `idf(df, n) = log(1 + n / (df + 0.5))` (`17-19`). `df = 0` (korpusda görülmemiş token) `+0.5` ile sonlu ve maksimal kalır.
   - Ofis için değer: hafıza başlıklarında "nadir ama ayırt edici" tokenı (ör. `rdlp-api` vs `rdlp-plugin`) yüksek ağırlıklandırır; saf karakter benzerliğinin ~0.9 yanlış-pozitifini düşürür.

3. **IDF-ağırlıklı kosinüs (`tfidfCosine.ts:1-34`):**
   - `tf = 1` (başlıklar 5-12 token); her taraf IDF vektörüne çevrilir, `dot / sqrt(normA*normB)` döner (`20-34`).
   - Ofis için değer: başlık/kısa metin düzeyinde deterministik, LLM'siz yakın-yinelenme skoru.

4. **Nadir-token vetosu + sınıflandırma eşikleri (`idfVeto.ts:1-29`, `nearDuplicate.ts:49-75`):**
   - `vetoFires()` iki token kümesinin **simetrik farkındaki** herhangi bir tokenın `idf > thetaIdf` olması durumunda birleştirmeyi veto eder (`18-28`).
   - `classifyPair()`: Tier-0 exact normal-form eşleşmesi → sessiz otomatik birleştirme; aksi halde en az `minSharedTokens` (varsayılan 2) ortak token şartıyla `tfidfCosine` hesaplanır; `cosine >= cosineThreshold` **ve** veto ateşlemiyorsa Tier-1 "candidate" (sessiz birleştirme değil, inceleme/LLM hakemine aday) (`59-74`).
   - Varsayılanlar: `CLAUDE_MEM_DEDUP_COSINE_THRESHOLD = 0.80`, `CLAUDE_MEM_DEDUP_IDF_VETO_DF = 10` (`src/shared/SettingsDefaultsManager.ts:910-911`); `SessionStore.ts:4519-4520` bunları `cosineThreshold: 0.8`, `idfVetoDf: 10` olarak okur.
   - Bilinen sınır (tasarım): ayırt edici token **yaygın** ise (`code` vs `security` review) IDF düşük kalır ve veto ateşlemez; bu artık LLM hakem katmanının işi (`idfVeto.ts:13-16`).
   - Ofis için değer: hafıza tekilleştirmesinde "benzer ama farklı iş" başlıklarını yanlışlıkla birleştirmeden aday üretir; hiçbir yerde LLM çağırmadan.

## 3. Hasat Kimlikleri
- `R26-001`..`R26-004` → `refs/notlar/HASAT.jsonl`
- Beceri adayları: `BA-059` (`context-budget-fit`), `BA-060` (`memory-dedup-idf`)
