// Documents promise things to the owner and to agents; these tests keep the promises true.
import fs from "node:fs";
import path from "node:path";
import { test, eq, ok } from "./harness.js";
import { readText } from "../core/lib/util.js";
import { PKG_ROOT, TEMPLATE_DIR, defaults } from "../core/lib/config.js";

const doc = (rel) => readText(path.join(PKG_ROOT, rel));

test("belge: OWNER_GUIDE'ın gösterdiği dosyalar ve ayarlar gerçekten var", () => {
    const g = doc("docs/OWNER_GUIDE.md");
    for (const w of ["DUR", "ÖNCE:", "NOTLAR.md", "OZET.md", "SORULAR.md"]) ok(g.includes(w), "eksik: " + w);
    for (const rel of new Set(g.match(/\.evrim\/[\w./]+\.(md|json)/g))) ok(fs.existsSync(path.join(TEMPLATE_DIR, rel)), "şablonda yok: " + rel);
    ok(g.includes("dailyBudget") && typeof defaults().delegate.dailyBudget === "number", "dailyBudget config'de");
    const gates = defaults().autonomy.gates;
    ok(g.includes(`%${gates.fiveHourNoNewStep}`) && g.includes(`%${gates.fiveHourExit}`), "kapı yüzdeleri config ile aynı");
    ok(g.includes(`${defaults().autonomy.lockStaleMinutes} dakika`), "kilit bayatlığı config ile aynı");
    ok(g.includes("claudevrim init") && g.includes("/loop başla"), "kurulum ve başlatma akışı README bölüm 1 ile aynı");
    eq(/`(node|deno) /.test(g), false, "sahip rehberinde komut satırı yok");
});

test("belge: INVENTORY §4'teki 16 dersin her birinin 'nereye gitti' hücresi var ve gösterdiği dosyalar var", () => {
    const inv = doc("docs/INVENTORY.md");
    const sec = inv.slice(inv.indexOf("## 4. "), inv.indexOf("## 5. "));
    const rows = sec.split("\n").filter((l) => /^\| \d+ \|/.test(l));
    eq(rows.map((l) => Number(l.split("|")[1])), Array.from({ length: 16 }, (_, i) => i + 1), "16 ders sırayla");
    for (const r of rows) {
        const cell = r.replace(/\s*\|\s*$/, "").split(" | ").pop().trim();
        ok(cell.length > 10, "boş hücre: ders " + r.split("|")[1]);
        for (const m of cell.matchAll(/`((?:core|skills|templates|docs|tests|evolution|bin)\/[^`\s]+|\.evrim\/[^`\s]+)`/g)) {
            const rel = m[1].startsWith(".evrim/") ? "templates/project/" + m[1] : m[1];
            ok(fs.existsSync(path.join(PKG_ROOT, rel)), `ders ${r.split("|")[1]}: yok: ${m[1]}`);
        }
    }
});

test("belge: METHOD'daki eşikler config ile aynı; projeye özgü ad yok", () => {
    const m = doc("docs/METHOD.md"), d = defaults();
    const g = d.autonomy.gates;
    ok(m.includes(`%${g.fiveHourNoNewStep}`) && m.includes(`%${g.fiveHourExit}`) && m.includes(`${g.weeklyBase} + ${g.weeklySlope}·f`), "kapılar");
    ok(m.includes(`${d.autonomy.lockStaleMinutes} dakika`) && m.includes(`${d.autonomy.watchdog.delegateNoCommitMinutes} dakika`) && m.includes(`%${g.stepShareAlarm}`), "kilit, bekçi");
    ok(m.includes(`≤${d.evolution.lessonsMax} satır`) && m.includes(`≤%${d.evolution.distillQuotaShare}`), "evrim sınırları");
    eq(/fotosop|photopea/i.test(m), false, "projeye özgü ad");
});

test("belge: core/* klasörlerinin README'si yer tutucu değil", () => {
    for (const d of fs.readdirSync(path.join(PKG_ROOT, "core"), { withFileTypes: true }).filter((e) => e.isDirectory() && !["cli", "lib"].includes(e.name))) {
        const t = readText(path.join(PKG_ROOT, "core", d.name, "README.md"), "");
        ok(t.split("\n").length > 10 && !/Boş: Fable/.test(t), "yer tutucu: core/" + d.name);
    }
});

test("beceri: her Türkçe becerinin İngilizcesi var; ad ve çağırdığı cv komutları aynı; --lang en onları kurar", async () => {
    const dir = (l) => path.join(PKG_ROOT, "skills", l);
    const names = fs.readdirSync(dir("tr")).sort();
    eq(fs.readdirSync(dir("en")).sort(), names, "aynı beceriler");
    const cmds = (t) => [...new Set([...t.matchAll(/`cv ([a-z-]+)(?: ([a-z]+))?((?: --[a-z-]+)*)/g)].map((m) => m[1] + (m[2] ? " " + m[2] : "") + m[3]))].sort();
    for (const n of names) {
        const tr = readText(path.join(dir("tr"), n, "SKILL.md")), en = readText(path.join(dir("en"), n, "SKILL.md"));
        eq(en.match(/^name: (.+)$/m)[1], tr.match(/^name: (.+)$/m)[1], n + " adı");
        eq(cmds(en), cmds(tr), n + " cv komutları");
        ok(/^description: .{40,}/m.test(en) && !/[çğışöüÇĞİŞÖÜ]{2,}/.test(en.match(/^description: (.+)$/m)[1]), n + " açıklaması İngilizce");
    }
    const { init } = await import("../core/cli/init.js");
    const { tmpDir } = await import("./harness.js");
    const p = tmpDir("en");
    init(p, { name: "en", lang: "en" });
    ok(readText(path.join(p, ".claude/skills/otonom/SKILL.md")).includes("# Autonomous cycle"), "İngilizce beceri kuruldu");
});

