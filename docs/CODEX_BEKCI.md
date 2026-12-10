# Codex kota bekçisi — eşdeğer araştırması ve karar (v2-E2)

> Bağlam: `docs/MOTOR_V2_PLAN.md` §1 tablosu ("Codex … Kota bekçisi: Yok —
> guard yalnız Claude kancası"), §2 D2 ve §3 E2 paketi. Bu belge E2'nin karar
> kaydıdır: kanca mekanizması Codex'te **var** ve kanıtlıdır; bekçi kurulumu
> bugün **ertelenmiştir**, çünkü bekçinin karar girdisi olan kota yüzdesinin
> Codex karşılığı pakette yoktur. Yanlış ölçerle zorlama yapan bir kanca,
> olmayan bir eşdeğerdir (sahte kanca kuralı).

## 1. Claude bekçisi neyi nasıl yapıyor?

- **Kurulum:** `init`/`update`, proje `.claude/settings.json` dosyasına
  (`core/lib/hooks.js`: `mergeSettings`/`planSettings`) iki kanca grubu ekler —
  `PreToolUse`/`PostToolUse`, eşleştirici
  `Edit|Write|MultiEdit|NotebookEdit|Agent|Task|Workflow|Bash|PowerShell`,
  komut `"<proje>/.evrim/cv" guard --event pre|post`. Birleştirme
  sahibin ayarlarını korur; okunamayan dosya ezilmez, hata raporlanır.
  `doctor` aynı planı denetler (`core/cli/doctor.js`).
- **Çalışma:** `cv guard` (`core/cli/guard.js`) kanca JSON'unu stdin'den okur,
  kotayı en çok dakikada bir hesaplar (`.evrim/state/guard.json` önbelleği),
  her hatada **izin** verir (oturumu kırmaz). Karar çekirdeği
  `core/autonomy/guard.js` (`level`/`verdict`): `ok` (sessiz), `tempo`
  (%85'e yakın hız uyarısı), `kucuk` (yeni iş yok), `cik` (gözetimsizken
  yeni iş **engellenir**: exit 2 + stderr; commit/`cv` ve güvenli kabuk
  açık; sahip başındayken yalnız uyarı).
- **Ölçer:** yüzde `core/metrics/calibrate.js` üzerinden gelir: gerçek
  okuma (`get_usage` ya da `cv gate --five .. --week ..`) + yerel yakım,
  kalibre sınırların medyanı, `limit reached` izi = %100 örneği. Yerel
  tahminin kaynağı `core/metrics/blocks.js`'tir — **Claude oturum
  dökümlerini** okur (`~/.claude/projects` altındaki JSONL'ler).

Yani bekçi = (Claude kancası) + (Claude ölçeriyle kalibre eşikler).
İki parça ayrı ayrı değerlendirilir; eşdeğer, ikisini de ister.

## 2. Codex'te karşılığı var mı?

### 2.1 Kanca mekanizması: VAR (resmî kanıt)

Resmî Codex dokümanı (Hooks, developers.openai.com/codex/hooks; 10.12.2026'da
doğrulandı) yaşam-döngüsü kancalarını belgeler:

- **Olaylar:** `PreToolUse`, `PostToolUse`, `PermissionRequest`,
  `SessionStart`, `UserPromptSubmit`, `Stop`, `PreCompact`/`PostCompact`,
  `SubagentStart`/`SubagentStop`, `SessionEnd`, `Interrupt` vb.
  Özellik varsayılan açık (`[features] hooks = true`, stable).
- **Konumlar:** kullanıcı `hooks.json` (`$CODEX_HOME/hooks.json`), sistem
  (`%ProgramData%\OpenAI\Codex\hooks.json` Windows'ta) ve **güvenilir proje**
  `.codex/hooks.json` (ya da aynı katmanda satır içi `[hooks]` tablosu).
  Proje kancası yalnız proje güvenilirse yüklenir; kullanıcının kendi
  kancaları her durumda yüklenir.
- **Blok biçimi:** komut kancası stdin'den JSON alır (ortak alanlar:
  `session_id`, `cwd`, `hook_event_name`, `model`; araç olaylarında ek
  `tool_name`, `tool_input`); exit 2 + stderr nedeni araca blok olarak
  iletilir ya da JSON `permissionDecision: "deny"` +
  `permissionDecisionReason` döner — Claude bekçisinin kullandığı exit-2
  sözleşmesinin aynısı.
- **Araç kapsamı (Pre/PostToolUse):** kabuk `Bash` adıyla (birleşik
  `exec_command` dahil), dosya düzenleme `apply_patch` (eşleştiricide
  `Edit`/`Write` takma adları da olur), MCP araçları `mcp__*` adlarıyla,
  diğer yerel işlev araçları kendi adlarıyla; `spawn_agent` eşleştiricide
  `Agent` diye de eşleşir. Barındırılan araçlar (örn. web arama) kanca
  yoluna girmez.
- **Güven adımı:** yönetilmeyen kancalar çalışmadan önce `/hooks` üzerinden
  gözden geçirilip güvenilir ilanı bekler; güven, tanımın özeti (hash)
  üzerinden tanımlanır — değişen kanca yeniden güven ister. Kurulum yapan
  taraf bu adımı kullanıcının yerine geçemez.

Sonuç: **tesisat eşdeğeri birebir kurulabilir.** Sahte kanca değildir;
resmî, belgeli, bloklayıcı bir mekanizmadır.

### 2.2 Bekçinin ölçer girdisi: YOK

`cv guard`'ın yüzdeleri Claude ölçerine bağlıdır ve Codex karşılığı
pakette üretilmez:

- `calibrate.current()` yalnızca Claude okumasını ve Claude dökümlerinden
  türetilen yerel tahmini (`blocks.js`: yalnız Claude proje dizinleri)
  birleştirir.
- Codex için var olan tek yerel okuyucu `core/metrics/usage.js`
  (`codexUsage`): Codex oturum günlüklerindeki token sayılarını gün gün
  toplar; **limit paydası ve % üretmez.**
- Codex'un kendi limit reddi, bugün yalnız filo/delege yolunda
  sınıflanır (`core/fleet/quota-pool.js`: `x-codex-*` başlıkları,
  `insufficient_quota` gövdesi → `quota_exhausted`). Etkileşimli Codex
  oturumunda bekçiyi besleyen yüzde kaynağı yoktur.

Bu yüzden bugün `.codex/hooks.json` bağlamak iki yanlıştan birini yapar:
Claude yüzdesini Codex oturumunda zorlar (yanlış havuz — Codex işi Claude
kotası dolunca durur, Codex kotası doluyken bekçi uyur) ya da yüzde
bilinmezken her 10 dakikada bir, Codex'te bulunmayan `get_usage` çaresini
öğütler (`guard.js` `verdict` metni Claude'a özeldir).

### 2.3 Tesisat farkları (kurulum gününün iş listesi)

Ölçer gelince gereken uyarlama küçük ve belgede hazırdır:

1. `core/lib/hooks.js`'e `planSettings` ikizi: `.codex/hooks.json`
   birleştirme planı (sahibin kancaları korunur, takma ad `cv" guard`
   ile yinelenmez). Eşleştirici: `Bash|apply_patch|spawn_agent|mcp__.*`
   (editör araç adları değil; kabuk `Bash` takma adı altında).
2. Komut kökü: Codex `CLAUDE_PROJECT_DIR` değişkeni koymaz; kanca
   komutları oturum `cwd`'sinde koşar. Resmî öneri gibi git kökünden
   çözmek (`$(git rev-parse --show-toplevel)/.evrim/cv guard ...`) ya da
   `cv guard`'ın yük girdisindeki `cwd` alanını kök sayması gerekir.
   Windows için `commandWindows` alanı kullanılabilir.
3. `init`/`update` (`planSettings` çağrısının yanı) ve `doctor`
   denetimi aynı plana bağlanır. `doctor` yalnızca dosyanın varlığını
   söyleyebilir; Codex tarafındaki güven durumu `/hooks` ekranındadır,
   belgede kullanıcıya açıkça hatırlatılır.
4. Karar çekirdeğinde araç adı eşlemesi: Codex girdisinde edit `apply_patch`,
   alt ajan `spawn_agent` diye gelir; `NEW_WORK_TOOLS` bunları `Write`/
   `Agent` saymalıdır. Kabuk komutu zaten `tool_input.command` alanından
   okunur (mevcut davranış `Bash`/`apply_patch` için de işler).
5. `core/adapters/codex.js` bu işe girmez: o dosya kanonik ajanları TOML
   ajan tanımına çevirir (`.codex/agents/<ad>.toml`, `sandbox_mode`);
   bekçi proje kancasıdır, ajan tanımı değildir.

## 3. Karar

**Belgelendi; kurulum ertelendi.** Gerekçe tek cümle: kanca var, ölçer yok —
bekçi bugün kurulursa yanlış havuzu korur, kurulması eşdeğer değil
taklittir. Karar, plan §7'deki "bilinçli erteleme" desenindedir ve
aşağıdaki yeniden-açma koşuluyla kayıtlıdır.

### Yeniden açma koşulu

Codex yüzdesi pakete gerçek bir kaynaktan girdiğinde (örn. Codex oturum
günlüklerindeki limit alanları ya da `/status` çıktısının okunabilir
hâli — uydurma sınır tahmini değil) tek paket: §2.3'teki beş adım +
Codex ölçerinin `calibrate`'e ayrı kaynak (ayrı dosya, ayrı güven etiketi)
olarak eklenmesi. O güne dek bu belge reçetedir, vaat değildir.

## 4. Bugünün alternatif yolu

Codex oturumunda bekçinin işini yapanlar bugün şunlardır:

- **Beceri + kapı disiplini:** `cv gate --auto` (kalibre yerel tahminle
  `CIK`/`KUCUK`/`DEVAM` kararı) ve oturum başında `cv usage` (Codex
  token dökümü) / `cv gate` kontrolü. Bu, K39 kararının Codex ayağıdır
  (`docs/DECISIONS.md`): "Codex ve Antigravity'de kanca yok: beceri +
  `cv gate --auto`." Kural metin üzerinden modeli zorlamaz ama ölçeri
  doğrudur; bekçi kancası ancak ölçer gelince ondan güçlü olur.
- **Codex'un kendi limiti:** sunucu tarafı ret, filo yolunda
  `quota_exhausted` olarak sınıflanır ve devir/bekleme kuralları devreye
  girer (`core/fleet/quota-pool.js`).
- **Görünürlük:** `cv usage` Codex token dökümünü, `cv status` tur/kota
  özetini gösterir; eşik ihlali gözle görülür, otomatik durdurma yoktur.

## 5. Kanıt listesi

- Claude kancası ve birleştirme: `core/lib/hooks.js`
  (`SETTINGS_REL`, `mergeSettings`, `planSettings`), kurulum
  `core/cli/init.js` + `core/cli/migrate.js`, denetim
  `core/cli/doctor.js`.
- Bekçi kararı ve eşikleri: `core/autonomy/guard.js` (`level`, `verdict`,
  `isSafeShell`), çalıştırma ve önbellek `core/cli/guard.js`.
- Ölçer: `core/metrics/calibrate.js` (`current`, `observe`),
  `core/metrics/blocks.js` başlığı ve Claude proje dizini keşfi;
  Codex okuyucusu `core/metrics/usage.js` (`codexUsage`, yalnız token
  toplamı).
- Codex kancası (resmî): https://developers.openai.com/codex/hooks —
  olay listesi, `.codex/hooks.json` konumu, güven adımı, araç kapsamı,
  exit-2/deny blok biçimi, `commandWindows`. Bu makinede de kullanıcı
  `hooks.json` dosyası kullanımda (içeriği kanıt değil, mekanizmanın
  bu kurulumda çalıştığının işareti).
- Codex ajan adaptörü (kanca kapsamı dışı):
  `core/adapters/codex.js` — TOML ajan render'ı, `sandbox_mode`.
- Önceki karar: `docs/DECISIONS.md` K39; plan kaydı:
  `docs/MOTOR_V2_PLAN.md` §1, §2 D2, §3 E2.
