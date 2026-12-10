// claudevrim: the downloadable launcher, the machine home, two universal layers, the new-project flow.
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { test, tmpDir, eq, ok } from "./harness.js";
import { git, readJson, readText, writeJson, writeText } from "../core/lib/util.js";
import { PKG_ROOT, defaults } from "../core/lib/config.js";
import { lessonTarget, userUniversal } from "../core/lib/home.js";
import { keyOf, merged, projectLessons, render, writeProject } from "../core/evolve/merge.js";

// Run fn with CLAUDEVRIM_HOME pointing at a fresh temp home (never the real ~/.claudevrim).
async function withHome(fn, kur) {
    const home = tmpDir("cvhome"), before = process.env.CLAUDEVRIM_HOME;
    process.env.CLAUDEVRIM_HOME = home;
    if (kur) writeJson(path.join(home, "kurulum.json"), kur);
    try { return await fn(home); } finally { if (before === undefined) delete process.env.CLAUDEVRIM_HOME; else process.env.CLAUDEVRIM_HOME = before; }
}

test("claudevrim: evrensel dersler iki katmandan birleşir; aynı ders bir kez, hiçbiri kaybolmaz", async () => {
    await withHome(async () => {
        const pkg = tmpDir("pkg");
        writeText(path.join(pkg, "evolution/universal/DERSLER.md"), "# x\n\n- Ortak ders burada (2026-01-01)\n- Yalnız pakette\n");
        writeText(userUniversal("ders"), "# y\n\n- ortak  ders burada (2026-02-02)\n- Yalnız bu makinede (2026-02-03)\n");
        const m = merged({ pkg });
        eq(m.fromPkg.length, 2, "paket");
        eq(m.fromMachine, ["- Yalnız bu makinede (2026-02-03)"], "makineden yalnız yeni olan");
        eq(keyOf("- A  b (2026-01-01)"), "a b");
        const text = render(m);
        ok(text.includes("## Paket") && text.includes("## Bu makine") && text.includes("Yalnız pakette"), "iki bölüm");
        const root = tmpDir("proj");
        writeProject(root, { pkg });
        eq(projectLessons(root).length, 3, "projede 3 ders");
    });
});

test("claudevrim: geliştirici olmayan makinede cv lesson --evrensel makine katmanına yazar ve projeye yansır", async () => {
    await withHome(async () => {
        eq(lessonTarget(), "makine");
        const { init } = await import("../core/cli/init.js");
        const { run } = await import("../core/cli/lesson.js");
        const p = tmpDir("lproj");
        init(p, { name: "bazalt" });
        const code = await run({ _: ["Uzun komutu arka planda koş, bitişini bekle, yoklama yapma"], evrensel: true, dir: p });
        eq(code, 0);
        ok(readText(userUniversal("ders")).includes("Uzun komutu arka planda"), "makine katmanında");
        ok(readText(path.join(p, ".evrim/otonom/DERSLER.md")).includes("[evrensel→taşındı makine]"), "yerel işaret");
        ok(readText(path.join(p, ".evrim/evrensel.md")).includes("Uzun komutu arka planda"), "projeye yansıdı");
        eq(await run({ _: ["bazalt projesinde senkron bozuldu, düzelt"], evrensel: true, dir: p }), 1, "proje adı geçen ders reddedilir");
    }, { paket: PKG_ROOT, gelistirici: false });
    await withHome(async () => eq(lessonTarget(), "paket", "geliştirici makinesi pakete yazar"), { paket: PKG_ROOT, gelistirici: true });
    await withHome(async () => eq(lessonTarget(), "paket", "claudevrim kurulmamış: eski davranış"));
});

