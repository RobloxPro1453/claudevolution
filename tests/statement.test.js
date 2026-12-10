// cv statement (beyan defteri): idempotent append, derived status chain, torn lines, privacy refusal
// (examples built at runtime so this file itself carries no secret-shaped literal), possible conflicts
// without automatic supersede, the 20-statement summary cap, and the cycle KARARLAR block.
import fs from "node:fs";
import path from "node:path";
import { test, tmpDir, eq, ok, throws } from "./harness.js";
import { git, appendText, readText, writeJson } from "../core/lib/util.js";
import { loadConfig } from "../core/lib/config.js";
import { init } from "../core/cli/init.js";
import * as statements from "../core/autonomy/statements.js";
import { run as statementRun } from "../core/cli/statement.js";
import { begin, end, prime, statementCandidate, statementCandidateEvent, flushStatementCandidates, replayStatementOutbox } from "../core/autonomy/cycle.js";

const NOW = new Date("2026-12-10T10:00:00Z");
const later = (min) => new Date(NOW.getTime() + min * 60000);

function project(label) {
    const dir = tmpDir(label);
    git(["init", "-q", "-b", "main"], dir);
    for (const [k, v] of [["user.email", "test@example.invalid"], ["user.name", "test"], ["commit.gpgsign", "false"]]) git(["config", k, v], dir);
    init(dir, { name: label });
    const c = loadConfig(dir);
    return c;
}
function commitAll(dir) { git(["add", "-A"], dir); ok(git(["commit", "-qm", "init"], dir).ok, "commit olmalı"); }

async function capture(fn) {
    const origLog = console.log, origErr = console.error, lines = [], errs = [];
    console.log = (...a) => lines.push(a.join(" "));
    console.error = (...a) => errs.push(a.join(" "));
    try { return { code: await fn(), lines, errs }; }
    finally { console.log = origLog; console.error = origErr; }
}
const idIn = (lines) => { const m = lines.join("\n").match(/s-[0-9a-f]{16}/); ok(m, "çıktıda beyan kimliği olmalı: " + lines.join(" / ")); return m[0]; };

test("beyan: aynı kayıt tekrarı yeni satır yazmaz, mevcut kimliği döner (zaten kayıtlı)", () => {
    const root = tmpDir("beyan-idem");
    const a = statements.appendStatement(root, { kind: "karar", text: "Raporlar her sabah tek sayfa olsun", source: { oturum: "o1", tur: 1 }, now: NOW });
    ok(a.added && !a.duplicate && a.entry.id.startsWith("s-"), "ilk yazma");
    eq(Object.keys(a.entry).sort(), ["actor", "confidence", "createdAt", "id", "kind", "possibleConflicts", "source", "supersedes", "text"], "şema alanları, status saklanmaz");
    eq(a.entry.actor, "owner");
    eq(a.entry.source, { oturum: "o1", tur: 1, kanal: "sohbet" });
    const b = statements.appendStatement(root, { kind: "karar", text: "Raporlar her sabah tek sayfa olsun", source: { oturum: "o2", tur: 9 }, now: later(5) });
    ok(b.duplicate && !b.added, "ikinci yazma tekrar sayılmalı");
    eq(b.entry.id, a.entry.id, "mevcut kimlik dönmeli");
    eq(statements.load(root).length, 1, "dosyada tek satır kalmalı");
    // Supersedes canonical kimliğe girer: aynı metin, supersede ile yeni kayıttır.
    const c = statements.appendStatement(root, { kind: "karar", text: "Raporlar her sabah tek sayfa olsun", supersedes: [a.entry.id], now: later(6) });
    ok(c.added && c.entry.id !== a.entry.id, "supersedes kimliği değiştirmeli");
    eq(statements.load(root).length, 2);
    eq(statements.active(root).map((e) => e.id), [c.entry.id], "eski türetilmiş statüyle düşer");
});

test("beyan: zincir statüsü türetilir — A→B→C yalnız C etkin, satırlara status yazılmaz", () => {
    const root = tmpDir("beyan-zincir");
    const a = statements.appendStatement(root, { kind: "kural", text: "Her değişiklik küçük tutulacak", now: NOW }).entry;
    const b = statements.appendStatement(root, { kind: "kural", text: "Her değişiklik bir oturumda bitecek kadar küçük tutulacak ve tek commitlenecek", supersedes: [a.id], now: later(1) }).entry;
    const c = statements.appendStatement(root, { kind: "kural", text: "Değişiklikler tek dosyayla sınırlı kalacak ve testle doğrulanacak", supersedes: [b.id], now: later(2) }).entry;
    eq(statements.load(root).map((e) => e.id), [a.id, b.id, c.id]);
    eq(statements.active(root).map((e) => e.id), [c.id], "yalnız zincirin ucu etkin");
    eq(statements.summary(root).map((e) => e.id), [c.id]);
    ok(statements.isSuperseded(a, statements.load(root)) && statements.isSuperseded(b, statements.load(root)) && !statements.isSuperseded(c, statements.load(root)), "türetilmiş eski durumu");
    for (const line of readText(statements.file(root)).trim().split("\n")) ok(!("status" in JSON.parse(line)), "status alanı saklanmamalı: " + line);
});

