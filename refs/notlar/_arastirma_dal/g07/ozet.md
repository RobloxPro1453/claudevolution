# g07 Grup Özeti — Hafıza, Bağlam ve Worktree Tamamlayıcıları

**Kapsam:** R55 `LLMLingua`, R56 `mcp-memory-service`, R57 `graphiti`, R58 `mem0`, R59 `basic-memory`, R60 `uzi`, R62 `claude-squad`, R63 `SWE-bench` (8 depo).
**Sonuç:** 46 hasat (`R55-001`..`R63-006`), 8 beceri adayı (`BA-095`..`BA-102`), 8 inceleme notu. Tüm JSONL dosyaları kendi doğrulamasından `bad=0, miss=0` ile geçti.

## Ne bulundu (tema bazında)

### Bağlam sıkıştırma (R55)
- Üç kademeli pahadan-uca budama (bağlam → cümle → token) ve **dağılım yüzdelik eşiği** — sabit eşiğin kalibrasyon sorununu çözer.
- KV-cache farkındalıklı kırpma: baş/son sabitlenir, yalnız orta bölge atılır (`cache_bos_num=10`, `prefix_bos_num=100`).
- Zorunlu token/korunan segment (`force_tokens`, `force_reserve_digit`, `drop_consecutive`, `strict_preserve_uncompressed`).
- Kısa yol: `ofis/` `core/context/condenser.js` bu dört mekanizmayla LLM'siz çalışabilir.

### Hafıza hijyeni (R56, R57, R58, R59)
- **Çürüme:** tip bazlı `exp(-yaş/retention)` + bağlantı/erişim/kalite çarpanları; korunanlarda taban 0.5.
- **Çelişki:** 0.4–0.75 benzerlik bandı, "kendini bulma" koruması, `superseded_by` ile kapatma (silme değil).
- **Unutma:** kalite kademeleri (365/180/30–90 gün) + arşiv önce, silme sonra; `failure_count≥3` hata dersleri dokunulmaz.
- **Tekilleştirme:** tam ad → MinHash/LSH (Jaccard ≥0.9) → yalnız kalanlar LLM. Entropi kapısı kısa/jenerik adları fuzzy yoldan çıkarır.
- **Karar:** ADD/UPDATE/DELETE/NONE + küçük tamsayı kimlik maskeleme (anti-hallucination) + içerik hash'i.
- **Zaman:** bitemporal kenar geçersizleştirme (Graphiti) ve `@geçerli[..)` niteleyicisi (basic-memory) — silmeden "artık geçersiz" işaretleme.
- **Invariant:** skorlama okuma yoludur; `updated_at` ilerletilmez.

### Worktree / süreç defteri (R60, R62)
- `state.json` tek defter **ama** canlılık tmux/süreç sorgusundan doğrulanır (state tek başına güvenilmez).
- Pause = kirliyse commit → ayır → worktree sil → prune; Resume = dal çakışması reddi + geçerli worktree'ye dokunmama.
- Orphan worktree kurtarma yolu (git komutu denemeden dizini temizle + prune + `paused`).
- Pane SHA-256 ile takılma tespiti; beyaz liste onay istemlerine otomatik Enter.

### Bench kabulü (R63)
- Çift kapı: F2P=1 **ve** P2P=1 → FULL; F2P'de SKIPPED başarısız, P2P'de nötr.
- Sahte-geçme savunması: `SUITE_RAN` sıfır-olmayan sayı kanıtı + çıkış kodu çapraz kontrolü.
- Ayrıştırıcı kaydı (registry) ile çatı başına parser; instance başına 1800 s timeout, ≤ %75 çekirdek eşzamanlılık.

## Öneri sırası (etki/maliyet)
1. **BA-102** `bench-f2p-p2p-gate` — bench'in bugünkü en büyük açığı (sahte yeşil), `effort: S`.
2. **BA-095** `context-condense-protocol` — kota/bağlam maliyetini doğrudan düşürür.
3. **BA-100** `prompt-autopilot-reconcile` + **BA-101** `worktree-pause-resume-ledger` — paralel ajan operasyonunda kilit taşı; BA-100 `risk: yuksek` (beyaz liste şart).
4. **BA-096/097/098** — hafıza çekirdeği; birbirini tamamlar, sırayla eklenebilir.
5. **BA-099** — yalnız desen (AGPL); kilit + geçerlilik niteleyicisi.

## Lisans uyarıları
- `basic-memory` **AGPL-3.0-or-later**, `claude-squad` **AGPL-3.0** → notlar ve hasat kayıtları yalnız **kavramsal desen**; `adapt` adımları sıfırdan yazımı söyler, kod kopyalama yok.
- `mcp-memory-service`, `graphiti`, `mem0` **Apache-2.0** → kod + desen, atıfla.
- `LLMLingua`, `uzi`, `SWE-bench` **MIT** → kod + desen, atıfla.

## Rezerv
- g07 bloğunda **BA-103, BA-104** kullanılmadı (8/10).

## Dosyalar
- Notlar: `refs/notlar/{LLMLingua,mcp-memory-service,graphiti,mem0,basic-memory,uzi,claude-squad,SWE-bench}.md`
- Hasat: `refs/notlar/_arastirma_dal/g07/hasat/R{55,56,57,58,59,60,62,63}.jsonl`
- Beceri: `refs/notlar/_arastirma_dal/g07/beceri_adaylari.md`
- İlerleme: `refs/notlar/_arastirma_dal/g07/progress.md`
