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
import { begin, end, prime } from "../core/autonomy/cycle.js";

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
