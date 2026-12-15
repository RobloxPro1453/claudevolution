// Who does a delegated task. The cheap-model API when its key is in the environment; otherwise the
// configured fallback: "claude-subagent" (Claude Code's Agent tool on a cheaper Claude model), optional
// local secondary CLIs ("codex", "agy", "gemini") or "self" (the main model does it).
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { exists, isWindows, readJson, readText, run as sh, writeJson } from "../lib/util.js";
import { forbiddenRegexes } from "../lib/config.js";
import { renderSelection } from "../skills/select.js";
import { projectSelection } from "../skills/selection-state.js";
import { activeScope, scopeBrief } from "../intent/scope.js";
// Filo katmanı delegate'in altında saf çekirdektir (fleet yalnız lib'e bakar, delegate'i import
// etmez); master-brain'in chooseMaster'ı da band-decision'ın üstüne ince bir sarmalayıcıdır, döngü yok.
import { HANDOFF_THRESHOLD } from "../fleet/band-decision.js";
import { chooseMaster as fleetChooseMaster } from "../fleet/master-brain.js";

export const FALLBACKS = ["claude-subagent", "self"];
// delegate.policy: who may write delegated code. The owner picks it (cv-init asks); no policy = the old
// fallback list decides (api, else its first entry).
//   kendisi            never delegate: the main model writes everything, even with a key
//   yalniz-api         only the API model (e.g. DeepSeek); without a key code work waits (mode "bekle")
//   api-yoksa-kendisi  API model, else the main model (default)
//   api-yoksa-subagent API model, else a Claude subagent on delegate.subagentModel
export const POLICIES = ["kendisi", "yalniz-api", "api-yoksa-kendisi", "api-yoksa-subagent"];
export const LOCAL_CLIS = ["claude", "codex", "agy", "gemini"];
export const SECONDARY_CLIS = ["codex", "agy", "gemini"];

const cliCache = new Map();

// Probe whether a CLI command exists on PATH (injectable checkCmd for tests; cached per PATH).
export function hasCli(cmd, env = process.env, opts = {}) {
    if (typeof opts.checkCmd === "function") {
        const res = opts.checkCmd(cmd, env);
        if (res && typeof res === "object") return { ok: Boolean(res.ok), path: res.path || null };
        return { ok: Boolean(res), path: res ? cmd : null };
    }
    const pathVal = env.PATH || env.Path || "";
    const cacheKey = `${process.platform}\0${pathVal}\0${cmd}`;
    if (!opts.noCache && cliCache.has(cacheKey)) return cliCache.get(cacheKey);
    const r = sh(isWindows ? "where" : "which", [cmd], { env, timeoutMs: opts.timeoutMs || 3000 });
    const out = { ok: r.ok, path: r.ok ? (r.out.split(/\r?\n/)[0] || "").trim() || cmd : null };
    if (!opts.noCache) cliCache.set(cacheKey, out);
    return out;
}

export function workerPool(cfg, env = process.env, opts = {}) {
    const d = (cfg && cfg.delegate) || {}, p = d.providers && d.providers[d.provider];
    const apiAvailable = Boolean(p && env[p.keyEnv]);
    const cliOrder = Array.isArray(d.localCliOrder) && d.localCliOrder.length
        ? d.localCliOrder.filter((c) => SECONDARY_CLIS.includes(c))
        : SECONDARY_CLIS;
    const secondaryClis = cliOrder.map((name) => ({ name, ...hasCli(name, env, opts) }));
    const availableClis = secondaryClis.filter((c) => c.ok).map((c) => c.name);
    return {
        api: p ? { mode: "api", name: d.provider, model: p.model, keyEnv: p.keyEnv, available: apiAvailable } : null,
        subagent: { mode: "claude-subagent", name: "claude-subagent", model: d.subagentModel || "haiku" },
        secondaryClis,
        availableClis,
        self: { mode: "self", name: "self" }
    };
}

