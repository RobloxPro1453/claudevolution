#!/usr/bin/env node
// claudevolution CLI. Each command lives in core/cli/<name>.js and exports run(args, ctx) -> exit code.
// Runs on Node >= 18 or Deno 2 (bin/cv.cmd, bin/cv.ps1 and bin/cv pick whichever is installed).
import process from "node:process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "../core/lib/util.js";
import { VERSION } from "../core/lib/config.js";
import { UsageError } from "../core/cli/_usage.js";

const COMMANDS = {
    setup: "makineye bir kez: her yeni oturumun claudevolution'ı tanıdığı kullanıcı becerisi (cv init de yapar)",
    init: "iskeleti kur (var olanı ezmez, yanına .new bırakır; paket proje içindeyse .gitignore'a ekler)",
    adopt: "var olan düzen için eşleme planı üret (--apply ile uygula)",
    doctor: "gözetimsiz çalışma önkoşullarını denetle (hiçbir şeyi değiştirmez)",
    status: "tur, kota, şeritler, hafıza özeti",
    distill: "damıtma için yeni dersler, adaylar, ölçüler (--mark: damıtıldı işaretle)",
    intent: "alt-metin motoru: \"<istek>\" [--adaptive] → niyet kartı (söylenmeyen beklentiler, az soru, self-test adımları); coverage | kinds",
    stack: "masaüstü yığını: suggest \"<istek>\" | new <yığın> [--name A] [--dir K] | list",
    check: "masaüstü uygulama denetimi: derle, --screenshot (boş mu), --self-test adımları; tur check.json'a yazılır",
    telegram: "bitince tek haber + yetkili uzaktan kumanda: setup --chat <id> | test | poll [--every sn] | done",
    watch: "şeritleri ve son denetimi izle; STATUS.md yazar (--every sn, --once)",
    tune: "öz-ayar (hipotez): sinyal → tek sınırlı deneme → K koşu sonra tut ya da geri al + ders (--apply, --evaluate)",
    usage: "kullanım ve bütçe: Claude, Codex, Antigravity tokenları + ucuz model harcaması; günlük/proje freni",
    update: "paket sürümüyle projedeki farkı göster (--apply yedekleyip uygular, --rollback geri alır)",
    gate: "kota kapısı: --five N --week N [--five-resets ISO] [--week-resets ISO]",
    guard: "kota bekçisi: her araç çağrısında çalışan kanca (--event pre|post); --show şu anki durum",
    lock: "çevrim kilidi: status | acquire --session ID | release [--session ID]",
    cycle: "otonom çevrim: begin | end | sleep | prime",
    recover: "takılma bulguları (--fix: güvenli olanları düzelt)",
    delegate: "ucuz model: which | brief | batch | status | stop | fix | verify | train | note | api-ok | map | ask | scout | auto | run",
    council: "plan/kota uyumlu meclis: --topic \"<konu>\" [--complexity ...] [--depth ...] [--license ...] [--execute] [--json]",
    round: "tur ölçümü: start | end | show | table",
    probe: "çalışan uygulamayı yokla: --preset AD | --script JS | --list",
    ref: "referans: name | index | compare | license <klasör> (uyarla mı, clean-room mu)",
    evolve: "evrensel evrim: evrim/<ad> dalını ölç, geçerse main'e al, sürüm, CHANGELOG, push",
    lesson: "ders yaz: \"<ders>\" [--evrensel: hemen pakete, ölç, commit, push] [--hata]",
    statement: "sahip beyanları defteri: add \"<metin>\" [--kind karar|kural|tercih|red] [--supersedes id,...] | list [--all] | supersede <id> \"<yeni metin>\"",
    skills: "beceri kaydı: find \"<sorgu>\" | list | lint [--root klasör] [--limit N] [--json]",
    bench: "paket ölçümü: A testler + B kaos (bedava); --live ile C (ücretli, tavanlı); --baseline"
};

// Usage-error contract (single type for every command): a command validates its own arguments
// FIRST — before loading the project/config — and throws UsageError on a bad invocation.
// The dispatcher writes it to stderr (no "HATA:" prefix, no stack unless CV_DEBUG) and exits 2.
// Other failures stay exit 1 ("HATA: <message>"); 0 is success. (Doctor findings also exit 1 — see core/cli/doctor.js.)
// The class itself lives in core/cli/_usage.js (a leaf) and is re-exported here: cli modules importing
// this entry module statically would deadlock on its top-level await.
export { UsageError };
const isUsageError = (e) => !!e && (e instanceof UsageError || e.usage === true || e.name === "UsageError");

// main(args) -> exit code. bin/claudevrim.js (the downloadable launcher) imports and calls it.
export async function main(argv) {
    const [name, ...rest] = argv;
    if (!name || name === "help" || name === "--help" || name === "-h") {
        console.log(`claudevolution ${VERSION}\n\nKullanım: cv <komut> [seçenekler]\n`);
        for (const [k, v] of Object.entries(COMMANDS)) console.log(`  ${k.padEnd(9)} ${v}`);
        return name ? 0 : 1;
    }
    if (name === "version" || name === "--version") { console.log(VERSION); return 0; }
    if (!COMMANDS[name]) { console.error(`Bilinmeyen komut: ${name} (cv help)`); return 2; }
    try {
        const mod = await import(`../core/cli/${name}.js`);
        const code = await mod.run(parseArgs(rest), { argv: rest });
        return typeof code === "number" ? code : 0;
    } catch (error) {
        // No stack traces for the owner; CV_DEBUG=1 shows them.
        if (isUsageError(error)) { console.error(error.message); if (process.env.CV_DEBUG) console.error(error.stack); return 2; }
        console.error("HATA: " + error.message);
        if (process.env.CV_DEBUG) console.error(error.stack);
        return 1;
    }
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === self) process.exit(await main(process.argv.slice(2)));
