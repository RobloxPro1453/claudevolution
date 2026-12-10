#!/usr/bin/env node
/*
 * health.js — teslim sağlık denetimi (yalnız node: yerleşik modülleri).
 *
 * Kök: HEALTH_ROOT yoksa bu dosyanın bulunduğu tests/ klasörünün üstü (proje kökü).
 * Hedef: .evrim/config.json > finalForm.deliverable; o yoksa dist/index.html.
 * Web hedefi (html dosyası ya da index.html'li klasör) 127.0.0.1:0 ile sunulur:
 * GET / 200 + HTML işaretçi + sayfadaki script/link/img referanslarının 200 olması
 * denetlenir. Konsol/diğer dosya hedefinde deliverable varlığı (boş olmama) denetlenir.
 * Sunucu her durumda kapatılır; çıktı tek JSON özetidir, exit 0 (ok) / 1.
 * Ortak (module) ve (commonjs) paket türünde de çalışır.
 */

async function loadBuiltins() {
    try {
        return { fs: require("node:fs"), path: require("node:path"), http: require("node:http") };
    } catch {
        const [fs, path, http] = await Promise.all([import("node:fs"), import("node:path"), import("node:http")]);
        return { fs, path, http };
    }
}

const MIME = {
    ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
    ".webp": "image/webp", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8",
    ".md": "text/markdown; charset=utf-8", ".woff2": "font/woff2",
};

async function main() {
    const { fs, path, http } = await loadBuiltins();
    const checks = [];
    const assets = [];
    const done = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail: String(detail ?? "") }); return !!ok; };
    const root = process.env.HEALTH_ROOT
        ? path.resolve(process.env.HEALTH_ROOT)
        : path.resolve(path.dirname(path.resolve(process.argv[1] || ".")), "..");
    const finish = (mode, target, url) => ({
        ok: checks.every((c) => c.ok), mode, root,
        deliverable: target ? path.relative(root, target) : null,
        url: url || null, checks, assets,
    });

    // Hedef: config'teki deliverable, yoksa dist/index.html.
    let deliverable = null;
    const cfgPath = path.join(root, ".evrim", "config.json");
    if (fs.existsSync(cfgPath)) {
        try {
            const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
            const d = cfg && cfg.finalForm && cfg.finalForm.deliverable;
            if (typeof d === "string" && d.trim()) deliverable = d.trim();
        } catch (e) {
            done("config", false, `config okunamadi: ${e.message}`);
            return finish("file", null, null);
        }
    }
    const target = deliverable ? path.resolve(root, deliverable) : path.join(root, "dist", "index.html");
    let stat = null;
    try { stat = fs.statSync(target); } catch { /* asagida yok olarak islenir */ }
    if (!stat) {
        done("deliverable", false, deliverable ? `finalForm.deliverable yok: ${deliverable}` : "dist/index.html yok");
        return finish("file", target, null);
    }

    // Web mi konsol/dosya mı: klasör ya da .html uzantısı web sayılır.
    let serveDir = null, indexName = "index.html";
    if (stat.isDirectory()) { serveDir = target; }
    else if (/\.html?$/i.test(target)) { serveDir = path.dirname(target); indexName = path.basename(target); }
    if (!serveDir) { // Konsol projesi: deliverable dosya varlığı yeterli.
        done("deliverable", stat.isFile() && stat.size > 0, stat.isFile() ? `${target} (${stat.size} bayt)` : "deliverable dosya degil");
        return finish("file", target, null);
    }
    if (!fs.existsSync(path.join(serveDir, indexName))) {
        done("deliverable", false, `index yok: ${path.join(serveDir, indexName)}`);
        return finish("web", target, null);
    }

    // Yerel sunucu: yalnız 127.0.0.1, geçici port (0), kök dışına çıkılamaz.
    const server = http.createServer((req, res) => {
        if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end("Method Not Allowed"); }
        let rel;
        try { rel = decodeURIComponent(new URL(req.url || "/", "http://127.0.0.1").pathname); }
        catch { res.writeHead(400); return res.end("Bad Request"); }
        if (rel === "/") rel = "/" + indexName;
        const file = path.resolve(serveDir, "." + rel);
        if (file !== serveDir && !file.startsWith(serveDir + path.sep)) { res.writeHead(403); return res.end("Forbidden"); }
        fs.readFile(file, (err, data) => {
            if (err) { res.writeHead(404); return res.end("Not Found"); }
            res.writeHead(200, { "content-type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream", "content-length": data.length });
            res.end(req.method === "HEAD" ? undefined : data);
        });
    });
    const get = (base, pathname) => new Promise((resolve) => {
        const req = http.get(base + pathname, { agent: false }, (res) => {
            const chunks = [];
            res.on("data", (c) => chunks.push(c));
            res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString("utf8") }));
        });
        req.setTimeout(5000, () => req.destroy(new Error("zaman asimi")));
        req.on("error", (e) => resolve({ status: 0, body: "", error: e.message }));
    });

    let summary = null;
    try {
        await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
        const base = `http://127.0.0.1:${server.address().port}`;
        const home = await get(base, "/");
        done("GET / 200", home.status === 200, home.error || `HTTP ${home.status}`);
        const marker = /<!doctype\s+html|<html[\s>]/i.test(home.body);
        done("html-marker", home.status === 200 && marker, marker ? "doctype/html isareti var" : "doctype/html isareti yok");
        if (home.status === 200) {
            const refs = new Set();
            const re = /<(?:script|link|img)\b[^>]*(?:src|href)\s*=\s*["']([^"']+)["']/gi;
            let m;
            while ((m = re.exec(home.body)) !== null) {
                const ref = m[1].trim();
                if (!ref || /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(ref) || /^(?:data:|mailto:|#)/i.test(ref)) continue;
                refs.add(ref);
            }
            for (const ref of [...refs].slice(0, 20)) {
                const clean = ref.split(/[?#]/)[0];
                if (!clean) continue;
                const r = await get(base, new URL(clean, base + "/").pathname);
                assets.push({ ref, status: r.status, ok: r.status === 200 });
            }
        }
        done("referenced-assets", assets.every((a) => a.ok),
            assets.length ? assets.map((a) => `${a.ref} HTTP ${a.status}`).join(", ") : "denetlenecek referans asset yok");
        summary = finish("web", target, base);
    } finally {
        if (server.closeAllConnections) server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
    }
    return summary;
}

main().then((summary) => {
    console.log(JSON.stringify(summary, null, 2));
    process.exitCode = summary && summary.ok ? 0 : 1;
}).catch((e) => {
    console.log(JSON.stringify({ ok: false, mode: "file", error: String((e && e.stack) || e), checks: [{ name: "health", ok: false, detail: String((e && e.message) || e) }], assets: [] }, null, 2));
    process.exitCode = 1;
});