// Filo motor listesi üreticisi (Adım 1: yalnız veri). Adım 3'te choose() bunu yalnız
// api dalı öncesi band vetosu için çağırır; fleetLine da aynı listeden hesaplar.
// Saf: dosya/ağ/saat okumaz; tek
// "dış" işi workerPool'un CLI yoklamasıdır (testler checkCmd enjekte eder).
// Kota yüzdeleri enjekte edilir (opts.apiUsedPct / opts.planUsedPct): spend
// hesabını buraya gömmek import döngüsü riski yaratır, çağıran ölçer, bu üretir.
// Bilinmeyen kota null'dır (band-decision'da "uygun" sayılır, %0 sanılmaz).
export function fleetEngines(cfg, env = process.env, opts = {}) {
    const o = opts && typeof opts === "object" ? opts : {};
    const d = (cfg && cfg.delegate) || {};
    const pool = workerPool(cfg, env, o);
    const pct = (v) => {
        if (v == null) return null;
        const n = Number(v);
        return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : null;
    };
    const apiUsedPct = pct(o.apiUsedPct);
    const planUsedPct = pct(o.planUsedPct);

    // Zekâ: council tier karşılıkları (opus/sonnet/haiku/economy). opts.intelligence
    // (ya da eş anlamlısı opts.tiers) sayıysa herkese, neseyse tier/motor kimliğine
    // göre uygulanır; yoksa hepsi eşit nötr değer alır (sıralamayı uydurma zekâ kurmaz).
    const DEFAULT_INTELLIGENCE = 50;
    const intelMap = (o.intelligence && typeof o.intelligence === "object" ? o.intelligence : null)
        || (o.tiers && typeof o.tiers === "object" ? o.tiers : null);
    const intelScalar = typeof o.intelligence === "number" && Number.isFinite(o.intelligence) ? o.intelligence : null;
    const intelligenceOf = (id, tier) => {
        const hit = intelMap ? (intelMap[id] ?? intelMap[tier]) : null;
        const n = Number(hit ?? intelScalar ?? DEFAULT_INTELLIGENCE);
        return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : DEFAULT_INTELLIGENCE;
    };
    // efficiency: geçmiş verim kaydı bu üreticide yok (ölçüm Adım 3+ işi); hepsine
    // eşit nötr 50 verilir ki skor farkını yalnız zekâ + kota sağlığı taşısın.
    // warmContext: üretim anında canlı oturum bağlamı bilinmez, hepsi 0
    // (master-brain sıcak bonusunu önceki motora seçimde ayrıca ekler).
    const base = (id, tier, quotaUsedPct) => ({
        id,
        tier,
        intelligence: intelligenceOf(id, tier),
        efficiency: 50,
        // quotaHealth: kalan kota payı; bilinmiyorsa nötr 50 (0 = kesin dolu sanma).
        quotaHealth: quotaUsedPct == null ? 50 : 100 - quotaUsedPct,
        warmContext: 0,
        quotaUsedPct,
    });

    const engines = [];
    if (pool.api) {
        // Sağlayıcı katmanı: config tier'ı economy ise economy; standard aksanı
        // council'daki gibi sonnet karşılığına iner; belirtilmemişse ucuz API
        // sınıfı (economy) sayılır.
        const specTier = String(((d.providers || {})[d.provider] || {}).tier || "").toLowerCase();
        const tier = ["opus", "sonnet", "haiku", "economy"].includes(specTier) ? specTier
            : specTier === "standard" ? "sonnet" : "economy";
        engines.push({ ...base("api", tier, apiUsedPct), mode: "api", name: pool.api.name, provider: pool.api.name, model: pool.api.model, family: "provider", available: pool.api.available });
    }
    // self + claude-subagent aynı Claude plan kotasını paylaşır (planUsedPct).
    engines.push({ ...base("self", "opus", planUsedPct), mode: "self", name: "self", family: "claude", available: true });
    const subModel = String(pool.subagent.model || "haiku").toLowerCase();
    const subTier = subModel.includes("opus") ? "opus" : subModel.includes("haiku") ? "haiku" : "sonnet";
    engines.push({ ...base("claude-subagent", subTier, planUsedPct), mode: "claude-subagent", name: "claude-subagent", model: pool.subagent.model, family: "claude", available: true });
    // Yerel CLI'lar: kotası bu makineden bilinmez → null ("bilinmiyor" işareti).
    // council'da CLI'lar ekonomik katman sayılır; tier=economy.
    for (const cli of pool.secondaryClis) {
        engines.push({ ...base(cli.name, "economy", null), mode: "local-cli", name: cli.name, cli: cli.name, family: cli.name, available: Boolean(cli.ok), path: cli.path || null });
    }
    return engines;
}

