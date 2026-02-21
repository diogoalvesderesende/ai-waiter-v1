/**
 * Quick test: parse the sample Excel file and print chunk count + first 3 chunks.
 * Run from project root: node scripts/test-excel.mjs
 */
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import XLSX from "xlsx";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, "..");
const filePath = join(projectRoot, "dim sum montijo.xlsx");

function clean(s) {
  return String(s ?? "").replace(/\s+/g, " ").trim();
}

function excelToChunks(buffer) {
  const wb = XLSX.read(buffer, { type: "buffer" });
  const chunks = [];
  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
    rows.forEach((row, idx) => {
      const entries = Object.entries(row)
        .map(([k, v]) => `${clean(k)}: ${clean(v)}`)
        .filter((x) => !x.endsWith(":"));
      const text = entries.join(" | ").trim();
      if (!text) return;
      chunks.push({ id: `${sheetName}-${idx}`, text });
    });
  }
  return chunks.slice(0, 500);
}

try {
  const buf = readFileSync(filePath);
  const chunks = excelToChunks(buf);
  console.log("Sheet parsed. Chunks:", chunks.length);
  chunks.slice(0, 3).forEach((c, i) => console.log(`  ${i + 1}. ${c.text.slice(0, 80)}...`));
} catch (e) {
  console.error("Error:", e.message);
  process.exit(1);
}