test("claudevrim init: yeni klasör git deposu olur, kurulum bekliyor, ilk commit yalnız kurulan dosyalar", async () => {
    await withHome(async () => {
        const { run } = await import("../core/cli/init.js");
        const p = tmpDir("bazalt");
        writeText(path.join(p, "benim-notum.txt"), "dokunma");
        await run({ _: [], dir: p, name: "bazalt", "no-doctor": true, "no-setup": true });
        ok(git(["rev-parse", "--git-dir"], p).ok, "git deposu");
        eq(readJson(path.join(p, ".evrim/config.json")).kurulum, "bekliyor");
        ok(fs.existsSync(path.join(p, ".evrim/evrensel.md")), "evrensel dersler");
        const head = git(["log", "--oneline", "-1"], p);
        if (head.ok) {
            const files = git(["show", "--name-only", "--format=", "HEAD"], p).out.split(/\r?\n/);
            ok(files.includes("AGENTS.md") && !files.includes("benim-notum.txt"), "sahibinin dosyası commit'e girmedi");
        }
        ok(readText(path.join(p, "AGENTS.md")).includes("## Oturumun ilk işi"), "ilk iş kuralı");
        ok(readText(path.join(p, ".gitignore")).includes(".evrim/evrensel.md"), "üretilmiş dosya git dışı");
    });
});