export function policyOf(d) {
    if (POLICIES.includes(d.policy)) return d.policy;
    const first = (d.fallback || []).find((f) => FALLBACKS.includes(f)) || "self";
    return first === "claude-subagent" ? "api-yoksa-subagent" : "api-yoksa-kendisi";
}

// API hand-off (K25, ERRATA H50): when a lane's API calls all ended in "billing" (402, balance gone) or
// "auth" (key refused), the lane writes this file and stops starting API tasks. Until the owner tops up
// (cv delegate api-ok) or HANDOFF_HOURS pass, choose() treats the API as unavailable even though the key is
// set, so the same night continues on the fallback (Claude subagent or the main model) and no task is left
// half done. A rate limit is not a hand-off: waiting helps there.
export const HANDOFF_HOURS = 12;
export const handoffFile = (cfg) => path.join(cfg.root, (cfg.delegate && cfg.delegate.stateDir) || ".evrim/state/delegate", "api-handoff.json");
export function recordHandoff(cfg, { kind, task = null, detail = "" }, now = new Date()) {
    if (kind !== "billing" && kind !== "auth") return null;
    const h = { kind, task, detail: String(detail).slice(0, 200), at: now.toISOString() };
    writeJson(handoffFile(cfg), h);
    return h;
}
export function readHandoff(cfg, now = new Date()) {
    if (!cfg || !cfg.root) return null; // a config without a project (planning, council) has no lanes
    const h = readJson(handoffFile(cfg), null);
    if (!h || !h.at || (h.kind !== "billing" && h.kind !== "auth")) return null;
    return now.getTime() - Date.parse(h.at) < HANDOFF_HOURS * 3600e3 ? h : null;
}
export function clearHandoff(cfg) { try { fs.rmSync(handoffFile(cfg), { force: true }); return true; } catch (_) { return false; } }
const handoffWhy = (h) => `API kullanılamıyor: ${h.kind === "billing" ? "bakiye bitti (402)" : "anahtar reddedildi (401/403)"} (${h.at.slice(0, 16).replace("T", " ")} UTC${h.task ? ", " + h.task : ""}); yükleyince: cv delegate api-ok`;

export function choose(cfg, env = process.env, opts = {}) {
    const d = cfg.delegate, p = d.providers && d.providers[d.provider], policy = policyOf(d);
    if (policy === "kendisi") return { mode: "self", name: "self", reason: "delegate.policy kendisi: iş dağıtılmaz" };
    const handoff = opts.ignoreHandoff ? null : readHandoff(cfg, opts.now);
    // Filo band vetosu (Adım 3): politika üstte kalır, filo master'ı ayrıca SEÇİLMEZ;
    // yalnız api dönüşü kota eşiğiyle vetolanır ve mevcut bekle/subagent/self dallarına
    // düşülür. Kota çağıranda ölçülür: opts.apiUsedPct verilmezse (null/bilinmiyor) veto
    // devreye girmez, eski davranış aynen kalır (mevcut çağıranlar opts geçmez).
    let vetoWhy = null;
    if (p && env[p.keyEnv] && !handoff && opts.apiUsedPct != null) {
        const api = fleetEngines(cfg, env, opts).find((e) => e.id === "api");
        const pct = api ? api.quotaUsedPct : null;
        if (pct != null && pct >= HANDOFF_THRESHOLD) vetoWhy = `filo kotası %${pct} ≥ %${HANDOFF_THRESHOLD}`;
    }
    if (p && env[p.keyEnv] && !handoff && !vetoWhy) return { mode: "api", name: d.provider, reason: `${p.keyEnv} ortamda var` };
    const why = vetoWhy || (handoff ? handoffWhy(handoff) : p ? `${p.keyEnv} ortamda yok` : `"${d.provider}" sağlayıcısı tanımlı değil`);
    if (policy === "yalniz-api") return { mode: "bekle", name: "bekle", reason: `${why}; delegate.policy yalniz-api: kod işi anahtar gelene kadar bekler` };

    const useLocalCli = Boolean(opts.allowLocalCli || opts.preferLocalCli || d.localCli);
    if (policy === "api-yoksa-subagent" && !(opts.preferLocalCli || d.localCli === "before-subagent")) {
        return { mode: "claude-subagent", name: "claude-subagent", model: d.subagentModel || "haiku", reason: why };
    }
    if (useLocalCli) {
        const order = Array.isArray(d.localCliOrder) && d.localCliOrder.length ? d.localCliOrder : SECONDARY_CLIS;
        const found = order.find((cli) => hasCli(cli, env, opts).ok);
        if (found) return { mode: "local-cli", name: found, cli: found, reason: `${why}; yerel CLI mevcut: ${found}` };
    }
    if (policy === "api-yoksa-subagent") return { mode: "claude-subagent", name: "claude-subagent", model: d.subagentModel || "haiku", reason: why };
    return { mode: "self", name: "self", reason: why };
}