test("beyan: bozuk/yırtık satır load'da atlanır, defter baştan yazılmaz, sonrasına ekleme çalışır", () => {
    const root = tmpDir("beyan-bozuk");
    statements.appendStatement(root, { kind: "tercih", text: "Koyu tema tercih edilir", now: NOW });
    appendText(statements.file(root), '{"id":"s-yarim","kind":"tercih","text":"yarı'); // torn: no newline
    const b = statements.appendStatement(root, { kind: "tercih", text: "Yazı puntosu büyük seçilir", now: later(1) });
    ok(b.added, "yırtık satırın üstüne ekleme yeni satıra başlamalı");
    appendText(statements.file(root), "{bozuk json satırı}\n");
    const loaded = statements.load(root);
    eq(loaded.map((e) => e.text), ["Koyu tema tercih edilir", "Yazı puntosu büyük seçilir"], "bozuk satırlar atlanır");
    ok(readText(statements.file(root)).includes("yarı"), "bozuk içerik silinmemeli (eklemeli defter)");
});

test("beyan: gizlilik reddi — anahtar, e-posta, kişisel yol yazılmaz (örnekler çalışma anında birleştirilir)", async () => {
    const root = tmpDir("beyan-gizli");
    const keyLike = "sk-" + "aB3".repeat(9);
    const mail = "sahip" + "@" + "ornek" + "." + "com";
    const homePath = "C:" + "\\" + "Users" + "\\" + "deneme" + "\\" + "proje";
    for (const badText of [`anahtarım ${keyLike} bunu sakla`, `bana ${mail} adresinden yaz`, `dosya ${homePath} altında durur`]) {
        throws(() => statements.appendStatement(root, { kind: "karar", text: badText, now: NOW }), /gizlilik reddi/, "yazma reddedilmeli: " + badText.slice(0, 20));
    }
    ok(!fs.existsSync(statements.file(root)), "reddedilen beyan dosyaya hiç yazılmamalı");
    const cfg = project("beyan-gizli-cli"); commitAll(cfg.root);
    const r = await capture(() => statementRun({ _: ["add", `anahtar ${keyLike}`], dir: cfg.root }));
    ok(r.code !== 0, "CLI çıkış≠0 dönmeli");
    ok(r.errs.join("\n").includes("gizlilik reddi"), "ret nedeni basılmalı");
    ok(!fs.existsSync(statements.file(cfg.root)), "CLI da yazmamalı");
});

test("beyan: olası çelişki benzer etkin beyanda dolar ve uyarır; otomatik supersede yoktur", async () => {
    const cfg = project("beyan-celiski"); commitAll(cfg.root);
    const t1 = "kullanıcı arayüzü karanlık tema ile açılsın her zaman";
    const t2 = "kullanıcı arayüzü karanlık tema ile açılsın her sabah";
    const r1 = await capture(() => statementRun({ _: ["add", t1], dir: cfg.root, kind: "karar" }));
    eq(r1.code, 0); const id1 = idIn(r1.lines);
    const r2 = await capture(() => statementRun({ _: ["add", t2], dir: cfg.root, kind: "karar" }));
    eq(r2.code, 0); const id2 = idIn(r2.lines);
    ok(r2.lines.some((l) => l.includes("UYARI") && l.includes(id1)), "benzer beyanda UYARI basılmalı: " + r2.lines.join(" / "));
    const loaded = statements.load(cfg.root);
    eq(loaded.find((e) => e.id === id2).possibleConflicts, [id1], "possibleConflicts doldurulmalı");
    eq(statements.active(cfg.root).map((e) => e.id).sort(), [id1, id2].sort(), "ikisi de etkin kalmalı (otomatik supersede yok)");
    ok(!loaded.some((e) => (e.supersedes || []).includes(id1)), "hiçbir kayıt id1'i supersede etmemeli");
});

