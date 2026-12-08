# R85 İnceleme Notu: `Fabric`

- **Kaynak:** `refs/yenirefs/Fabric` (946 dosya — Go CLI + `web/`, `data/patterns/` altında **267** desen dizini)
- **Lisans:** `MIT` (`LICENSE:1-21`, `Copyright (c) 2012-2024 Scott Chacon and others`) — **Kod + Desen alınabilir (atıfla)**
- **Akıllı Ofis Rolü:** `patterns/<ad>/system.md` + `user.md` katalog motoru. `ofis/` için asıl değer üç katman: **tek-geçişli, yeniden taramayan şablon motoru** (`{{plugin:...}}` / `{{ext:...}}` / `{{input}}`) ve **üç güven kipi**; **`os.OpenRoot` tabanlı dosya hapsi**; **Windows'a özel depolama-adı reddi** (CON/COM1, ADS `:`, sondaki nokta/boşluk). `yetenekler/` şablon enjeksiyonuna karşı birebir referans.

## 1. Ana Modüller ve Kapsam

| Dizin / Dosya | Satır | İşlev | Durum |
|---|---:|---|---|
| `internal/plugins/template/template.go` | 256 | `ApplyTemplate`, `ApplyTemplateNoSystemPlugins`, `ApplyTemplateInput`, `tokenMode`, `applyTemplate`, `resolveToken`, `matchTriple` | **kullan (MIT)** |
| `internal/plugins/template/constants.go` | 5 | `InputSentinel = "__FABRIC_INPUT_SENTINEL_TOKEN__"` | **kullan (MIT)** |
| `internal/plugins/template/file.go` | 244 | `FilePlugin`: `safePath` (`..`, `~`, mutlak ret), `os.OpenRoot` hapsi, `MaxFileSize = 1MB` | **kullan (MIT)** |
| `internal/plugins/template/extension_registry.go` | 242 | `ExtensionDefinition` (YAML), `RegistryEntry{ConfigPath, ConfigHash, ExecutableHash}`, `GetExtension` çift özet doğrulaması | **kullan (MIT)** |
| `internal/plugins/template/extension_executor.go` | 193 | `ExtensionExecutor.Execute`: `sh -c` + `shellEscape`, stdout/file çıktı modu | **desen** — `sh -c` Windows'ta yok, uyarlarken değiştir |
| `internal/plugins/template/{hash,text,sys,datetime,fetch}.go` | 35–160 | Alt eklentiler (`sys:env:NAME` dahil) | **atla (kısmi)** — `sys` yalnız adıyla anıldı |
| `internal/plugins/db/fsdb/patterns.go` | 325 | `PatternsEntity.GetApplyVariables`, `applyVariables` (sentinel akışı), `looksLikePatternFilePath`, `getFromDB` özel-desen önceliği | **kullan (MIT)** |
| `internal/plugins/db/fsdb/storage.go` | 338 | `ValidateStorageName`, `windowsReservedNames`, `symlinkContained`, `resolvedPath` | **kullan (MIT)** |
| `internal/tools/patterns_loader.go` | 345 | `PatternsLoader`: `PopulateDB`, `PersistPatterns`, `gitCloneAndCopy`, `createUniquePatternsFile` | **kullan (MIT)** |
| `internal/tools/custom_patterns/custom_patterns.go` | 63 | Kullanıcı desen dizini ekleme | **desen** — açılmadı |
| `internal/server/path_traversal_test.go` | 333 | Yol aşımı testleri (kanıt dosyası) | **test** (okunmadı) |
| `internal/plugins/ai/*` (~25 sağlayıcı) | 18–995 | OpenAI/Anthropic/Gemini/Bedrock/Codex/Copilot/Ollama… | **atla (kapsam dışı)** — bu turun odağı şablon motoru |
| `internal/cli/*`, `internal/chat/*`, `internal/i18n/*`, `internal/domain/*` | 21–550 | CLI, sohbet, çeviri, alan modeli | **atla (kapsam dışı)** |
| `data/patterns/` | **267 dizin** | `system.md` + `user.md` kataloğu | **desen** (katalog düzeni) |
| `web/`, `docs/`, `completions/`, `scripts/`, `nix/` | — | Web arayüzü, doküman, tamamlama, paketleme | **atla** |

