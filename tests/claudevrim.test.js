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

test("claudevrim E1: OpenCode native hedefleri — setup global kökü + init .opencode/skills (.claude uyumluluğu korunur)", async () => {
    const { userSkillTargets } = await import("../core/cli/setup.js");
    const fakeHome = tmpDir("e1-cvhome");
    const byId = (env) => Object.fromEntries(userSkillTargets(env).map((t) => [t.id, t.file]));
    eq(byId({ USERPROFILE: fakeHome, HOME: fakeHome }).opencode,
        path.join(fakeHome, ".config", "opencode", "skills", "claudevolution", "SKILL.md"), "varsayılan ~/.config/opencode/skills");
    eq(byId({ USERPROFILE: fakeHome, HOME: fakeHome, OPENCODE_CONFIG_DIR: path.join(fakeHome, "ocfg") }).opencode,
        path.join(fakeHome, "ocfg", "skills", "claudevolution", "SKILL.md"), "OPENCODE_CONFIG_DIR kazanır");
    eq(Object.keys(byId({ USERPROFILE: fakeHome, HOME: fakeHome })), ["claude", "codex", "antigravity", "opencode"], "hedef sırası: mevcut üçü + opencode sonda");

    await withHome(async () => {
        const { run } = await import("../core/cli/init.js");
        const p = tmpDir("e1alt");
        await run({ _: [], dir: p, name: "e1alt", "no-doctor": true, "no-setup": true });
        ok(fs.existsSync(path.join(p, ".opencode/skills/cv-init/SKILL.md")), "init .opencode/skills native yazar");
        ok(fs.existsSync(path.join(p, ".claude/skills/cv-init/SKILL.md")), ".claude/skills uyumluluk kopyası korunur");
        eq(readText(path.join(p, ".opencode/skills/cv-init/SKILL.md")),
            readText(path.join(p, ".claude/skills/cv-init/SKILL.md")), "native ve uyumluluk kopyası aynı içerik");
        const again = await run({ _: [], dir: p, name: "e1alt", "no-doctor": true, "no-setup": true });
        eq(again, 0);
        ok(fs.existsSync(path.join(p, ".opencode/skills/durum/SKILL.md")), "ikinci init .opencode becerilerini korur (idempotent)");
    });
});