test("beyan: özet 20 ile sınırlı, en yeni üstte; aday confidence özete giremez", () => {
    const root = tmpDir("beyan-sinir");
    eq(statements.MAX_STATEMENT_SUMMARY, 20);
    for (let i = 1; i <= 25; i++) statements.appendStatement(root, { kind: "karar", text: `özel beyan maddesi sıra ${i} için yazıldı`, now: later(i) });
    const aday = statements.appendStatement(root, { kind: "tercih", text: "Henüz kesinleşmemiş aday tercih kaydı", confidence: "aday", now: later(30) }).entry;
    const sum = statements.summary(root);
    eq(sum.length, 20, "özet en çok 20");
    ok(sum[0].text.includes("sıra 25"), "en yeni üstte: " + sum[0].text);
    ok(!sum.some((e) => e.text.includes("sıra 1 ") || e.text.includes("sıra 5 ")), "en eskiler özette yok");
    ok(!sum.some((e) => e.id === aday.id), "aday özete giremez");
    ok(statements.active(root).some((e) => e.id === aday.id), "aday kaydı defterde etkin durur");
});

test("beyan CLI: add/list/supersede, zaten kayıtlı, hedef yoksa ve zaten eskiyse hata", async () => {
    const cfg = project("beyan-cli"); commitAll(cfg.root);
    const r1 = await capture(() => statementRun({ _: ["add", "Her sürümden önce yedek alınacak"], dir: cfg.root, kind: "kural", oturum: "oturum-1", tur: "3" }));
    eq(r1.code, 0); const id1 = idIn(r1.lines);
    eq(statements.load(cfg.root)[0].source, { oturum: "oturum-1", tur: 3, kanal: "sohbet" });
    const r2 = await capture(() => statementRun({ _: ["supersede", id1, "Her sürümden önce otomatik yedek alınacak ve denetlenecek"], dir: cfg.root }));
    eq(r2.code, 0, r2.errs.join(" ")); const id2 = idIn(r2.lines);
    const loaded = statements.load(cfg.root);
    eq(loaded.length, 2);
    eq(loaded.find((e) => e.id === id2).supersedes, [id1]);
    eq(loaded.find((e) => e.id === id2).kind, "kural", "supersede türü hedeften miras alır");
    // Aynı kaydın CLI tekrarı: zaten kayıtlı, yeni satır yok.
    const r3 = await capture(() => statementRun({ _: ["add", "Her sürümden önce otomatik yedek alınacak ve denetlenecek"], dir: cfg.root, kind: "kural", supersedes: id1 }));
    eq(r3.code, 0); ok(r3.lines.join("\n").includes("zaten kayıtlı"), r3.lines.join(" / "));
    eq(statements.load(cfg.root).length, 2);
    // Supersede hataları yazmadan döner.
    const miss = await capture(() => statementRun({ _: ["supersede", "s-0000000000000000", "yeni metin"], dir: cfg.root }));
    ok(miss.code !== 0 && miss.errs.join(" ").includes("bulunamadı"), "olmayan hedef hata olmalı");
    const old = await capture(() => statementRun({ _: ["supersede", id1, "bir daha yazılan metin"], dir: cfg.root }));
    ok(old.code !== 0 && old.errs.join(" ").includes("zaten eski"), "zaten eski hedef hata olmalı");
    eq(statements.load(cfg.root).length, 2, "hatalarda defter büyümemeli");
    // List: varsayılan yalnız etkinler, --all eskileri de gösterir, --json durum türetir.
    const list = await capture(() => statementRun({ _: ["list"], dir: cfg.root }));
    eq(list.code, 0);
    ok(list.lines.some((l) => l.includes(id2)), "etkin listede yeni beyan");
    ok(!list.lines.some((l) => l.includes(id1)), "varsayılan listede eski beyan yok");
    const all = await capture(() => statementRun({ _: ["list"], dir: cfg.root, all: true }));
    ok(all.lines.some((l) => l.includes(id1) && l.includes("(eski)")), "--all eskiyi işaretli gösterir");
    const js = await capture(() => statementRun({ _: ["list"], dir: cfg.root, json: true }));
    const parsed = JSON.parse(js.lines.join("\n"));
    eq(parsed.map((e) => [e.id, e.status]), [[id2, "etkin"]]);
});

