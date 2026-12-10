// cv delegate batch [--lanes N] [--from N] <TASK>...   start detached lanes and return
// cv delegate status | stop <lane>
// cv delegate run <TASK> | fix <TASK> <notes-file> | scout <TASK> | auto <TASK>   [--lane N]  (foreground)
// cv delegate ask "<question>"
// cv delegate which | brief <TASK>   who does the work (API key or fallback) and the fallback brief
// cv delegate api-ok                  clear the API hand-off after a top-up (balance gone / key refused, K25)
// cv delegate note <TASK|all> "<text>" | train [<TASK>...]   owner note to running work | merge train (bisect)
// cv delegate verify <TASK> [--base <branch>] [--skip-run] [--review]   independent adversarial verifier + receipt
import fs from "node:fs";
import path from "node:path";
import { git, num, readJson } from "../lib/util.js";
import { project } from "./_project.js";
import * as agent from "../delegate/agent.js";
import * as lanes from "../delegate/lanes.js";
import * as choose from "../delegate/choose.js";
import * as verify from "../delegate/verify.js";
import { lastQuota } from "../autonomy/cycle.js";

// Tasks whose verifier receipt says PASS for the branch's current tree, in task order.
// A1: the receipt must also carry a valid HMAC signature — an unsigned or tampered
// PASS receipt never enters the merge train (fail-closed, same gate as verify --skip-run).
function listApproved(cfg) {
    const dir = path.join(cfg.root, ".evrim", "receipts");
    let files = [];
    try { files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort(); } catch (_) { return []; }
    let key = null;
    try { key = verify.loadReceiptKey(); } catch (_) { key = null; }
    return files.map((f) => readJson(path.join(dir, f), null)).filter((r) => r && r.verdict === "PASS" && r.treeSha && verify.verifyReceiptSignature(r, key) === "ok" && git(["rev-parse", `${r.branch}^{tree}`], cfg.root).out === r.treeSha).map((r) => r.taskId);
}

// Quota percentages the fleet band needs: API spend vs daily budget, and the last known
// Claude-plan five-hour usage. Either may be null (unknown) — the veto only fires on known values.
function fleetOpts(cfg) {
    let apiUsedPct = null, planUsedPct = null;
    try { const b = Number(cfg.delegate && cfg.delegate.dailyBudget); if (b > 0) apiUsedPct = Math.round((agent.spentToday(cfg) / b) * 1000) / 10; } catch (_) { /* unknown */ }
    try { const q = lastQuota(cfg); if (q && Number.isFinite(q.five)) planUsedPct = q.five; } catch (_) { /* unknown */ }
    return { apiUsedPct, planUsedPct };
}