*(946 dosyanın tamamı okunmadı; AI sağlayıcı eklentileri, CLI/sohbet katmanı ve web kapsam dışı bırakıldı — gerekçe: bu turun odağı desen/şablon motoru. `internal/plugins/ai` alanı `doğrulanamadı`.)*

## 2. Kanıtlı Kritik Mekanizmalar, Sabitler ve Eşikler

1. **Tek-Geçişli, Yeniden Taramayan Şablon Motoru (`template.go:63-167`):**
   - Docstring: "resolves each `{{...}}` token in content one time, in one pass from left to right. It writes the result of a token as **literal text and does not scan that text again**. Thus a variable value that contains `{{plugin:sys:env:NAME}}` stays as literal text, and the plugin does not run." (`:63-70`).
   - Uygulama: `out []byte` + `open []openToken` yığını; döngü **yalnız `content`** üzerinde ilerler, `i` yalnız `content` indeksi (`:106-163`).
   - İç içe token'lar doğal olarak çözülür: "The inner tokens resolve first, because they are part of the template text" (`:68-70`).
   - Değer: `ofis/` beceri şablonlarında **ikinci-tur enjeksiyonunu** (kullanıcı değeri içinde `{{...}}` çalışması) yapısal olarak imkânsız kılar. `{{input}}` sentinel'i (bkz. #4) bunun tamamlayıcısı.

2. **Üç Güven Kipi (`template.go:79-99`, `:180-206`):**
   - `tokenMode`: `allTokens` (hepsi), `noSystemPlugins` (yalnız `text` + `datetime`), `varsOnly` (hiç eklenti yok) (`:95-99`).
   - `ApplyTemplateNoSystemPlugins`: docstring "a pattern that the REST API saved" → `sys`, `file`, `fetch` veya `ext` token'ı **hata** verir (`:75-81`).
   - `ApplyTemplateInput`: "plugin or extension token in the input stays as literal text... `{{input}}` gives an empty string" (`:83-90`).
   - `resolveToken` iki yerde zorlar: `varsOnly` → `ext:`/`plugin:` önekli gövde aynen döner (`:180-182`); `noSystemPlugins` → `namespace != "text" && != "datetime"` ise hata (`:204-206`).
   - Değer: `yetenekler/` güven sınıfları için hazır üçlü: **güvenilir / istemci-yazımı / kullanıcı-girdisi**. R83'ün `skills/list` sözleşmesindeki yetenek beyanıyla birlikte kullanılabilir.

3. **Token Kaçışına Karşı Tam-Eşleşme Kapısı (`template.go:41-61`):**
   - `matchTriple()`: `if r.FindString(full) != full { return ..., false }` — eşleşme **ilk karakterden başlayıp son karakterde bitmeli**.
   - Yorum, gerçek saldırıyı adıyla verir: değer `"}}{{plugin:sys:env:NAME"` ise `"{{plugin:text:upper:{{name}}}}"` içinde **dış token'ı kapatıp yeni token açabilirdi** (`:44-48`).
   - Değer: `^...$` çapalamasının yorumla gerekçelendirilmiş hâli; `core/lib/` regex'lerinde aynı kural.