test("çevrim: begin KARARLAR bloğu --task diyetiyle bile görünür, aday görünmez; prime'da da var", () => {
    process.env.CV_STATE_HOME = path.join(tmpDir("beyan-cyc"), "home");
    const cfg = project("beyan-cycle"); commitAll(cfg.root);
    const beyan = statements.appendStatement(cfg.root, { kind: "karar", text: "Açılış özeti kısa ve yalnız beyanlardan kurulsun", now: NOW }).entry;
    statements.appendStatement(cfg.root, { kind: "tercih", text: "Aday tercih henüz açılışa girmesin", confidence: "aday", now: later(1) });
    const b = begin(cfg, { five: "10", week: "10", session: "sb1", task: "rapor görevi" }, NOW);
    eq(b.decision, "GO", b.lines.join(" / "));
    const joined = b.lines.join("\n");
    ok(b.lines.includes("KARARLAR (1):"), "yalnız beyan sayılmalı: " + joined);
    ok(joined.includes(beyan.text) && joined.includes(beyan.id), "beyan metni ve kimliği blokta");
    ok(!joined.includes("Aday tercih henüz açılışa girmesin"), "aday confidence açılış özetine giremez");
    const kararIdx = b.lines.findIndex((l) => l.startsWith("KARARLAR"));
    const dietIdx = b.lines.findIndex((l) => l.startsWith("ONCELIKLI DERSLER"));
    ok(kararIdx >= 0 && dietIdx > kararIdx, "KARARLAR görev-diyeti bloğundan önce gelmeli");
    const pr = prime(cfg, { task: "rapor görevi" }, NOW);
    ok(pr.lines.includes("KARARLAR (1):") && pr.lines.join("\n").includes(beyan.text), "prime'da da KARARLAR bloğu");
    ok(pr.lines.findIndex((l) => l.startsWith("KARARLAR")) < pr.lines.findIndex((l) => l.startsWith("DERSLER (")), "prime'da KARARLAR derslerden önce");
    end(cfg, { id: "sb1", did: "beyan testi", five: "11", week: "10" }, NOW);
});

test("çevrim: beyan yokken KARARLAR bloğu yok (begin ve prime)", () => {
    process.env.CV_STATE_HOME = path.join(tmpDir("beyan-none"), "home");
    const cfg = project("beyan-yok"); commitAll(cfg.root);
    const b = begin(cfg, { five: "10", week: "10", session: "sb-yok", task: "rapor görevi" }, NOW);
    ok(!b.lines.some((l) => l.startsWith("KARARLAR")), "defter yokken blok olmamalı");
    ok(!prime(cfg, {}, NOW).lines.some((l) => l.startsWith("KARARLAR")), "prime'da da blok olmamalı");
    end(cfg, { id: "sb-yok", did: "beyan yok testi", five: "11", week: "10" }, NOW);
});

test("outbox: defter yazılamazsa kuyruğa düşer, onarılınca replay deftere alır; çift hata ve gizlilik kuyruğa girmez", () => {
    const root = tmpDir("beyan-outbox");
    fs.mkdirSync(statements.file(root), { recursive: true }); // defter yolu dizin: ekleme başarısız
    const r = statements.appendStatement(root, { kind: "karar", text: "Kuyruğa düşecek karar metni burada", now: NOW });
    ok(r.queued && !r.added && !r.duplicate, "yazma kuyruk dönüşü: " + JSON.stringify(r));
    ok(r.warnings.some((w) => w.includes("kuyruğa alındı")), "kuyruk uyarısı");
    eq(statements.load(root), [], "defter hâlâ boş (dizin) ama kuyruk dolu");
    eq(statements.loadOutbox(root).map((e) => e.id), [r.entry.id], "aynı şemayla kuyrukta");
    ok(readText(statements.outboxFile(root)).includes(r.entry.id), "kuyruk dosyası aynı dizinde (.evrim)");
    const dup = statements.appendStatement(root, { kind: "karar", text: "Kuyruğa düşecek karar metni burada", now: later(1) });
    ok(dup.duplicate && dup.queued, "kuyruktaki aynı beyan tekrar kuyruğa girmemeli");
    eq(statements.loadOutbox(root).length, 1);
    const keyLike = "sk-" + "aB3".repeat(9);
    throws(() => statements.appendStatement(root, { kind: "karar", text: `anahtar ${keyLike} sakla`, now: NOW }), /gizlilik reddi/, "gizlilik kuyruğa da yazılmamalı");
    eq(statements.loadOutbox(root).length, 1, "reddedilen beyan kuyruğu büyütmemeli");
    appendText(statements.outboxFile(root), "{yarım kuyruk satırı\n"); // torn queue line is skipped on replay
    fs.rmSync(statements.file(root), { recursive: true, force: true }); // defter onarıldı
    const seen = [];
    const rep = statements.replayOutbox(root, { onEntry: (e) => seen.push(e.id) });
    eq(rep.replayed.map((e) => e.id), [r.entry.id], "replay kuyruğu deftere taşıdı");
    eq(seen, [r.entry.id], "onEntry kancası (C7 candidate buraya bağlanacak) yeni kayıt için çalıştı");
    eq(statements.load(root).map((e) => e.id), [r.entry.id]);
    eq(statements.loadOutbox(root), [], "replay sonrası kuyruk boş");
    eq(statements.replayOutbox(root).replayed, [], "ikinci replay idempotent");
    // Defter de kuyruk da yazılamazsa: hata, "biliyorum" yok.
    const root2 = tmpDir("beyan-outbox-cift-hata");
    fs.mkdirSync(statements.file(root2), { recursive: true });
    fs.mkdirSync(statements.outboxFile(root2), { recursive: true });
    throws(() => statements.appendStatement(root2, { kind: "karar", text: "İki yere de yazılamayan beyan metni", now: NOW }), /yazılamadı.*biliyorum.*denemez/s, "çift hata yazılamadı demeli");
    eq(statements.load(root2), []);
});

