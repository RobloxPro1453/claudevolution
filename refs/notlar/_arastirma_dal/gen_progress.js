import fs from "node:fs";
import path from "node:path";

const env = fs
  .readFileSync("refs/notlar/YENI_ENVANTER.md", "utf8")
  .split(/\r?\n/)
  .filter((l) => /^\|\s*R\d{2}\s*\|/.test(l));
const info = {};
for (const l of env) {
  const c = l.split("|").map((s) => s.trim());
  info[c[1]] = { repo: c[2].replace(/`/g, ""), files: c[3], license: c[4] };
}
const base = "refs/notlar/_arastirma_dal";
const counts = {};
for (const d of fs.readdirSync(base).filter((x) => /^g\d\d$/.test(x))) {
  const h = path.join(base, d, "hasat");
  if (!fs.existsSync(h)) continue;
  for (const f of fs.readdirSync(h)) {
    const m = f.match(/^(R\d{2})\.jsonl$/);
    if (!m) continue;
    counts[m[1]] = fs.readFileSync(path.join(h, f), "utf8").split(/\r?\n/).filter((l) => l.trim()).length;
  }
}
const stages = {
  M01: ["R19", "R21"],
  M02: ["R22", "R23", "R24", "R25"],
  M03: ["R26", "R27", "R28", "R29"],
  M04: ["R30", "R31", "R32"],
  M05: ["R34", "R35", "R36"],
  M06: ["R37", "R38", "R39"],
  M07: ["R41", "R42", "R43"],
  M08: ["R44", "R45", "R46", "R47"],
  M09: ["R48", "R49", "R50", "R51"],
  M10: ["R52", "R53", "R54", "R55"],
  M11: ["R56", "R57", "R58", "R59"],
  M12: ["R60", "R62"],
  M13: ["R63", "R64", "R65"],
  M14: ["R66", "R67", "R68", "R69"],
  M15: ["R70", "R71", "R72", "R73"],
  M16: ["R74", "R75", "R76", "R77"],
  M17: ["R78", "R79", "R80"],
  M18: ["R81", "R82", "R83", "R84"],
  M19: ["R85", "R86", "R87"],
  M20: ["R88", "R89", "R90"],
};
const out = [];
for (const [m, ids] of Object.entries(stages)) {
  out.push(`### ${m}`);
  for (const id of ids) {
    const i = info[id];
    const n = counts[id] || 0;
    out.push(
      `- [x] ${id} \`${i.repo}\` (${i.license}, ${i.files} dosya) — tamamlandı (${n} hasat: \`${id}-001\`..\`${id}-${String(n).padStart(3, "0")}\`, not: \`refs/notlar/${i.repo}.md\`)`
    );
  }
  out.push("");
}
out.push(`TOTAL ${Object.values(counts).reduce((a, b) => a + b, 0)}`);
fs.writeFileSync("refs/notlar/_arastirma_dal/_progress_satirlari.txt", out.join("\n") + "\n", "utf8");
console.log(out.join("\n"));