// One line for skills and logs: "SAGLAYICI: <name> (<model>) - <reason>".
export const line = (c) => `SAGLAYICI: ${c.name}${c.model ? ` (${c.model})` : ""} - ${c.reason}`;

// `cv delegate which` FILO satırı: master-brain chooseMaster filo master'ını gösterir.
// Politika seçimini değiştirmez (choose() yalnız api dönüşünü vetolar, master seçmez).
// Saf: kota yüzdeleri opts'tan gelir; kullanılabilir motorlar üzerinden hesaplanır.
export function fleetLine(cfg, env = process.env, opts = {}) {
    const o = opts && typeof opts === "object" ? opts : {};
    const engines = fleetEngines(cfg, env, o).filter((e) => e.available !== false);
    const r = fleetChooseMaster(engines, { threshold: o.threshold ?? o.handoffThreshold, weights: o.weights });
    if (!r.master) return "FILO: motor yok";
    if (r.exhausted) {
        const least = r.ranked.find((x) => x.id === r.master) || {};
        const pct = least.quotaUsedPct ?? (r.engine ? r.engine.quotaUsedPct : null);
        return `FILO: tum motorlar %${HANDOFF_THRESHOLD} ustu; en az dolu: ${r.master} %${pct} — yeni is baslatma (bekle)`;
    }
    const pct = r.engine ? r.engine.quotaUsedPct : null;
    return `FILO: ${r.master} skor ${r.score} neden ${r.reason} kota %${pct == null ? "?" : pct}`;
}

// The brief a Claude subagent (or the main model) follows: the same rules, spec, forbidden paths and
// checks the API agent gets, so the fallback is held to the same standard.
export function brief(cfg, task) {
    const specRel = `${cfg.tasks.dir}/${task}.md`, spec = path.join(cfg.root, specRel);
    if (!exists(spec)) throw new Error(`tarif yok: ${specRel}`);
    const rules = readText(path.join(cfg.root, cfg.tasks.rules), "");
    const cmd = (c) => (c ? c.join(" ") : "(tanımlı değil)");
    const forbidden = forbiddenRegexes(cfg).map((r) => r.source);
    const text = readText(spec).trim();
    const scope = activeScope(cfg.root);
    const guidance = renderSelection(projectSelection(cfg.root, text, { lang: cfg.lang }));
    return [
        cfg.delegate.intro,
        "",
        "## Kurallar",
        rules.trim() || "(kurallar dosyası boş)",
        "",
        "## Yazması yasak yollar (düzenli ifade, proje köküne göre)",
        ...forbidden.map((f) => "- `" + f + "`"),
        "",
        "## Doğrulama",
        `- Derleme: \`${cmd(cfg.build)}\``,
        `- Test: \`${cmd(cfg.test)}\``,
        "- Test kırmızıysa iş bitmiş sayılmaz. Testi silerek ya da gevşeterek yeşile çevirmek yasaktır.",
        `- Bağımsız doğrulama: \`cv delegate verify ${task}\` (kapsam, gizlilik, silinen assertion, temiz derleme/test ve makbuz kontrolü).`,
        "",
        "## Teslim",
        `- Yeni dal: \`${cfg.delegate.branchPrefix}${task}\` (\`${cfg.baseBranch}\`'dan). Yalnız bu dala commit; birleştirme yok, push yok.`,
        `- Commit satırı: \`${cfg.delegate.commitTrailer}\``,
        `- Rapor: \`${cfg.tasks.dir}/${task}.report.md\` (ne yapıldı, test sonucu, şüpheler; en çok 15 satır).`,
        "",
        cfg.delegate.workPlan,
        ...(scope ? ["", scopeBrief(scope)] : []),
        ...(guidance ? ["", guidance] : []),
        "",
        `## Tarif (${specRel})`,
        text,
        "",
    ].join("\n");
}