test("çevrim: açılışta outbox replay olur — begin açılış flush'ı (BEYAN_YAZILDI) + KARARLAR gösterir, defter dolar", () => {
    process.env.CV_STATE_HOME = path.join(tmpDir("beyan-outbox-cycle"), "home");
    const cfg = project("beyan-outbox-cycle"); commitAll(cfg.root);
    fs.mkdirSync(statements.file(cfg.root), { recursive: true });
    const q = statements.appendStatement(cfg.root, { kind: "karar", text: "Açılışta geri oynatılacak beyan burada", now: NOW });
    ok(q.queued, "önce kuyruğa düşmeli");
    fs.rmSync(statements.file(cfg.root), { recursive: true, force: true });
    const b = begin(cfg, { five: "10", week: "10", session: "sb-outbox" }, NOW);
    eq(b.decision, "GO", b.lines.join(" / "));
    // Birleşik açılış: C7 flush kuyruğu önce boşaltır (BEYAN_YAZILDI), statementBlock replay'i güvenlik ağı olarak boş kuyrukta sessiz kalır.
    ok(b.lines.some((l) => l.startsWith("BEYAN_YAZILDI:") && l.includes(q.entry.id)), "replay açılışta bildirmeli: " + b.lines.join(" / "));
    ok(b.lines.includes("KARARLAR (1):") && b.lines.join("\n").includes(q.entry.text), "replay edilen beyan KARARLAR'da");
    eq(statements.load(cfg.root).map((e) => e.id), [q.entry.id], "kuyruk deftere geçti");
    eq(statements.loadOutbox(cfg.root), []);
    end(cfg, { id: "sb-outbox", did: "outbox çevrim testi", five: "11", week: "10" }, NOW);
});

test("VISION: işaretli bölüm defterden tek yönlü türetilir — bölüm dışı dokunulmaz, bölüm içi elle satır ezilir, ikinci üretim değişmez", () => {
    const cfg = project("beyan-vision"); commitAll(cfg.root);
    const visionPath = path.join(cfg.root, cfg.docs.vision);
    let raw = readText(visionPath);
    raw = raw.replace("## Hedef\n", "## Hedef\n\nSAHIP-NOTU-HEDEF (sahip metni)\n");
    raw = raw.replace("- [ ]", "SAHIP-NOTU-BITIS (sahip metni)\n- [ ]");
    raw = raw.replace(/- \{\{date\}\}: <karar> \(neden: <tek cümle>\)/, "- 2020-01-01: elle yazılan satır ezilmeli");
    fs.writeFileSync(visionPath, raw, "utf8");
    const a = statements.appendStatement(cfg.root, { kind: "karar", text: "Eski karar yerini yeniye bırakacak metin", now: NOW }).entry;
    const bEntry = statements.appendStatement(cfg.root, { kind: "karar", text: "Yeni karar eski kararın yerine geçecek metin burada", supersedes: [a.id], now: later(1) }).entry;
    const aday = statements.appendStatement(cfg.root, { kind: "tercih", text: "Aday tercih VISION bölümüne girmeyecek metin", confidence: "aday", now: later(2) }).entry;
    eq(statements.syncVision(cfg.root, cfg.docs.vision).changed, true);
    const out = readText(visionPath);
    eq(out.slice(0, out.indexOf("## Sahibinin kararları")), raw.slice(0, raw.indexOf("## Sahibinin kararları")), "bölüm başlığından öncesi birebir kalmalı");
    eq(out.slice(out.indexOf("## Bitiş çizgisi")), raw.slice(raw.indexOf("## Bitiş çizgisi")), "sonraki bölümden itibaren birebir kalmalı (dokunulmaz)");
    ok(out.includes("SAHIP-NOTU-HEDEF") && out.includes("SAHIP-NOTU-BITIS"), "sahip notları bölüm dışında durmalı");
    ok(!out.includes("elle yazılan satır ezilmeli"), "işaretli aralıktaki elle satır ezilmeli");
    ok(!out.includes(aday.text), "aday VISION'a giremez");
    const lineB = out.split("\n").find((l) => l.includes(bEntry.id));
    const lineA = out.split("\n").find((l) => l.includes(a.id));
    ok(lineB && lineB.includes("2026-12-10") && lineB.includes(bEntry.text) && !lineB.includes("~~"), "etkin karar tarihli ve üzeri çizili değil: " + lineB);
    ok(lineA && lineA.includes("~~") && lineA.includes(", eski)"), "eski karar silinmez, üstü çizili: " + lineA);
    ok(out.indexOf(bEntry.id) < out.indexOf(`(${a.id}, eski)`), "en yenisi üstte");
    eq(statements.syncVision(cfg.root, cfg.docs.vision).changed, false, "ikinci üretim aynı dosyayı vermeli");
    const d = statements.appendStatement(cfg.root, { kind: "kural", text: "Sonradan eklenen kural da türevde görünecek metin", now: later(3) }).entry;
    statements.syncVision(cfg.root, cfg.docs.vision);
    const out2 = readText(visionPath);
    ok(out2.includes(d.text) && out2.indexOf(d.id) < out2.indexOf(bEntry.id), "yeni defter satırı türevde en üstte");
});

