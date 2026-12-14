// Offline retrieval. A harvest record describes a technique, not an installed dependency.
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { PKG_ROOT, VERSION } from "../lib/config.js";
import { slash } from "../lib/util.js";
import { buildIndex, fold, matchSkills, parseFrontmatter } from "./registry.js";
import { hashText, readSkill } from "./verify-receipt.js";

// Connect product intent to capabilities. Each adaptation is scoped to what the source actually covers.
const routes = [
    [/\b(?:obsidian|node graph|graph view|force graph|grafik gorun|grafik goster|dugum|network diagram|bilgi grafigi)/,
        ["claude-d3js-skill", "desktop-design"], "R11-002", "Düğüm etiketlerinin kontrastını gerçek tuvalde ölç. Yerleşim ve yakınlaştırma için d3-force ve d3-zoom uygunluğunu değerlendir."],
    [/\b(?:foto\w*|resim\w*|image|picture)\b.*\b(?:goruntule|gez|viewer|galeri|gallery|yakinlastir)|\b(?:goruntuleyici|viewer).*\b(?:foto|image)|\b(?:flicker|titreme)/,
        ["interaction-design", "desktop-design"], "R17-002", "Gezinme ve zoom sırasında ardışık kareleri karşılaştır. Beklenmeyen boş veya parlak kareyi yakala. Görüntü çözme için platformun hazır kod çözücüsünü değerlendir."],
    [/\b(?:markdown|md)\b.*\b(?:gor|oku|viewer|reader|render|onizle|listele)|\b(?:oku|goruntule|preview)\w*.*\b(?:markdown|md)\b/,
        ["design-foundations-tr", "desktop-design"], "R11-003", "Okuma yüzeyinde tek tipografi ve renk sistemi kur. Hazır bir Markdown ayrıştırıcısıyla tablo, başlık ve kod bloklarını gerçek notta karşılaştır."],
    [/\b(?:veresiye|muhasebe|cari hesap|borc defter|bookkeeping|crud ekran|ledger app)/,
        ["ux-psychology-tr", "beautiful-ui-builder-tr"], "R61-008", "SQLite kullanılıyorsa kayıt değişince listeyi ve bakiyeyi aynı değişiklikten güncelle. Yeniden açınca tutarı doğrula."],
    [/\b(?:migrat\w*|migrasyon\w*|goc|sema degis\w*|schema upgrade|veri tasi\w*|yedekle\w*|backup and restore)\b/,
        ["dogrulanabilir-plan-tr", "kanitli-tamamlama-tr"], "R15-002", "Son sağlam yedeği koru. Yeni şemayı eski yazılımla ezme. Hata sonrası geri yüklemeyi bir kopyada doğrula."],
    [/\b(?:beceri|skill)\w*.*\b(?:sec|bul|esle|ara|sirala|kullan|match|retriev|rank|select|rout)/,
        ["dogrulanabilir-plan-tr"], "R35-002", "Metin eşleşmesiyle görev türü sırasını birleştir. Alakasız sonuçları ve boş eşleşmeyi dene."],
    [/\b(?:yol haritasi|roadmap|uygulama plani|kapsamli (?:bi |bir )?plan|implementation plan)\b/,
        ["dogrulanabilir-plan-tr", "kanitli-tamamlama-tr"], "R46-002", "Her adımı gözlenebilir bir davranışa ve kontrolüne bağla. Eksik kanıtı açık bırak."],
    [/\b(?:mobil uygulama|mobile app|ios app|android app)\b/,
        ["mobile-design", "interaction-design"], "R11-001", "Küçük ekranda ana akışı çalıştır. Dokunma hedeflerini, odak sırasını ve metin taşmasını dene."],
    [/\b(?:dashboard|kpi|gosterge paneli)\b/,
        ["kpi-dashboard-design", "chart-designer"], "R11-002", "Grafiklerin okunabilirliğini ve renk dışında ayırt edici işaretleri kontrol et."],
    [/\b(?:css|responsive|dar ekran|mobil uyum|breakpoint|tailwind)\b/,
        ["responsive-design", "design-foundations-tr"], "R11-001", "Dar ve geniş görünümde taşmayı ve klavye odağını kontrol et."],
    [/\b(?:kota|quota|rate limit|429)\b/,
        ["kanitli-tamamlama-tr"], "R20-002", "Kısa süreli hız sınırıyla tükenmiş kotayı ayır. Yeniden deneme zamanını ölç."],
    [/\b(?:wcag|kontrast|erisilebilir|a11y|accessibility)/,
        ["accessibility-wcag22-tr", "wcag-audit-patterns"], "R11-002", "Kontrastı gerçek arka planda her tema için ölç."],
    [/\b(?:ui|arayuz\w*|tasarim\w*|frontend|landing page|web sit\w*|masaustu|desktop app|dashboard|goruntuleyici\w*|viewer|mobile app|mobil uygulama)\b/,
        ["beautiful-ui-builder-tr", "frontend-design"], "R11-001", "Gerçek verili görünümü çalıştır. Dar pencerede ana eylemi, boş durumu ve odağı dene. Görmediğin durumu geçti sayma."],
];
const stop = new Set("yap yapalim olsun istiyorum mevcut gibi daha icin olan bana with from this that make build help please using uygulama uygulamasi program hizli guzel test tests file filelari dosya kullan ekle yeni duzelt change update".split(" "));
const words = (text) => new Set(fold(text).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !stop.has(w)));
function short(s, n) {
    const text = String(s || "").replace(/\s+/g, " ").trim();
    return text.length <= n ? text : text.slice(0, n - 1).replace(/\s+\S*$/, "") + "…";
}

