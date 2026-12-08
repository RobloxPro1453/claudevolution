#!/usr/bin/env node
/**
 * `evrim/arastirma` paralel araştırma birleştiricisi.
 *
 * Alt ajanlar paylaşılan dosyalara yazmaz; kendi klasörlerine yazar.
 * Bu betik staging dosyalarını doğrular ve ana dosyalara TEK SEFERDE birleştirir.
 *
 * Kullanım:
 *   node refs/notlar/_arastirma_dal/birlestir.js          # kuru çalışma (rapor)
 *   node refs/notlar/_arastirma_dal/birlestir.js --apply  # gerçekten yaz
 *
 * Sadece `refs/notlar/` altına yazar. Git komutu çalıştırmaz.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const NOTLAR = path.join(ROOT, "refs", "notlar");
const STAGING = path.join(NOTLAR, "_arastirma_dal");
const HASAT = path.join(NOTLAR, "HASAT.jsonl");
const BECERI = path.join(NOTLAR, "BECERI_ADAYLARI.md");
const PROGRESS = path.join(NOTLAR, "PROGRESS.md");
const YENI = path.join(NOTLAR, "YENI_ENVANTER.md");
const YENIREFS = path.join(ROOT, "refs", "yenirefs");

const APPLY = process.argv.includes("--apply");
const REQ = ["id", "dedup_key", "source", "what", "why", "adapt", "effort", "license", "risk"];
const problems = [];
const added = { hasat: 0, beceri: 0, progress: 0 };

function read(p) {
  return fs.readFileSync(p, "utf8").replace(/^\uFEFF/, "");
}

function fail(msg) {
  problems.push(msg);
}

function groupDirs() {
  if (!fs.existsSync(STAGING)) return [];
  return fs
    .readdirSync(STAGING, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^g\d{2}$/.test(d.name))
    .map((d) => path.join(STAGING, d.name))
    .sort();
}

function existingHasatIds() {
  const ids = new Set();
  if (!fs.existsSync(HASAT)) return ids;
  for (const line of read(HASAT).split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const o = JSON.parse(line);
      if (o.id) ids.add(o.id);
    } catch {
      fail(`Mevcut HASAT.jsonl bozuk satır: ${line.slice(0, 80)}`);
    }
  }
  return ids;
}

function validateRow(o, where, seenIds) {
  if (!o || typeof o !== "object") return fail(`${where}: JSON nesne değil`);
  for (const k of REQ) if (!(k in o)) fail(`${where}: eksik alan ${k}`);
  if (seenIds.has(o.id)) fail(`${where}: yinelenen id ${o.id}`);
  seenIds.add(o.id);
  if (!/^R\d{2}-\d{3}$/.test(String(o.id || ""))) fail(`${where}: id biçimi R<NN>-<NNN> değil: ${o.id}`);
  if (!["S", "M", "L"].includes(o.effort)) fail(`${where}: effort S/M/L değil: ${o.effort}`);
  if (!["dusuk", "orta", "yuksek"].includes(o.risk)) fail(`${where}: risk dusuk/orta/yuksek değil: ${o.risk}`);
  const repo = o.source?.repo;
  const first = String(o.source?.file || "").split(";")[0].trim();
  if (!repo) fail(`${where}: source.repo yok`);
  else if (!fs.existsSync(path.join(YENIREFS, repo))) fail(`${where}: source.repo klasörü yok: ${repo}`);
  if (first && repo && fs.existsSync(path.join(YENIREFS, repo)) && !fs.existsSync(path.join(YENIREFS, repo, first))) {
    fail(`${where}: source.file gerçek değil: ${repo}/${first}`);
  }
}

/** @type {string[]} */
const newHasatLines = [];
const seen = existingHasatIds();

for (const g of groupDirs()) {
  const hasatDir = path.join(g, "hasat");
  if (fs.existsSync(hasatDir)) {
    for (const f of fs.readdirSync(hasatDir).filter((n) => n.endsWith(".jsonl")).sort()) {
      const p = path.join(hasatDir, f);
      const lines = read(p).split(/\r?\n/).filter((l) => l.trim());
      if (!lines.length) fail(`${path.relative(ROOT, p)}: boş dosya`);
      for (const [i, line] of lines.entries()) {
        try {
          const o = JSON.parse(line);
          validateRow(o, `${path.relative(ROOT, p)}:${i + 1}`, seen);
          newHasatLines.push(line.trim());
        } catch (e) {
          fail(`${path.relative(ROOT, p)}:${i + 1}: bozuk JSON (${e.message})`);
        }
      }
    }
  }
}