test("VISION: işaretsiz eski dosyada bölüm bütünü değişir, işaretler eklenir, bölüm dışı ve CRLF korunur; dosya yoksa no-op", () => {
    const root = tmpDir("beyan-vision-eski");
    fs.mkdirSync(path.join(root, "docs"), { recursive: true });
    const p = path.join(root, "docs", "VISION.md");
    const raw = "# Vizyon\r\n\r\n## Hedef\r\n\r\nhedef metni\r\n\r\n## Sahibinin kararları\r\n\r\n- elle yazıldı\r\n\r\n## Bitiş çizgisi\r\n\r\n- [ ] a\r\n";
    fs.writeFileSync(p, raw, "utf8");
    const e = statements.appendStatement(root, { kind: "karar", text: "İşaretsiz dosyaya da türetilecek karar burada", now: NOW }).entry;
    eq(statements.syncVision(root).changed, true);
    const out = readText(p);
    ok(out.includes(statements.VISION_BEGIN) && out.includes(statements.VISION_END), "işaretler eklenmeli");
    ok(out.includes(e.text) && out.includes(e.id), "karar bölümde");
    ok(!out.includes("elle yazıldı"), "bölüm içi elle satır ezilmeli");
    ok(out.startsWith("# Vizyon\r\n\r\n## Hedef\r\n\r\nhedef metni\r\n\r\n## Sahibinin kararları"), "bölüm öncesi CRLF ile birebir");
    ok(out.endsWith("## Bitiş çizgisi\r\n\r\n- [ ] a\r\n"), "bölüm sonrası CRLF ile birebir");
    const bare = tmpDir("beyan-vision-yok");
    eq(statements.syncVision(bare).changed, false, "VISION yoksa no-op, hata yok");
    ok(!fs.existsSync(path.join(bare, "docs", "VISION.md")), "yoktan dosya üretmemeli");
});

test("çevrim: açılış (begin) VISION kararlar bölümünü defterden türetir", () => {
    process.env.CV_STATE_HOME = path.join(tmpDir("beyan-vision-cycle"), "home");
    const cfg = project("beyan-vision-cycle"); commitAll(cfg.root);
    const visionPath = path.join(cfg.root, cfg.docs.vision);
    const e = statements.appendStatement(cfg.root, { kind: "karar", text: "Açılışta VISIONa türetilecek karar metni", now: NOW }).entry;
    ok(!readText(visionPath).includes(e.text), "açılıştan önce türevde olmamalı");
    const b = begin(cfg, { five: "10", week: "10", session: "sb-vision" }, NOW);
    eq(b.decision, "GO", b.lines.join(" / "));
    const vis = readText(visionPath);
    ok(vis.includes(e.text) && vis.includes(e.id), "begin sonrası bölümde beyan");
    ok(vis.slice(vis.indexOf("## Sahibinin kararları"), vis.indexOf("## Bitiş çizgisi")).includes(e.text), "beyan yalnız kararlar bölümünde");
    end(cfg, { id: "sb-vision", did: "vision çevrim testi", five: "11", week: "10" }, NOW);
});