const cache = new Map();
function harvest(root) {
    const file = path.join(root, "refs/notlar/HASAT.jsonl");
    const warnings = [], records = [];
    try {
        const { mtimeMs, size, ctimeMs } = fs.statSync(file);
        const key = `${mtimeMs}:${size}:${ctimeMs}`;
        if (cache.get(file)?.key === key) return cache.get(file);
        const raw = fs.readFileSync(file, "utf8");
        for (const [i, line] of raw.split(/\r?\n/).entries()) {
            if (!line.trim()) continue;
            let r;
            try { r = JSON.parse(line); } catch { /* report the row and keep other sources */ }
            if (!r?.id || !r.source?.repo || !r.what) { warnings.push(`HASAT.jsonl satır ${i + 1} okunamadı`); continue; }
            records.push({ r, terms: words([r.source.repo, r.dedup_key, r.what, r.adapt?.target].join(" ")) });
        }
        cache.set(file, { records, warnings, key, digest: hashText(raw) });
        return cache.get(file);
    } catch { warnings.push("HASAT.jsonl okunamadı"); }
    return { records, warnings };
}

// R35-002 (agentic-context-engine): reciprocal rank fusion, with offline intent instead of embeddings.
function rank(preferred, lexical) {
    const scores = new Map();
    for (const list of [preferred, lexical]) {
        [...new Set(list)].forEach((name, i) => scores.set(name, (scores.get(name) || 0) + 1 / (61 + i)));
    }
    return [...scores.keys()].sort((a, b) => scores.get(b) - scores.get(a));
}