// BA satırları
const baRows = [];
const existingBa = new Set();
if (fs.existsSync(BECERI)) {
  for (const line of read(BECERI).split(/\r?\n/)) {
    const m = line.match(/^\|\s*(BA-\d{3})\s*\|/);
    if (m) existingBa.add(m[1]);
  }
}
for (const g of groupDirs()) {
  const p = path.join(g, "beceri_adaylari.md");
  if (!fs.existsSync(p)) continue;
  for (const [i, line] of read(p).split(/\r?\n/).entries()) {
    if (!/^\|\s*BA-/.test(line.trim())) continue;
    const m = line.match(/^\|\s*(BA-\d{3})\s*\|/);
    if (!m) {
      fail(`${path.relative(ROOT, p)}:${i + 1}: BA satırı biçimsiz`);
      continue;
    }
    if (existingBa.has(m[1])) continue;
    existingBa.add(m[1]);
    baRows.push(line.trim());
  }
}

// PROGRESS satırları: staging'deki `- [x] R<NN> ...` satırları veya tablo satırları
// mevcut `- [ ] R<NN> ...` satırlarıyla değiştirilir.
function progressLineFromTable(line) {
  if (!line.trim().startsWith("|")) return null;
  const cells = line.split("|").map((s) => s.trim());
  const id = cells[1] || "";
  if (!/^R\d{2}$/.test(id)) return null;
  const repo = (cells[2] || "").replace(/`/g, "").trim();
  if (!repo) return null;
  const license = (cells[3] || "").replace(/`/g, "").trim();
  const note = (cells[4] || "").replace(/`/g, "").trim();
  const hasat = (cells[5] || "").replace(/`/g, "").trim();
  const range = hasat.match(/R\d{2}-\d{3}\s*\.\.\s*R\d{2}-\d{3}/);
  const count = hasat.match(/\((\d+)\)/);
  let out = `- [x] ${id} \`${repo}\``;
  if (license) out += ` (${license})`;
  out += " — tamamlandı";
  const extra = [];
  if (count) extra.push(`${count[1]} hasat`);
  if (range) extra.push(`\`${range[0].replace(/\s*\.\.\s*/, "..")}\``);
  if (note) extra.push(`not: \`${note}\``);
  if (extra.length) out += ` (${extra.join(", ")})`;
  return out;
}

const progressMap = new Map();
for (const g of groupDirs()) {
  const p = path.join(g, "progress.md");
  if (!fs.existsSync(p)) continue;
  for (const line of read(p).split(/\r?\n/)) {
    const m = line.match(/^- \[x\]\s+(R\d{2})\b/);
    if (m) {
      progressMap.set(m[1], line.trimEnd());
      continue;
    }
    const generated = progressLineFromTable(line);
    if (generated) {
      const id = generated.match(/- \[x\]\s+(R\d{2})\b/)[1];
      progressMap.set(id, generated);
    }
  }
}
let progressText = fs.existsSync(PROGRESS) ? read(PROGRESS) : "";
const progressLines = progressText.split(/\r?\n/);
const unmatched = [];
for (const [id, line] of progressMap) {
  const idx = progressLines.findIndex((l) => new RegExp(`^- \\[ \\]\\s+${id}\\b`).test(l));
  if (idx === -1) {
    if (progressLines.some((l) => new RegExp(`^- \\[x\\]\\s+${id}\\b`).test(l))) continue; // zaten işlenmiş
    unmatched.push(id);
    continue;
  }
  progressLines[idx] = line;
  added.progress++;
}
progressText = progressLines.join("\n");

if (unmatched.length) {
  console.warn(`UYARI: PROGRESS'te birebir eşleşmeyen R id (sonraki toplu düzenlemede ele alınacak): ${unmatched.join(", ")}`);
}

// Rapor
const hasatTotal = (fs.existsSync(HASAT) ? read(HASAT).split(/\r?\n/).filter((l) => l.trim()).length : 0) + newHasatLines.length;
const baTotal = existingBa.size;
console.log("=== Araştırma Birleştirme Raporu ===");
console.log({ apply: APPLY, yeniHasat: newHasatLines.length, toplamHasat: hasatTotal, yeniBeceri: baRows.length, toplamBeceri: baTotal, guncellenenProgress: added.progress });
if (problems.length) {
  console.error(`\n${problems.length} SORUN:`);
  for (const p of problems) console.error(" -", p);
  process.exitCode = 1;
}
if (!APPLY) {
  console.log("\nKuru çalışma. Yazmak için --apply ekle.");
  process.exit(process.exitCode ?? 0);
}
if (problems.length) {
  console.error("\nSorun varken yazma yapılmadı.");
  process.exit(1);
}

if (newHasatLines.length) {
  const prefix = fs.existsSync(HASAT) && read(HASAT).length && !read(HASAT).endsWith("\n") ? "\n" : "";
  fs.appendFileSync(HASAT, prefix + newHasatLines.join("\n") + "\n", "utf8");
  added.hasat = newHasatLines.length;
}
if (baRows.length && fs.existsSync(BECERI)) {
  const txt = read(BECERI);
  const prefix = txt.length && !txt.endsWith("\n") ? "\n" : "";
  fs.writeFileSync(BECERI, txt + prefix + baRows.join("\n") + "\n", "utf8");
  added.beceri = baRows.length;
}
if (added.progress) fs.writeFileSync(PROGRESS, progressText, "utf8");

console.log("\nYazıldı:", added);
