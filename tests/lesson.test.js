// cv lesson --evrensel: a universal lesson reaches the package (and its remote) at once.
// Throwaway package repo with a bare "remote"; the bench is injected (as in evolve.test.js).
import fs from "node:fs";
import path from "node:path";
import { test, tmpDir, eq, ok, throws } from "./harness.js";
import { git, isWindows, readJson, readText, run, writeJson, writeText } from "../core/lib/util.js";
import { promote, problems, slug } from "../core/evolve/lesson.js";
import { cvCmd } from "../core/cli/init.js";
import { PKG_ROOT } from "../core/lib/config.js";

const BASE = { version: "1.0.0", A: { ok: true, passed: 10, total: 10 }, B: { passed: 20, total: 20, failed: [] }, sizes: { codeLines: 1000, skillLines: 100, templateLines: 100 } };
const same = () => structuredClone(BASE);

function pkgRepo() {
    const dir = tmpDir("ders"), root = path.join(dir, "paket"), remote = path.join(dir, "uzak.git");
    git(["init", "-q", "--bare", remote], dir);
    git(["init", "-q", "-b", "main", root], dir);
    for (const [k, v] of [["user.email", "test@example.invalid"], ["user.name", "test"], ["commit.gpgsign", "false"]]) git(["config", k, v], root);
    writeJson(path.join(root, "package.json"), { name: "p", version: "1.0.0" });
    writeJson(path.join(root, "bench/baseline.json"), BASE);
    writeText(path.join(root, "evolution/CHANGELOG.md"), "# Evrim günlüğü\n\n");
    writeText(path.join(root, "evolution/universal/DERSLER.md"), "# Evrensel dersler\n\n");
    // Ten registrations so BASE's Tier A total (10) matches the on-disk recount the evolve audit makes.
    writeText(path.join(root, "tests", "a.test.js"), Array.from({ length: 10 }, (_, i) => `test("t${i + 1}", () => {});`).join("\n") + "\n");
    git(["add", "-A"], root); git(["commit", "-qm", "ilk"], root);
    git(["remote", "add", "origin", remote], root); git(["push", "-q", "origin", "main"], root);
    return { root, remote };
}

test("ders: evrensel ders hemen pakete girer, sürüm +1, uzak depoya gider, dal silinir", () => {
    const { root, remote } = pkgRepo();
    const r = promote({ root, text: "Test koşarken derleme başlatma: çıktı dosyası kilitli kalır", source: "deneme", bench: same, stamp: 123456 });
    ok(r.accepted, r.lines.join("\n"));
    eq(readJson(path.join(root, "package.json")).version, "1.0.1");
    ok(/Test koşarken derleme başlatma.*\(deneme \d{4}-\d{2}-\d{2}\)/.test(readText(path.join(root, "evolution/universal/DERSLER.md"))), "satır eklendi");
    eq(git(["rev-parse", "main"], remote).out, git(["rev-parse", "main"], root).out, "uzak depo güncel");
    eq(git(["branch", "--list", "evrim/*"], root).out, "", "aday dalı silindi");
    eq(git(["rev-parse", "--abbrev-ref", "HEAD"], root).out, "main");
});