function excerpt(text, query) {
    const lines = parseFrontmatter(text).body.split(/\r?\n/);
    const candidates = [];
    let code = false, section = "";
    for (const line of lines) {
        if (/^\s*(```|~~~)/.test(line)) code = !code;
        if (!code && /^##/.test(line)) section = fold(line);
        if (code || !/^(?:[-*]|\d+\.)\s+/.test(line) || line.length < 32) continue;
        const hits = [...words(line)].filter(w => query.has(w)).length;
        const weight = /ne zaman|when to use/.test(section) ? -3 : /principles|hard rules|akisi|hiyerarsi|bilesen|component rules/.test(section) ? 1 : 0;
        candidates.push({ line: line.replace(/^(?:[-*]|\d+\.)\s+/, ""), hits: hits + weight });
    }
    return short(candidates.sort((a, b) => b.hits - a.hits)[0]?.line || lines.find(l => /^[^#<]/.test(l) && l.length > 35), 190);
}

export function selectSources(task, options = {}) {
    const { packageRoot = PKG_ROOT, localRoot = process.env.CV_SKILLS_DIR || path.join(packageRoot, "yetenekler"), limit = 3, sourceLimit = 2, lang = "tr", saved } = options;
    const text = fold(task).replace(/\s+/g, " "), query = words(text);
    const target = options.target;
    const technical = target && (target.check === "target" || ["compiler", "library", "cli", "service", "game"].includes(target.type));
    const matched = routes.filter(([re, , id]) => re.test(text) && !(technical && /^R(11|17|61)-/.test(id)));
    if (technical) matched.unshift([null, ["kanitli-tamamlama-tr", "dogrulanabilir-plan-tr"], "R46-002", target.check === "target"
        ? "Derleme, paket doğrulaması ve hedefte çalışmayı ayrı kaydet. Cihaz deneyi yoksa açık bırak."
        : "Örnek girdi ve beklenen çıktıyı karşılaştır. Hata örneğini çalıştır ve sonucu kaydet."]);
    const catalog = harvest(packageRoot), records = catalog.records, warnings = [...catalog.warnings];
    const index = { skills: [] }, byName = new Map();
    const roots = [path.join(packageRoot, "skills", lang === "en" ? "en" : "tr"), path.join(packageRoot, "skills/library"), localRoot];
    for (const root of roots.filter(Boolean)) {
        for (const s of buildIndex(root, { refresh: !!saved }).skills) {
            if (!byName.has(s.name) && s.description) byName.set(s.name, s);
        }
    }
    index.skills = [...byName.values()];
    const counts = { skills: byName.size, harvestedRecords: records.length };
    const signature = hashText(JSON.stringify([VERSION, lang, limit, sourceLimit, catalog.digest, index.skills, target]));
    const byId = new Map(records.map(({ r }) => [r.id, r]));
    const actions = new Map();
    for (const [, , id, action] of matched) if (!actions.has(id)) actions.set(id, action);
    function loadSkill(name) {
        const { text: body, path: file, sha256 } = readSkill(name, { index });
        return { name, path: slash(path.relative(packageRoot, file)), sha256, instruction: excerpt(body, query) || byName.get(name).description };
    }
    function loadSource(id) {
        const r = byId.get(id), note = `refs/notlar/${r.source.repo}.md`;
        return { id, repo: r.source.repo, file: r.source.file, lines: r.source.lines, license: r.license || "?", what: short(r.what, 320), action: actions.get(id) || short(r.what, 180), note: fs.existsSync(path.join(packageRoot, note)) ? note : "refs/notlar/HASAT.jsonl" };
    }
    // Only reuse ranking. Reconstruct instructions and paths from the live catalog, never project state.
    if (saved?.signature === signature && saved.skills.length <= limit && saved.sources.length <= sourceLimit) {
        try {
            const skills = saved.skills.map(s => loadSkill(s.name));
            if (skills.every((s, i) => s.sha256 === saved.skills[i].sha256)) {
                return { skills, sources: saved.sources.map(s => loadSource(s.id)), warnings, counts, signature, reused: true };
            }
        } catch { /* removed entry, rerank below */ }
    }
    if (saved) warnings.push("Kaynak seçimi eskidi, güncel katalogla yenilendi.");
    const preferred = matched.flatMap(([, names]) => names);
    const isUI = matched.some(([, , id]) => /^R(11|17|61)-/.test(id));
    if (isUI) preferred.splice(2, 0, "design-qa", "ui-design-review-tr");
    const tokens = new Set(text.split(/[^a-z0-9-]+/));
    const named = index.skills.filter(s => tokens.has(s.name) && s.name.includes("-"));
    const lexical = matchSkills(task, index.skills.length, index)
        .filter(s => s.score >= 3 && (!matched.length || preferred.includes(s.name) || [...words(s.name)].some(w => query.has(w) && !["design", "desktop", "skill", "skills"].includes(w))))
        .map(s => s.name);
    const skills = [];
    for (const name of new Set([...named.map(s => s.name), ...rank(preferred.filter(n => byName.has(n)), lexical)])) {
        if (skills.length >= limit) break;
        try {
            skills.push(loadSkill(name));
        } catch { warnings.push(`Beceri okunamadı: ${name}`); }
    }
    const explicit = [], lexicalSources = [];
    for (const { r, terms } of records) {
        if (tokens.has(fold(r.id)) || tokens.has(fold(r.dedup_key || r.id)) || tokens.has(fold(r.source.repo))) explicit.push(r.id);
        const hits = [...query].filter(w => terms.has(w));
        if (hits.length >= 2 || (query.size === 1 && hits.length && words(r.dedup_key).has(hits[0]))) lexicalSources.push({ id: r.id, hits });
    }
    const ordered = lexicalSources.sort((a,b) => b.hits.length - a.hits.length).map(x => x.id);
    const ids = new Set([...explicit, ...rank([...actions.keys()], ordered.filter(id => {
        if (!actions.size || actions.has(id)) return true;
        // A specific new technique can complement a product route. Generic word overlap cannot.
        return [...words(byId.get(id).dedup_key)].filter(w => query.has(w)).length >= 2;
    }))]);
    const sources = [], seen = new Set();
    for (const id of ids) {
        if (sources.length >= sourceLimit) break;
        const r = byId.get(id);
        if (!r || seen.has(r.dedup_key || id)) continue;
        seen.add(r.dedup_key || id);
        sources.push(loadSource(id));
    }
    return { skills, sources, warnings, counts, signature, reused: false };
}

export function renderSelection(selection, { paths = false } = {}) {
    const { skills, sources, warnings } = selection;
    const lines = warnings.slice(0, 2);
    for (const c of selection.components || []) {
        const label = c.version ? `${c.name}@${c.version}` : c.name;
        const mode = { adapt: "uyarlama adayı", "ideas-only": "yalnız fikir", "clean-room": "yalnız davranış", unverified: "sürüm ve lisansı kontrol et" }[c.mode];
        lines.push(`- ${c.purpose} (${c.ecosystem || "JS"}) · ${label} · ${c.license || "lisans doğrulanmadı"} · ${mode}`);
    }
    if (selection.reused) lines.push("Önceki seçimin kaynakları yeniden doğrulandı.");
    for (const d of selection.decisions || []) {
        if (skills.some(s => s.name === d.ref) || sources.some(s => s.id === d.ref)) lines.push(`${d.ref} — ${d.status === "applied" ? "önceki uygulama beyanı" : "önceki seçimde elendi"}`);
    }
    if (skills.length || sources.length) {
        lines.push("İlgili yöntemi uygula. Teslimde kaynak → değişiklik ve kanıtı veya eleme nedenini kısaca belirt.");
        for (const s of skills) lines.push(`- ${s.name}${paths ? ` (${s.path})` : ""} — ${s.instruction}`);
        for (const r of sources) lines.push(`- ${r.id} ${r.repo} [${r.license}] — ${r.action}${paths ? `\n  ${r.note} → ${short(r.file, 130)}` : ""}`);
    }
    return lines.join("\n");
}