test("claudevrim: kısayollar Node ve Deno yoksa başlatıcıya düşer; başlatıcı yalnız node: kullanır; yayın iş akışı var", async () => {
    const { cvCmd } = await import("../core/cli/init.js");
    const t = cvCmd("C:\\p");
    ok(/:claudevrim\r\nclaudevrim %\*/.test(t) && !/\bcall\b/i.test(t), "cmd yedeği");
    const src = readText(path.join(PKG_ROOT, "bin/claudevrim.js"));
    eq([...src.matchAll(/^import .* from "([^"]+)"/gm)].map((m) => m[1]).filter((s) => !s.startsWith("node:")), [], "yalnız node: içe aktarımı");
    ok(src.includes("m.main(args)"), "paketi main ile çağırır");
    const { main } = await import("../bin/cv.js");
    eq(typeof main, "function");
    const wf = readText(path.join(PKG_ROOT, ".github/workflows/release.yml"));
    ok(wf.includes("deno compile") && wf.includes("claudevrim.exe") && wf.includes("gh release create"), "yayın");
    eq(defaults().kurulum, "bekliyor", "şablon yeni projeyi bekliyor işaretler");
    const uskill = readText(path.join(PKG_ROOT, "templates/user/claudevolution/SKILL.md"));
    ok(uskill.includes("bekliyor") && uskill.includes("cv-init"), "makine becerisi keşif görüşmesini başlatır");
    for (const s of ["tr", "en"]) {
        const ci = readText(path.join(PKG_ROOT, `skills/${s}/cv-init/SKILL.md`));
        ok(ci.includes("/loop başla") && ci.includes("delegate.policy") && ci.includes('"tamam"'), s + " cv-init: politika, kurulum tamam, /loop başla");
        ok(readText(path.join(PKG_ROOT, `skills/${s}/otonom/SKILL.md`)).includes("/loop başla"), s + " otonom: başla");
    }
});

test("claudevrim sync: reset --hard yok, fetch zaman aşımı sinyaline sahip", () => {
    const src = readText(path.join(PKG_ROOT, "bin/claudevrim.js"));
    const start = src.indexOf("async function sync");
    const end = src.indexOf("\nasync function runCv", start);
    ok(start >= 0 && end > start, "sync gövdesi bulunur");
    const syncSrc = src.slice(start, end);
    ok(!syncSrc.includes("reset --hard"), "sync içinde reset --hard yok (pull başarısızsa yumuşak dönüş)");
    ok(syncSrc.includes("diskteki sürüm kullanılıyor"), "pull başarısızsa diskteki sürüm mesajı");
    ok(syncSrc.includes("AbortController") && syncSrc.includes("setTimeout(() => ctl.abort(), 120000)"), "fetch 120 sn AbortController zaman aşımı");
    ok(syncSrc.includes("signal: ctl.signal"), "fetch zaman aşımı sinyalini taşır");
    ok(syncSrc.includes('"tar"') && syncSrc.includes("timeout: 120000"), "tar çağrısı 120 sn zaman aşımı taşır");
    ok(syncSrc.includes('".yeni-"') && syncSrc.includes("process.pid"), "geçici ad PID bileşenli, sabit değil");
});

// E3: launcher path resolution (bin/cv.js main check + bin/cv shell) — symlink/junction,
// relative vs absolute, and case edges. Normal paths must stay byte-identical in behavior.
test("claudevrim başlatıcı: cv.js ana-modül denetimi symlink/göreli/harf sınırlarında doğru eşleşir", async () => {
    const { spawnSync } = await import("node:child_process");
    const { pathToFileURL } = await import("node:url");
    const { samePath, isMainModule } = await import("../bin/cv.js");
    const real = path.join(PKG_ROOT, "bin", "cv.js");
    const runNode = (file, args = [], opts = {}) => spawnSync(process.execPath, [file, ...args], { encoding: "utf8", ...opts });
    const viaReal = runNode(real, ["version"]);
    eq(viaReal.status, 0, "gerçek yol version");
    const version = viaReal.stdout.trim();
    ok(version.length > 0, "version çıktısı");
    // Relative / dot-segment / absolute forms of the same file.
    const rel = path.relative(process.cwd(), real);
    eq(samePath(rel, real), true, "göreli == absolute");
    eq(samePath(path.join(PKG_ROOT, "bin", "..", "bin", "cv.js"), real), true, "./.. bileşenleri");
    eq(isMainModule(real, real), true, "ana modül");
    eq(isMainModule("", real), false, "boş argv[1]");
    eq(isMainModule(path.join(PKG_ROOT, "bin", "claudevrim.js"), real), false, "başka dosya (import durumu)");
    eq(samePath(path.join(PKG_ROOT, "bin", "yok.js"), real), false, "olmayan dosya");
    if (process.platform === "win32") {
        eq(samePath(real.split(path.sep).join("/"), real), true, "karışık ayraç /");
        eq(samePath(path.join(PKG_ROOT, "BIN", "Cv.js"), real), true, "harf farkı aynı dosya (win)");
    } else if (process.platform !== "darwin") {
        // Case-sensitive FS: a different-case name is a different (here: missing) file, never a match.
        eq(samePath(path.join(PKG_ROOT, "BIN", "Cv.js"), real), false, "harf farkı linux'ta eşleşmez");
    }
    // Spawned via relative dot-dot path from the package root (normal path regression guard).
    const viaRel = runNode("./bin/../bin/cv.js", ["version"], { cwd: PKG_ROOT });
    eq(viaRel.status, 0, "göreli çalıştırma durumu");
    eq(viaRel.stdout.trim(), version, "göreli çalıştırma aynı çıktı");
    // Spawned via a symlink (POSIX) or a directory junction (Windows, no privilege needed).
    // Before E3 this was a silent no-run: exit 0, empty output.
    const dir = tmpDir("baslatici-link");
    let via = path.join(dir, "cv.js");
    try { fs.symlinkSync(real, via, "file"); }
    catch (_) {
        const jdir = path.join(dir, "bin-link");
        fs.symlinkSync(path.join(PKG_ROOT, "bin"), jdir, process.platform === "win32" ? "junction" : "dir");
        via = path.join(jdir, "cv.js");
    }
    const viaLink = runNode(via, ["version"]);
    eq(viaLink.status, 0, "symlink/junction yolundan version durumu");
    eq(viaLink.stdout.trim(), version, "symlink/junction yolundan aynı çıktı");
    // Imported through that link it must NOT run main (fresh process, argv[1] is not the link).
    const imp = spawnSync(process.execPath, ["--input-type=module", "-e", `import(${JSON.stringify(pathToFileURL(via).href)}); console.log("yüklendi")`], { encoding: "utf8" });
    eq(imp.status, 0, "linkten import durumu");
    ok(imp.stdout.includes("yüklendi"), "linkten import main koşmaz");
    // Different-case directory/stem on Windows (extension kept lower: node rejects ".JS" itself).
    if (process.platform === "win32") {
        const viaCase = runNode(path.join(PKG_ROOT, "BIN", "Cv.js"), ["version"]);
        eq(viaCase.status, 0, "harf farkı yolundan version durumu");
        eq(viaCase.stdout.trim(), version, "harf farkı yolundan aynı çıktı");
    }
});

test("claudevrim başlatıcı: bin/cv symlink zincirini izler, normal sıra aynı kalır", async () => {
    const { spawnSync } = await import("node:child_process");
    const src = readText(path.join(PKG_ROOT, "bin", "cv"));
    ok(src.includes('[ -L "$self" ]') && src.includes("readlink"), "dosya symlink zinciri izlenir");
    ok(src.includes("-lt 40"), "zincir sınırı var (döngüsel link sonsuz dönmez)");
    ok(src.includes('command -v "$self"'), "PATH adı (eğik çizgisiz $0) çözülür");
    ok(src.includes("pwd -P"), "dizin symlink'i fiziksel yola çözülür");
    ok(src.includes("${1%/*}") && !src.includes("$(dirname"), "dizin kabuk genişlemesiyle (çıplak sh'de dirname yoksa da çözülür)");
    ok(src.includes('exec node "$dir/cv.js" "$@"'), "normal yol: node $dir/cv.js birebir");
    const realVersion = spawnSync(process.execPath, [path.join(PKG_ROOT, "bin", "cv.js"), "version"], { encoding: "utf8" }).stdout.trim();
    if (process.platform !== "win32") {
        // File symlink in another folder must land on the real bin/cv.js.
        const dir = tmpDir("cv-link");
        const link = path.join(dir, "cv");
        fs.symlinkSync(path.join(PKG_ROOT, "bin", "cv"), link);
        const viaLink = spawnSync("sh", [link, "version"], { encoding: "utf8" });
        eq(viaLink.status, 0, "bin/cv symlink üzerinden version durumu");
        eq(viaLink.stdout.trim(), realVersion, "bin/cv symlink üzerinden aynı çıktı");
        // Relative invocation from the package root (normal path regression guard).
        const viaRel = spawnSync("sh", ["bin/cv", "version"], { cwd: PKG_ROOT, encoding: "utf8" });
        eq(viaRel.status, 0, "bin/cv göreli version durumu");
        eq(viaRel.stdout.trim(), realVersion, "bin/cv göreli aynı çıktı");
        // Bare PATH name: a copy of the launcher in a real dir (cv.js symlinked beside it),
        // itself reached through a PATH-dir symlink, invoked as just `cv`.
        const realBin = tmpDir("cv-real"), pathDir = tmpDir("cv-path");
        fs.copyFileSync(path.join(PKG_ROOT, "bin", "cv"), path.join(realBin, "cv"));
        fs.chmodSync(path.join(realBin, "cv"), 0o755);
        fs.symlinkSync(path.join(PKG_ROOT, "bin", "cv.js"), path.join(realBin, "cv.js"));
        fs.symlinkSync(path.join(realBin, "cv"), path.join(pathDir, "cv"));
        const env = { ...process.env, PATH: pathDir + path.delimiter + (process.env.PATH || "") };
        const viaPath = spawnSync("sh", ["-c", "cv version"], { encoding: "utf8", env });
        eq(viaPath.status, 0, "PATH üzerinden çıplak cv version durumu");
        eq(viaPath.stdout.trim(), realVersion, "PATH üzerinden çıplak cv aynı çıktı");
    } else {
        // Windows: where Git Bash sh + node are available, a junction to bin/ must resolve
        // (pwd -P); otherwise the static checks above are what this machine can prove.
        const cand = [path.join(process.env.ProgramFiles || "", "Git", "usr", "bin", "sh.exe"),
                      path.join(process.env.ProgramFiles || "", "Git", "bin", "bash.exe"), "sh"];
        const shExe = cand.find((c) => c === "sh" || fs.existsSync(c));
        const probe = shExe ? spawnSync(shExe, ["-c", "command -v node"], { encoding: "utf8" }) : null;
        if (probe && !probe.error && probe.status === 0) {
            const dir = tmpDir("cv-junction");
            const jdir = path.join(dir, "bin-link");
            fs.symlinkSync(path.join(PKG_ROOT, "bin"), jdir, "junction");
            const toMsys = (p) => "/" + p[0].toLowerCase() + p.slice(2).replace(/\\/g, "/");
            // Run the shell binary directly on the script: a bare Git sh.exe has no `sh`
            // (nor coreutils) on its inherited PATH, which is exactly the edge dir_name covers.
            const r = spawnSync(shExe, [toMsys(path.join(jdir, "cv")), "version"], { encoding: "utf8" });
            eq(r.status, 0, "junction üzerinden bin/cv version durumu");
            eq(r.stdout.trim(), realVersion, "junction üzerinden bin/cv aynı çıktı");
        }
    }
});
