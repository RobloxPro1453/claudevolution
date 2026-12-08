# g09 Grup Özeti — Yansıma, Prompt Optimizasyonu ve Durumlu Orkestrasyon (R72–R79)

## Kapsam

| R | Depo | Dosya | Lisans | Hasat | Not |
|---|---|---:|---|---:|---|
| R72 | `self-refine` | 114 | Apache-2.0 | 5 | `self-refine.md` |
| R73 | `textgrad` | 108 | MIT | 5 | `textgrad.md` |
| R74 | `PromptWizard` | 104 | MIT | 5 | `PromptWizard.md` |
| R75 | `ReWOO` | 74 | MIT | 5 | `ReWOO.md` |
| R76 | `OpenManus` | 145 | MIT | 6 | `OpenManus.md` |
| R77 | `smolagents` | 134 | Apache-2.0 | 6 | `smolagents.md` |
| R78 | `langgraph` | 706 | MIT | 5 | `langgraph.md` |
| R79 | `crewAI` | 3.236 | MIT | 8 | `crewAI.md` |
| **Toplam** | **8 depo** | **4.621** | — | **45** | — |

## En Değerli 8 Mekanizma (Ofis'e doğrudan)

1. **İki eksenli zaman aşımı** — `run_timeout` sert tavan + `idle_timeout` ilerleme tabanlı + `heartbeat` (`langgraph`, `types.py:530-593`). Ofis "takılma tespiti"nin çekirdeği.
2. **Tekrarlayan araç çağrısı kırıcı** — `(tool,args,result)` serisi; 4. uyarı 5. durdurma (`crewAI`, `agent_utils.py:2032-2093`). LLM'siz, kesin.
3. **4 durumlu plan makinesi** — `not_started/in_progress/completed/blocked`; güncellemede durum koruma (`OpenManus`, `app/tool/planning.py`).
4. **Adım tavanında zorunlu final cevap** — sessiz kesme yok, `max_steps_error` etiketi (`smolagents`, `agents.py:542-639`; `crewAI`, `agent_utils.py:375-408`).
5. **Bağlam sıkıştırma** — %85 kullanım oranı, sistem mesajı + kullanıcı dosyalarını koru, is mesajlarını %75 bütçeyle parçala-özetle (`crewAI`, `context_window.py:38-40,299-421`).
6. **Parti puanlı prompt evrimi** — erken kabul + iyi/kötü ayrı eleştiri + uzunluk tie-break (`PromptWizard`, `core_logic.py`).
7. **Metinsel gradyan + son-N hafıza** — etiket sözleşmesi ve eyleme dönük hata (`textgrad`, `optimizer.py:168-194`).
8. **Plan/araç/çözme maliyet ayrımı** — `token_cost`/`tool_cost`/`total_cost` (`ReWOO`, `algos/PWS.py:29-72`).

## Beceri Adayları

`BA-115`..`BA-122` (8 adet) → `beceri_adaylari.md`. Blok aşılmadı (BA-124'e 2 boşluk kaldı).

## Doğrulama

`OKUBENI.md` §6 Node komutu 8 dosyada ayrı ayrı: **`bad=0, miss=0`** (8/8).
Her depoda en az 3 gerçek kaynak dosya `dosya:satır` kanıtıyla açıldı; yalnız README'e dayanan kayıt yok.

## Sorunlar / Dikkat

- **Dev depolar:** `crewAI` ve `langgraph` tam taranmadı; örnekleme alanları ve okunmayan dizinler notlarda gerekçeli. Bu iki depoda 3+ dosya kanıtı sağlandı ancak kapsam iddiası "çekirdek örnekleme" ile sınırlı.
- **Lisans ayrıntıları:** `crewAI` SPDX başlıksız MIT gövdesi; `self-refine` Apache-2.0'da doldurulmuş telif yok; `ReWOO` telif sahibi boş. Üçü de izin verilen sınıfta, notlarda açık.
- **Geçersiz/şüpheli satır yok:** her `source.lines` okunan aralıklardan oluşur; `doğrulanamadı` gerektiren iddia yazılmadı.
- **Yasaklara uyum:** depo içinde kod çalıştırma, kurulum, ağ isteği ve git komutu yok; `core/ bin/ tests/ skills/ yetenekler/` dokunulmadı; paylaşılan 3 dosya (`HASAT.jsonl`, `BECERI_ADAYLARI.md`, `PROGRESS.md`) ve `YENI_ENVANTER.md` değiştirilmedi.
