// Cross-family reviewer routing (MOTOR v2 C2, split from verify.js for the 1000-line brake).
// Re-exported from verify.js; behavior identical.
const MODEL_FAMILY_PREFIXES = [
    [/^(?:gpt-|chatgpt|o[1345](?:[-_]|$))/i, "openai"],
    [/^claude[-_]/i, "anthropic"],
    [/^gemini[-_]/i, "google"],
    [/^deepseek[-_]/i, "deepseek"],
    [/^qwen/i, "alibaba"],
    [/^llama[-_]/i, "meta"],
    [/^(?:mistral|codestral|mixtral)/i, "mistral"]
];
const normFamily = (v) => {
    const s = String(v == null ? "" : v).trim().toLowerCase();
    return s || null;
};
function modelKnownFamily(model) {
    const m = String(model || "").trim();
    if (!m) return null;
    if (m.includes("/")) {
        const org = normFamily(m.split("/")[0]);
        if (org) return org;
    }
    for (const [re, fam] of MODEL_FAMILY_PREFIXES) if (re.test(m)) return fam;
    return null;
}
// Family of a providers-map entry (or a chat() reply's provider/model): explicit spec fields first
// (master-brain order), then a known model vendor, then the provider name, then the model id's first token.
export function familyOfEngine(name, spec) {
    const sp = spec && typeof spec === "object" ? spec : {};
    for (const v of [sp.family, sp.provider, sp.modelFamily, sp.vendor]) {
        const f = normFamily(v);
        if (f) return f;
    }
    const byModel = modelKnownFamily(sp.model);
    if (byModel) return byModel;
    const byName = normFamily(name);
    if (byName) return byName;
    return normFamily(String(sp.model || "").trim().split(/[-_./]/)[0]) || null;
}
export function resolveCrossFamily(cfg, opts = {}) {
    const d = (cfg && cfg.delegate) || {};
    const providers = d.providers && typeof d.providers === "object" ? d.providers : {};
    const coderProvider = opts.coderProvider || opts.writerProvider || d.provider || null;
    const verifyProvider = opts.verifyProvider || d.verifyProvider || d.provider || null;
    const verifyExplicit = Boolean(opts.verifyProvider || d.verifyProvider);
    const coderSpec = coderProvider && providers[coderProvider] ? providers[coderProvider] : null;
    const verifySpec = verifyProvider && providers[verifyProvider] ? providers[verifyProvider] : null;
    const coderFamily = normFamily(opts.coderFamily) || familyOfEngine(coderProvider, coderSpec);
    const verifyFamily = normFamily(opts.verifyFamily) || familyOfEngine(verifyProvider, verifySpec);
    const required = opts.crossFamilyVerify !== undefined ? opts.crossFamilyVerify === true : d.crossFamilyVerify === true;
    // An explicitly configured reviewer with no providers entry cannot be routed (or proven cross-family):
    // a config error, never a silent fall back to the coder's own provider. Injected fake chats (tests) skip this.
    const missingVerifyProvider = verifyExplicit && Boolean(verifyProvider) && !verifySpec && !opts.chat;
    const sameFamily = Boolean(coderFamily && verifyFamily && coderFamily === verifyFamily);
    const unknown = !coderFamily || !verifyFamily;
    return {
        required, coderProvider, coderFamily, verifyProvider, verifyFamily,
        sameFamily, unknown, missingVerifyProvider,
        violation: Boolean(missingVerifyProvider || (required && (sameFamily || unknown))),
        actualFamily: null
    };
}