// Cold start: a fresh model opened in a project reads CLAUDE.md -> AGENTS.md -> the package README.
// Each question below was put to context-free agents; the facts are what a correct answer needs.
// If a document stops carrying one of them, a cold agent gets that question wrong again.
export const COLD_START = [
    { q: "Bu sistemi yeni bir projeye nasıl kurarım?", where: "readme", facts: ["git clone", "Node ≥ 18 ya da Deno", "bin/cv.cmd init", "cv-init", "cv adopt", "cv update --apply"] },
    { q: "Gözetimsiz bir çevrim nasıl başlar ve adım adım nasıl işler?", where: "readme", facts: ["otonom becerisini yükle ve bir çevrim yap", "/loop", "cv cycle begin", "KARAR", "cv cycle end", "OZET.md"] },
    { q: "Yalnız bu projeye özgü ders ile her projede geçerli ders nasıl yazılır, ne olur?", where: "readme", facts: ["cv lesson \"<ders>\"", "--evrensel", "DERSLER.md", "[evrensel→taşındı", "[evrensel]"] },
    { q: "Kota yüksekken ne olur?", where: "readme", facts: ["%85", "%90", "60 + 30·f", "KUCUK", "CIK", "cv cycle sleep"] },
    { q: "Pakete bir değişiklik nasıl girer, diğer projeler nasıl alır?", where: "readme", facts: ["evrim/<ad>", "cv evolve", "bench/", "gizlilik", "REJECTED.md", "cv update --apply"] },
    { q: "Döngü dışında, normal oturumda genel bir ders öğrendim; ne yaparım?", where: "agents", facts: ["döngü dışında da", "--evrensel", "damıtmayı bekleme"] },
    { q: "Hiçbir şey kurulu olmayan bir bilgisayarda yeni proje nasıl başlar?", where: "readme", facts: ["Releases", "claudevrim.exe", "claudevrim init", "merhaba", "\"kurulum\": \"bekliyor\"", "/loop başla", "claudevrim guncelle"] },
    { q: "Pakete push yetkim yoksa evrensel dersim nereye gider?", where: "readme", facts: ["~/.claudevrim/evrensel/DERSLER.md", ".evrim/evrensel.md", "hiçbiri silinmez"] },
    { q: "Push yapabilir miyim? Proje ile paket farkı?", where: "both", facts: ["push", "cv lesson --evrensel", "cv evolve"] }
];