test("ders: hata türü HATALAR.md'ye başlıkla gider (dosya yoksa açılır)", () => {
    const { root } = pkgRepo();
    const r = promote({ root, text: "Sarmalayıcı .cmd başka .cmd'yi call ile çağırınca argümandaki yüzde işaretleri ikinci kez açılır", kind: "hata", bench: same });
    ok(r.accepted, r.lines.join("\n"));
    ok(/^## Sarmalayıcı \.cmd/m.test(readText(path.join(root, "evolution/universal/HATALAR.md"))), "başlık");
});

test("ders: proje adı, kişisel yol, kirli ağaç ya da yanlış dal reddedilir; paket değişmez", () => {
    const { root } = pkgRepo();
    const J = (...p) => p.join("");
    ok(problems("dukkan rapor ekranı iki kez çiziliyor, bekle", { projectWords: ["dukkan"] }).some((p) => /proje adı/.test(p)), "proje adı");
    ok(problems(J("bkz C:\\", "Users\\ali\\x dosyası her zaman bozuk"), {}).some((p) => /gizlilik/.test(p)), "kişisel yol");
    throws(() => promote({ root, text: "kısa", bench: same }), /çok kısa/, "kısa");
    writeText(path.join(root, "kirli.txt"), "x");
    throws(() => promote({ root, text: "Uzun çıktıyı okumak kotayı yiyor, kes", bench: same }), /temiz değil/, "kirli");
    fs.rmSync(path.join(root, "kirli.txt"));
    eq(readJson(path.join(root, "package.json")).version, "1.0.0");
    eq(slug("Test koşarken derleme: exe kilitli!"), "test-kosarken-derleme-exe-kilitli");
});

test("ders: source etiketi gizlilik taramasından geçer; uyuşmada fail-closed, hiçbir şey yazılmaz (B3)", () => {
    const { root } = pkgRepo();
    const J = (...p) => p.join("");
    const goodText = "Uzun çıktıyı okumak kotayı yiyor, gereksiz kısmı kes";
    const mail = J("kisi@", "ornek-disi.test");
    const secret = J("sk-", "x".repeat(24));
    const pathLeak = J("C:\\", "Users\\ali\\proje dosyası");
    ok(problems(goodText, { source: mail }).some((p) => /kaynak etiketi gizlilik: e-posta/.test(p)), "source e-posta");
    ok(problems(goodText, { source: secret }).some((p) => /kaynak etiketi gizlilik: anahtar/.test(p)), "source anahtar");
    ok(problems(goodText, { source: pathLeak }).some((p) => /kaynak etiketi gizlilik: kişisel yol/.test(p)), "source kişisel yol");
    ok(problems(goodText, { source: "dukkan denemesi", projectWords: ["dukkan"] }).some((p) => /kaynak etiketinde proje adı/.test(p)), "source proje adı");
    eq(problems(goodText, { source: "deneme" }), [], "temiz source geçer");
    const before = readText(path.join(root, "evolution/universal/DERSLER.md"));
    throws(() => promote({ root, text: goodText, source: mail, bench: same }), /kaynak etiketi gizlilik: e-posta/, "source e-posta promote reddi");
    throws(() => promote({ root, text: goodText, kind: "hata", source: secret, bench: same }), /kaynak etiketi gizlilik: anahtar/, "source anahtar promote reddi");
    throws(() => promote({ root, text: goodText, source: pathLeak, bench: same }), /kaynak etiketi gizlilik: kişisel yol/, "source kişisel yol promote reddi");
    eq(readText(path.join(root, "evolution/universal/DERSLER.md")), before, "ders yazılmadı");
    ok(!fs.existsSync(path.join(root, "evolution/universal/HATALAR.md")), "hata dosyası açılmadı");
    eq(readJson(path.join(root, "package.json")).version, "1.0.0", "sürüm değişmedi");
    eq(git(["branch", "--list", "evrim/*"], root).out, "", "aday dalı kalmadı");
    eq(git(["status", "--porcelain"], root).out, "", "çalışma ağacı temiz");
});

test("ders(cli makine): gizli source evrensel katmana yazılmaz; temiz source etiket olarak gider", async () => {
    const { init } = await import("../core/cli/init.js");
    const { run: lessonRun } = await import("../core/cli/lesson.js");
    const { lessonTarget, userUniversal } = await import("../core/lib/home.js");
    const J = (...p) => p.join("");
    const home = tmpDir("cvhome"), beforeEnv = process.env.CLAUDEVRIM_HOME;
    process.env.CLAUDEVRIM_HOME = home;
    try {
        writeJson(path.join(home, "kurulum.json"), { paket: PKG_ROOT, gelistirici: false });
        eq(lessonTarget(), "makine", "geliştirici olmayan makine");
        const p = tmpDir("lproj");
        init(p, { name: "bazalt" });
        const cleanText = "Uzun komutu arka planda koş, bitişini bekle, yoklama yapma";
        const bad = await lessonRun({ _: [cleanText], evrensel: true, dir: p, source: J("kisi@", "ornek-disi.test") });
        eq(bad, 1, "gizli source reddedilir");
        ok(!fs.existsSync(userUniversal("ders")) || !readText(userUniversal("ders")).includes("Uzun komutu"), "makine katmanına yazılmadı");
        const local = readText(path.join(p, ".evrim/otonom/DERSLER.md"));
        ok(local.includes("[evrensel]"), "yerelde [evrensel] kaldı");
        ok(!local.includes("ornek-disi"), "gizli etiket yerelde de yok");
        eq(await lessonRun({ _: [cleanText], evrensel: true, dir: p, source: "deneme" }), 0, "temiz source geçer");
        ok(/\(deneme \d{4}-\d{2}-\d{2}\)/.test(readText(userUniversal("ders"))), "temiz source etiket olarak yazıldı");
    } finally {
        if (beforeEnv === undefined) delete process.env.CLAUDEVRIM_HOME; else process.env.CLAUDEVRIM_HOME = beforeEnv;
    }
});

test("ders: ölçüm kapısı kırılırsa ret; yerel dal kalmaz, main temiz", () => {
    const { root } = pkgRepo();
    const r = promote({ root, text: "Her zaman şunu yap: önce testleri koş, sonra derle", bench: () => ({ ...same(), B: { passed: 19, total: 20, failed: [{ id: "x", fails: ["y"] }] } }) });
    ok(!r.accepted && /Kat B/.test(r.why), r.why);
    eq(git(["branch", "--list", "evrim/*"], root).out, "");
    eq(git(["status", "--porcelain"], root).out, "");
});

test("cv.cmd sarmalayıcısı call kullanmaz; yüzde işaretli argüman bozulmadan geçer", () => {
    const text = cvCmd(PKG_ROOT);
    eq(/\bcall\b/i.test(text), false, "call yok");
    if (!isWindows) return;
    const dir = tmpDir("shim");
    const shim = path.join(dir, "cv.cmd");
    writeText(shim, text);
    const r = run("cmd.exe", ["/d", "/c", shim, "version", "--x", "%34-%39"], { timeoutMs: 60000 });
    ok(r.ok, r.text);
    // The version command ignores extra flags; what matters is that cmd did not expand %3.
    // No ">" in an unquoted argument: cmd would redirect into a file named "%39" in the working folder.
    const echo = path.join(dir, "echo.cmd");
    // Both launch lines (Node and the Deno fallback) print their arguments instead.
    writeText(echo, text.replace(/^(node|deno run -A --quiet) "%CV_PKG%\\bin\\cv\.js" %\*(?=\r?$)/gm, "echo %*"));
    ok((readText(echo).match(/^echo %\*/gm) || []).length === 2, "iki satır da echo oldu");
    // As cv cycle end gets it: a quoted value with spaces ("5s %34->%39, 0 $").
    const e = run("cmd.exe", ["/d", "/c", echo, "cycle", "end", "--cost", "5s %34->%39, 0 $"], { timeoutMs: 60000 });
    ok(e.out.includes("%34->%39"), "yüzde korunmalı: " + e.out);
    // Exit code survives the launch (E4 probe): each launch line is followed by its own
    // "exit /b %errorlevel%" line — "& exit /b" on the launch line itself dropped node's code.
    const lines = text.split("\r\n");
    for (let i = 0; i < lines.length; i++) if (/cv\.js" %\*|^claudevrim %/.test(lines[i])) eq(lines[i + 1], "exit /b %errorlevel%", "launch satırını kendi exit satırı izler: " + lines[i]);
    const self = path.join(dir, "self.cmd");
    // The rewrite happens while the launch line runs (as node rewrites cv.cmd), then the line's own exit follows.
    writeText(self, ["@echo off", `(echo @echo off> "${self}") & (echo echo BOZUK>> "${self}") & (echo echo BOZUK>> "${self}") & echo TEK & exit /b`, "echo FAZLA", ""].join("\r\n"));
    const s = run("cmd.exe", ["/d", "/c", self], { timeoutMs: 60000 });
    ok(s.out.includes("TEK") && !s.out.includes("BOZUK") && !s.out.includes("FAZLA"), "kendini yeniden yazan dosyada fazladan satır okunmaz: " + s.out);
});