4. **`InputSentinel` ile Girdi İzolasyonu (`constants.go:5`, `patterns.go:104-121`):**
   - `InputSentinel = "__FABRIC_INPUT_SENTINEL_TOKEN__"` — "temporarily replace `{{input}}` during template processing to prevent recursive variable resolution".
   - `applyVariables()`: `strings.ReplaceAll(pattern.Pattern, "{{input}}", template.InputSentinel)` (`:106`) → şablon çalıştırılır (`:115`) → **sonra** `strings.ReplaceAll(processed, InputSentinel, input)` (`:121`).
   - Yani kullanıcı girdisi şablon **çalıştıktan sonra** yerleştirilir; girdi içindeki `{{...}}` asla yorumlanmaz.
   - `resolveToken`'da `{{input}}` doğrudan `input` döndürür (`:240-242`); `ext` değerinde sentinel varsa input ile değiştirilir (uzantıya girdi geçirmek için, `:189-192`).
   - Değer: "kullanıcı metni şablona enjekte et" işleminin güvenli tek yolu. `ofis/`'te görev promptu + kullanıcı isteği birleştirmede birebir.

5. **Yalnız-İç-Token Gövdesi Literal Kalır (`template.go:146-152`, `:243-250`):**
   - `if !tok.literal` → gövde yalnız iç token'lardan oluşuyorsa (`{{{{name}}}}`) **literal metin** olarak bırakılır: "Thus a value cannot become a token."
   - Tek küme parantezli gövde (`{{a}{b}}`, LaTeX) değişken sayılmaz, literal döner; `{{` veya `}}` içeren gövde ise **hata** (":248-249).
   - Boş token `{{}}` literal kalır (`:140-144`); `{{{name}}}` Mustache biçiminde ilk `{` literaldir (`:124-129`).
   - Değer: şablon dilinin "veri mi kod mu" sınırını kesin çizen kural seti; kaçış davranışını test edilebilir kılar.

6. **Dosya Eklentisi Hapsi: `os.OpenRoot` (`file.go:20-67`):**
   - `MaxFileSize = 1 * 1024 * 1024` (1 MiB) (`:20-21`); `fileReadRoot` varsayılan `"."` (`:23-25`).
   - `safePath()`: `strings.Contains(path, "..")` → hata; `~` öneki veya `filepath.IsAbs` → hata; `Clean` sonrası `"."` → hata (`:35-50`).
   - `inRoot()`: `os.OpenRoot(fileReadRoot)` — yorum: "`os.Root` rejects a path or a symbolic link that goes out of the root, and it rejects an absolute symbolic link" (`:53-66`).
   - Değer: `ofis/` dosya okuma araçlarında TOCTOU'suz hapis; Windows'ta da junction/symlink kaçışını keser. (`os.OpenRoot` Go 1.24+; Node karşılığı `fs.open` + `realpath` + prefix kontrolü.)

7. **Uzantı Kaydında Çift Özet Pinleme (`extension_registry.go:36-41`, `:190-215`):**
   - `RegistryEntry{ConfigPath, ConfigHash, ExecutableHash}` (`:37-41`).
   - `Register()`: `configHash = ComputeStringHash(data)`, `executableHash = ComputeHash(ext.Executable)` (`:126-139`).
   - `GetExtension()`: her çağrıda config yeniden okunur, `currentHash != entry.ConfigHash` → **"config hash mismatch" hatası** (`:195-198`); sonra çalıştırılabilir dosya özeti **yeniden** doğrulanır (`:205-209`).
   - Değer: R84'ün `(path, sha256)` güven defterinin **iki dosyalı** genişlemesi: hem tanım hem ikili. `ofis/` kanca/eklenti yüklemede "tanım değişti ⇒ dur" kuralı.

8. **Kabuk Kaçışı ve `sh -c` Uyarısı (`extension_executor.go:65-80`):**
   - Yorum: "Shell-escape every user-controlled value. Execute passes the command string to `sh -c`, so shell metacharacters in a raw value would run as commands. Single quotes make each value one literal argument." (`:72-74`).
   - `vars["value"] = shellEscape(value)` (`:78`); komut `exec.Command("sh", "-c", cmdStr)` (`:52`).
   - **Uyarlama uyarısı:** `sh -c` Windows'ta yok; `ofis/`'te dizi tabanlı `spawn(file, args)` kullanılmalı, kabuk hiç devreye girmemeli.
   - Değer: "değeri kaçışla" ile "kabuğu hiç çağırma" arasındaki farkı belgeleyen örnek.

9. **Windows'a Özel Depolama-Adı Reddi (`storage.go:216-257`):**
   - `windowsReservedNames`: `CON, PRN, AUX, NUL, COM1-9, LPT1-9` (`:219-225`); eşleşme **büyük harfe çevrilir ve ilk noktadan sonrası atılır** — "Windows maps `CON.tar.gz` to the CON device" (`:216-218`, `:249-252`).
   - `ValidateStorageName()`: boş/`.`/`..` red; `strings.ContainsAny(name, "/\\:")` red (**`:` = NTFS alternatif veri akışı**); `name != TrimRight(name, ". ")` red (**sondaki nokta/boşluk Windows'ta kırpılır → çakışma**); yukarıdaki cihaz adları red (`:239-257`).
   - Politika **her platformda aynı**: "an entry made on one system stays valid on the other systems" (`:232-234`).
   - `InvalidStorageNameError` → HTTP **400**, diğer depolama hataları 500 (`:201-207`).
   - Değer: `ofis/` worktree/beceri adlarında Windows tuzağının tam listesi; `yetenekler/` klasör adı doğrulaması için doğrudan.

10. **Symlink Hapsi ve Boşta-Kalan Symlink Reddi (`storage.go:259-294`):**
    - `symlinkContained(absDir, path, name)`: `EvalSymlinks` ile hedefi çözer; `os.IsNotExist` ise `Lstat` ile **sarkan symlink** ayrımı yapılır ve yazma dışarı taşacağı için **reddedilir** (`:266-278`).
    - `filepath.Rel(resolvedDir, target)` + `filepath.IsLocal(rel)` → dışarı çıkıyorsa red (`:283-286`).
    - Yorum dürüst: "The check does not fully prevent local races. If a hostile local writer enters the threat model, move to `os.Root`." (`:264-265`).
    - Değer: "en iyi çaba" ile "tam garanti" arasındaki farkı koda yazan örnek; `core/lib/` yol doğrulamasında aynı dürüstlük.

11. **Özel Desen Ana Deseni Ezer + Sıralı Birleşik Dizin (`patterns.go:135-145`, `patterns_loader.go:296-345`):**
    - `getFromDB(name)`: `CustomPatternsDir/<name>/<SystemPatternFile>` okunabilirse **ana dizinden önce** döner (`:136-145`).
    - `createUniquePatternsFile()`: ana + özel dizin adları `map[string]bool` ile birleştirilir (yinelenen ad tek), `sort.Strings` ile sıralanır, `unique_patterns.txt`'ye satır satır yazılır (`:303-341`).
    - Hiç desen yoksa **hata** (boş liste sessizce kabul edilmez) (`:324-329`); özel dizin okunamazsa yalnız uyarı (`:319-321`).
    - `"loaded"` işaret dosyası desen sayılmaz (`:154-157`).
    - Değer: `yetenekler/` kataloğunda "kullanıcı becerisi çekirdeği ezer" + deterministik sıralı indeks.

12. **REST'te Dosya-Yolu Kaynağını Reddetme (`patterns.go:67-75`):**
    - `LooksLikePatternFilePath(source)`: `\`, `/`, `~`, `.` öneklerinden biriyle başlıyorsa **dosya yolu** sayılır.
    - Docstring: "HTTP handlers must reject these names to keep the CLI file-path feature out of the REST API" (`:69-70`).
    - Değer: CLI'da meşru olan "dosyadan desen yükle" özelliğinin API yüzeyine sızmaması; `ofis/` IPC köprüsünde aynı ayrım gerekli.

## 3. Hasat Kimlikleri
- `R85-001`..`R85-013` → `refs/notlar/HASAT.jsonl`
- Beceri adayı: `BA-130` (`template-injection-guard`)