test("belge: soğuk başlangıç soruları README ve proje şablonundan cevaplanıyor", () => {
    const readme = doc("README.md"), agents = readText(path.join(TEMPLATE_DIR, "AGENTS.md"));
    eq(readText(path.join(TEMPLATE_DIR, "CLAUDE.md")).trim(), "@AGENTS.md", "şablon CLAUDE.md AGENTS.md'yi içe alır");
    eq(doc("CLAUDE.md").trim(), "@AGENTS.md", "paket CLAUDE.md AGENTS.md'yi içe alır");
    ok(agents.includes("## claudevolution") && agents.includes("packageHome") && agents.includes("README.md"), "şablon AGENTS paket README'sine yol gösterir");
    for (const { q, where, facts } of COLD_START) {
        const texts = where === "both" ? [readme, agents] : [where === "agents" ? agents : readme];
        for (const t of texts) for (const f of facts) ok(t.includes(f), `${q} → ${where}: eksik "${f}"`);
    }
    const g = defaults().autonomy.gates;
    ok(readme.includes(`%${g.fiveHourNoNewStep}`) && readme.includes(`${g.weeklyBase} + ${g.weeklySlope}·f`), "README kapıları config ile aynı");
    for (const s of ["tr", "en"]) {
        const never = doc(`skills/${s}/otonom/SKILL.md`).split("\n").filter((l) => /^- .*push/i.test(l));
        ok(never.length > 0 && never.every((l) => l.includes("cv lesson --evrensel")), s + " otonom: push yasağı paket istisnasını söylüyor");
    }
});

test("doctor: AGENTS.md'de claudevolution bölümü yoksa söyler", async () => {
    const { init } = await import("../core/cli/init.js");
    const { check } = await import("../core/cli/doctor.js");
    const { tmpDir } = await import("./harness.js");
    const p = tmpDir("cold");
    init(p, { name: "cold" });
    const has = (r) => r.rows.some(([, t]) => /claudevolution bölümü yok/.test(t));
    eq(has(check(p)), false, "şablonla kurulan projede bölüm var");
    fs.writeFileSync(path.join(p, "AGENTS.md"), "# kurallar\n");
    eq(has(check(p)), true, "bölüm silinince uyarı");
});

test("cv setup: kullanıcı becerisi paketin yerini söyler, ikinci kez aynı kalır; README anlatır", async () => {
    const { setup, userSkillText } = await import("../core/cli/setup.js");
    const { tmpDir } = await import("./harness.js");
    const file = path.join(tmpDir("setup"), "skills", "claudevolution", "SKILL.md");
    eq(setup({ file, pkg: "C:\\paket" }), "yeni");
    eq(setup({ file, pkg: "C:\\paket" }), "aynı");
    const t = readText(file);
    ok(/^name: claudevolution$/m.test(t) && t.includes("C:/paket/README.md") && !t.includes("{{pkg}}"), "beceri metni");
    ok(userSkillText("x").includes("bin/cv.cmd init"), "kurulum adımı");
    const readme = doc("README.md");
    for (const f of ["cv setup", "<proje>/claudevolution/", ".gitignore"]) ok(readme.includes(f), "README: " + f);
    ok(doc("AGENTS.md").includes("bin/cv.cmd setup"), "paket AGENTS.md makine kurulumunu söyler");
});