// --- C7: statement.candidate olayı + outbox replay --------------------------------------------
// Faz5 biçimi: { type, id, kind, text, actor, status, supersedes, source{oturum,tur,kanal},
// confidence, at }; id defter kimliğidir (idOf), status olayda "aday" — defterde statü türetilir.
const outboxFileOf = (root) => statements.outboxFile(root); // C6+C7 tek kuyruk: .evrim/beyanlar.outbox.jsonl

test("C7 olay biçimi: statementCandidateEvent Faz5 alanlarını taşır, defter kimliğini kullanır", () => {
    const ev = statementCandidateEvent(
        { kind: "KARAR", text: "  Raporlar   tek sayfa olsun  ", supersedes: "s-a,s-a,s-b", source: { oturum: "o1", tur: "3" } },
        { now: NOW }
    );
    eq(ev.type, "statement.candidate");
    eq(ev.kind, "karar", "kind küçük harfe iner");
    eq(ev.text, "Raporlar tek sayfa olsun", "metin normalize edilir");
    eq(ev.id, statements.idOf("karar", "Raporlar tek sayfa olsun", ["s-a", "s-b"]), "id defter kimliği olmalı");
    eq(ev.actor, "harness", "varsayılan aktör harness önerisi");
    eq(ev.status, "aday", "olay statüsü: henüz deftere yazılmadı");
    eq(ev.supersedes, ["s-a", "s-b"], "supersedes tekilleştirilir");
    eq(ev.source, { oturum: "o1", tur: 3, kanal: "sohbet" }, "source{oturum,tur,kanal}, tur sayıya döner");
    eq(ev.confidence, "aday", "aday varsayılanı");
    eq(ev.at, NOW.toISOString());
    throws(() => statementCandidateEvent({ kind: "bilinmez", text: "bir şey" }, { now: NOW }), /geçersiz kind/, "geçersiz kind reddedilir");
    throws(() => statementCandidateEvent({ text: "   " }, { now: NOW }), /boş olamaz/, "boş metin reddedilir");
});

test("C7 tur içi aday: olay kayda geçer, deftere anında yazılır, tekrarı ikinci satır olmaz", () => {
    process.env.CV_STATE_HOME = path.join(tmpDir("c7-tur-ici"), "home");
    const cfg = project("c7-turistic"); commitAll(cfg.root);
    const b = begin(cfg, { five: "10", week: "10", session: "sc1" }, NOW);
    eq(b.decision, "GO", b.lines.join(" / "));
    const r = statementCandidate(cfg, { kind: "tercih", text: "Tur içinde önerilen aday tercih kaydı" }, { now: NOW });
    ok(r.written && !r.queued && !r.duplicate, "anında yazılmalı: " + JSON.stringify(r));
    eq(r.event.source.oturum, "sc1", "kaynak oturumu açık çevrimden gelir");
    eq(r.event.source.tur, 1, "kaynak turu açık çevrimin sıra numarası");
    eq(r.entry.id, r.event.id, "defter satırı olay kimliğini taşır");
    eq(statements.load(cfg.root).map((e) => [e.confidence, e.actor]), [["aday", "harness"]]);
    ok(!fs.existsSync(outboxFileOf(cfg.root)), "yazılan aday kuyrukta kalmamalı");
    const again = statementCandidate(cfg, { kind: "tercih", text: "Tur içinde önerilen aday tercih kaydı" }, { now: later(1) });
    ok(again.duplicate && !again.written, "aynı aday tekrar yazılmamalı");
    eq(statements.load(cfg.root).length, 1, "defterde tek satır");
    ok(r.lines.some((l) => l.startsWith("BEYAN_YAZILDI:") && l.includes(r.event.id)), "yazma satırı dönmeli");
    end(cfg, { id: "sc1", did: "c7 tur içi testi", five: "11", week: "10" }, NOW);
});