export async function run(args) {
    const cfg = project(args);
    const [sub, ...rest] = args._;
    const p = agent.provider(cfg);
    if (sub === "which") { const fo = fleetOpts(cfg); console.log(choose.line(choose.choose(cfg, process.env, fo))); console.log(choose.fleetLine(cfg, process.env, fo)); return 0; }
    // The owner topped up the balance or fixed the key: the API path opens again (K25 hand-off).
    if (sub === "api-ok") { const had = choose.readHandoff(cfg); choose.clearHandoff(cfg); console.log(had ? `API devri kaldırıldı (${had.kind}); şeritler yeniden API ile çalışır.` : "Açık API devri yok."); return 0; }
    if (sub === "brief" && rest[0]) { console.log(choose.brief(cfg, rest[0])); return 0; }
    // A note to running work: the task's next step receives it ("all" = every running task's next step).
    if (sub === "note" && rest[0] && rest[1]) { agent.addOwnerNote(cfg, rest[0], rest.slice(1).join(" ")); console.log(`Not bırakıldı: ${rest[0]} (bir sonraki adımda ajana verilir).`); return 0; }
    // The merge train: approved branches into the base together, only if the whole set builds and passes.
    if (sub === "train") {
        const { train } = await import("../delegate/train.js");
        const tasks = rest.length ? rest : listApproved(cfg);
        if (!tasks.length) { console.log("Trene binecek onaylı dal yok (cv delegate verify ile PASS almış iş)."); return 0; }
        const r = await train(cfg, tasks);
        console.log(`Tren: ${tasks.length} dal → birleşti ${r.merged.length}${r.moved ? ` (${cfg.baseBranch} ilerledi)` : r.merged.length ? ` (${cfg.baseBranch} elle ilerletilmeli: git merge --ff-only ${r.sha})` : ""}`);
        for (const d of r.dropped) console.log(`  geri gönderildi ${d.task}: ${d.reason.split("\n")[0]} (not: ${cfg.delegate.stateDir}/${d.task}.train-fix.md; sıradaki auto bu notla başlar)`);
        return r.dropped.length ? 1 : 0;
    }
    // The code map the scout gets (files under codePaths + top-level symbols); handy when writing specs.
    if (sub === "map") { const { repoMap } = await import("../delegate/repomap.js"); console.log(repoMap(cfg, { maxChars: num(args.chars, 6000) }) || "(codePaths altında git'in izlediği dosya yok)"); return 0; }
    if (sub === "verify") {
        const task = rest[0] || (typeof args["skip-run"] === "string" ? args["skip-run"] : (typeof args.review === "string" ? args.review : null));
        if (!task) throw new Error("kullanım: cv delegate verify <iş> [--base <dal>] [--skip-run] [--review]");
        const base = typeof args.base === "string" ? args.base : undefined;
        const skipRun = Boolean(args["skip-run"]);
        const review = Boolean(args.review);
        const res = await verify.verifyTask(cfg.root, task, { cfg, base, skipRun, ...(skipRun ? { requireReceipt: true } : {}), review });
        console.log(`${res.verdict} ${res.taskId} (${res.branch}${res.treeSha ? ", tree " + res.treeSha.slice(0, 8) : ""})`);
        for (const f of res.findings) {
            console.log(`- [${f.blocker ? "BLOCKER" : "WARN"}] ${f.category}: ${f.description || f.evidence}`);
        }
        return res.ok ? 0 : 1;
    }
    const picked = choose.choose(cfg, process.env, fleetOpts(cfg));
    if (picked.mode !== "api" && ["batch", "lane", "run", "fix", "scout", "auto", "ask"].includes(sub)) {
        console.log(`${choose.line(picked)}
API işi başlatılmadı. ${picked.mode === "bekle" ? "Kod işi yapılmaz (delegate.policy yalniz-api): durumu SORULAR.md'ye yaz, kod dışı işlere geç. " : ""}Yedek (bekle değilse): \`cv delegate brief <iş>\` çıktısını ${picked.mode === "claude-subagent" ? `Agent aracına (model: ${picked.model}) ver` : "kendin uygula"}; kurallar aynıdır.`);
        return 3;
    }
    if (sub === "status") { const h = choose.readHandoff(cfg); console.log((h ? `API DEVRİ: ${h.kind === "billing" ? "bakiye bitti" : "anahtar reddedildi"} (${h.at.slice(0, 16)} UTC); kalan işler "handoff": cv delegate brief <iş> ile ana model yapar. Yükleyince: cv delegate api-ok\n` : "") + lanes.statusText(cfg)); return 0; }
    if (sub === "stop" && rest[0]) { console.log(lanes.stop(cfg, parseInt(rest[0], 10))); return 0; }
    if (sub === "batch" && rest.length) {
        const started = lanes.batch(cfg, rest, { lanes: num(args.lanes, cfg.delegate.lanes), from: num(args.from, 1) });
        for (const s of started) console.log(`şerit ${s.lane}: ${s.tasks.join(", ")} → ${s.log}`);
        const until = agent.peakUntil(p);
        console.log(`Şeritler ayrık süreç olarak başladı; bu oturum kapansa da çalışırlar.${until && !process.env.CV_PEAK_OK ? ` Yoğun saat: ${until.toISOString().slice(11, 16)} UTC'ye kadar bekleyecekler.` : ""} Durum: cv delegate status`);
        return 0;
    }
    if (sub === "lane" && rest.length > 1) { await lanes.runLane(cfg, parseInt(rest[0], 10), rest.slice(1)); return 0; }

    const ctx = await agent.newCtx(cfg, num(args.lane, 1));
    if (sub === "ask" && rest.length) {
        const until = agent.peakUntil(p);
        if (until && !process.env.CV_PEAK_OK) { console.log(`Yoğun saat (pahalı) ${until.toISOString().slice(11, 16)} UTC'ye kadar; başlatılmadı. Geçersiz kılmak için CV_PEAK_OK=1.`); return 2; }
        const r = await agent.ask(ctx, rest.join(" "));
        console.log(`${r.answer}\n\n(ask: ${r.steps} adım, $${r.cost.toFixed(4)}, durma: ${r.stop})`);
        return 0;
    }
    if (["run", "fix", "scout", "auto"].includes(sub) && rest[0]) {
        const until = agent.peakUntil(p);
        if (until && !process.env.CV_PEAK_OK) { console.log(`Yoğun saat (pahalı) ${until.toISOString().slice(11, 16)} UTC'ye kadar; başlatılmadı. Geçersiz kılmak için CV_PEAK_OK=1.`); return 2; }
        await agent.ensureLane(ctx);
        if (sub === "auto") { await agent.auto(ctx, rest[0]); return 0; }
        // fix and scout work on the task's own branch too: the lane worktree may still sit on another task's
        // branch from its last run, and a fix committed there landed on the wrong branch.
        if (sub === "scout") { await agent.syncForTask(ctx, rest[0]); await agent.scout(ctx, rest[0]); return 0; }
        if (sub === "fix") { if (!rest[1]) throw new Error("kullanım: cv delegate fix <iş> <notlar dosyası>"); await agent.syncForTask(ctx, rest[0]); await agent.runTask(ctx, rest[0], rest[1]); return 0; }
        await agent.syncForTask(ctx, rest[0]);
        await agent.runTask(ctx, rest[0], null);
        return 0;
    }
    throw new Error("kullanım: cv delegate batch [--lanes N] [--from N] <iş>... | status | stop <şerit> | run <iş> | fix <iş> <notlar dosyası> | scout <iş> | auto <iş> [--lane N] | verify <iş> [--base <dal>] [--skip-run] [--review] | train [<iş>...] | note <iş|all> \"<metin>\" | api-ok | map | ask \"<soru>\" | which | brief <iş>");
}