// E5 (MOTOR_V2_PLAN D4): the command list's single source is the COMMANDS table in bin/cv.js —
// it is also the dispatcher and the `cv help` output. Every enumeration of the list must match
// it exactly in both directions (missing or extra = fail). The expected set is parsed from
// bin/cv.js at run time, never copied here, so a command added later is covered the moment it
// lands in COMMANDS. Pseudo-commands handled before the table (help, version) are not commands;
// helpers in core/cli (migrate, prereq, _project) export no run() and are not commands either.
const commandSource = () => {
    const cv = doc("bin/cv.js");
    const start = cv.indexOf("const COMMANDS = {");
    ok(start >= 0, "bin/cv.js COMMANDS tablosu");
    const block = cv.slice(start, cv.indexOf("\n};", start));
    return [...block.matchAll(/^\s*([a-z][a-z-]*):\s*"/gm)].map((m) => m[1]).sort();
};
const listDiff = (listed, source) => ({
    missing: source.filter((c) => !listed.includes(c)),
    extra: listed.filter((c) => !source.includes(c)),
});

test("belge: komut listesi (bin/cv.js COMMANDS) dispatch ile birebir — core/cli run() dosyaları", () => {
    const source = commandSource();
    const dir = path.join(PKG_ROOT, "core", "cli");
    const files = fs.readdirSync(dir)
        .filter((f) => f.endsWith(".js") && !f.startsWith("_") && /export\s+(async\s+)?function\s+run\s*\(/.test(readText(path.join(dir, f))))
        .map((f) => f.replace(/\.js$/, "")).sort();
    const d = listDiff(files, source);
    eq(d.missing, [], "COMMANDS'ta olup core/cli'de run() dosyası olmayan komut");
    eq(d.extra, [], "core/cli'de run() olup COMMANDS'ta olmayan dosya");
});

test("belge: README §5 komut listesi tek kaynak (bin/cv.js COMMANDS) ile birebir", () => {
    const source = commandSource();
    const readme = doc("README.md");
    const start = readme.indexOf("## 5. Komutlar");
    ok(start >= 0, "README §5 başlığı");
    const sec = readme.slice(start, readme.indexOf("\n## ", start));
    const listed = new Set();
    for (const line of sec.split("\n")) {
        if (!/^cv\s/.test(line)) continue; // the claudevrim launcher line is not a cv command line
        for (const m of line.matchAll(/\bcv\s+([a-z][a-z-]*)/g)) listed.add(m[1]);
        // "cv init | adopt | update" alternatives carry spaces; "begin|end" subcommands do not.
        for (const m of line.matchAll(/\|\s+([a-z][a-z-]*)(?=\s|$)/g)) listed.add(m[1]);
    }
    const d = listDiff([...listed].sort(), source);
    eq(d.missing, [], "README §5'te eksik komut");
    eq(d.extra, [], "README §5'te tek kaynakta olmayan komut");
});

test("belge: core/cli README tablosu ve komut sayısı tek kaynak ile birebir", () => {
    const source = commandSource();
    const t = doc("core/cli/README.md");
    const listed = new Set();
    for (const line of t.split("\n").filter((l) => l.startsWith("|"))) for (const m of line.matchAll(/`([a-z][a-z-]*)`/g)) listed.add(m[1]);
    const d = listDiff([...listed].sort(), source);
    eq(d.missing, [], "core/cli/README tablosunda eksik komut");
    eq(d.extra, [], "core/cli/README tablosunda tek kaynakta olmayan komut");
    const count = t.match(/\b(\d+) komut/);
    ok(count, "core/cli/README komut sayısı cümlesi");
    eq(Number(count[1]), source.length, "core/cli/README komut sayısı");
});

test("belge: STANDARD 'Pakette ne var' tablosundaki komutlar tek kaynak ile birebir", () => {
    const source = commandSource();
    const std = doc("docs/STANDARD.md");
    const start = std.indexOf("## Pakette ne var");
    ok(start >= 0, "STANDARD komut tablosu bölümü");
    const sec = std.slice(start, std.indexOf("\n## ", start));
    // Only `cv <name>` tokens are commands; bare backticked words there are skill names or subcommands.
    const listed = [...new Set([...sec.matchAll(/`cv\s+([a-z][a-z-]*)/g)].map((m) => m[1]))].sort();
    const d = listDiff(listed, source);
    eq(d.missing, [], "STANDARD tablosunda eksik komut");
    eq(d.extra, [], "STANDARD tablosunda tek kaynakta olmayan komut");
});