test("C7 başarısız yazma kuyruğa düşer, turu düşürmez; replay ve end flush'ı kuyruğu boşaltır", () => {
    process.env.CV_STATE_HOME = path.join(tmpDir("c7-kuyruk"), "home");
    const cfg = project("c7-kuyruk"); commitAll(cfg.root);
    const secret = "sk-" + "xY9".repeat(9);
    const bad = statementCandidate(cfg, { text: `anahtar ${secret} bunu sakla` }, { now: NOW, oturum: "oturum-dis", tur: 2 });
    ok(bad.queued && !bad.written, "gizlilik reddi kuyruğa düşmeli, fırlatılmamalı");
    ok(bad.error && bad.error.includes("gizlilik reddi"), "ret nedeni dönmeli: " + bad.error);
    eq(statements.load(cfg.root).length, 0, "reddedilen aday deftere girmemeli");
    ok(readText(outboxFileOf(cfg.root)).includes(bad.event.id), "olay outbox'ta kalmalı");
    // İyi aday + yırtık satır aynı kuyrukta: flush iyiyi yazar, zehirli ve yırtığı bırakır.
    const good = statementCandidateEvent({ text: "Kuyruktan yazılacak iyi aday kaydı", confidence: "beyan" }, { now: NOW, oturum: "oturum-dis", tur: 3 });
    appendText(outboxFileOf(cfg.root), JSON.stringify(good) + "\n");
    appendText(outboxFileOf(cfg.root), '{"id":"s-yarim","text":"yarı');
    const flushed = flushStatementCandidates(cfg, later(30));
    eq(flushed.written.map((w) => w.event.id), [good.id], "yalnız iyi aday yazılmalı");
    eq(flushed.kept.map((e) => e.id), [bad.event.id], "zehirli aday kuyrukta kalmalı");
    const raw = readText(outboxFileOf(cfg.root));
    ok(raw.includes(bad.event.id), "zehirli aday kuyrukta kalmalı: " + raw);
    ok(!raw.includes("s-yarim"), "yırtık satır tek kuyruk sözleşmesinde boşaltmayla düşer (C6: kuyruğa hiç girememiş kayıt tutulmaz)");
    ok(!raw.includes(good.id), "yazılan aday kuyruktan düşmeli");
    // Açılış replay'i: kuyrukta yalnız zehirli kaldı; satır görünür, defter büyümez.
    const b = begin(cfg, { five: "10", week: "10", session: "sc2" }, later(31));
    eq(b.decision, "GO", b.lines.join(" / "));
    ok(b.lines.some((l) => l.startsWith("BEYAN_KUYRUKTA:") && l.includes(bad.event.id)), "açılışta kuyruk satırı: " + b.lines.join(" / "));
    ok(b.lines.includes("KARARLAR (1):") && b.lines.join("\n").includes("Kuyruktan yazılacak"), "replay'lenmiş beyan açılış özetine girmeli");
    const e = end(cfg, { id: "sc2", did: "c7 kuyruk testi", five: "11", week: "10" }, later(32));
    ok(e.some((l) => l.startsWith("BEYAN_KUYRUKTA:")), "kapanış flush'ı da kuyruğu yoklamalı");
    eq(statements.load(cfg.root).length, 1, "defterde yalnız iyi aday");
});

test("C7 açılış replay'i: önceki turdan kalan aday begin'de yazılır ve özet öncesi görünür", () => {
    process.env.CV_STATE_HOME = path.join(tmpDir("c7-replay"), "home");
    const cfg = project("c7-replay"); commitAll(cfg.root);
    const ev = statementCandidateEvent(
        { kind: "kural", text: "Açılış replay adayının kuralı", confidence: "beyan", actor: "owner" },
        { now: NOW, oturum: "onceki-oturum", tur: 7 }
    );
    appendText(outboxFileOf(cfg.root), JSON.stringify(ev) + "\n");
    const b = begin(cfg, { five: "10", week: "10", session: "sc3" }, later(5));
    eq(b.decision, "GO", b.lines.join(" / "));
    const joined = b.lines.join("\n");
    ok(b.lines.some((l) => l.startsWith("BEYAN_YAZILDI:") && l.includes(ev.id)), "replay satırı açılışta: " + joined);
    ok(joined.includes("KARARLAR (1):") && joined.includes("Açılış replay adayının kuralı"), "replay aday özet bloğunda");
    ok(b.lines.findIndex((l) => l.startsWith("BEYAN_YAZILDI:")) < b.lines.findIndex((l) => l.startsWith("KARARLAR")), "replay özetten önce koşmalı");
    eq(statements.load(cfg.root).map((x) => [x.id, x.actor, x.source]), [[ev.id, "owner", { oturum: "onceki-oturum", tur: 7, kanal: "sohbet" }]], "kaynak olaydan aynen taşınmalı");
    ok(!fs.existsSync(outboxFileOf(cfg.root)), "boşalan kuyruk dosyası kalkmalı");
    const again = replayStatementOutbox(cfg, later(6));
    eq(again.lines, [], "kuyruk boşken replay sessiz no-op");
    end(cfg, { id: "sc3", did: "c7 replay testi", five: "11", week: "10" }, later(7));
});
