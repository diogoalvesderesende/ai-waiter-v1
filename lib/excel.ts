import * as XLSX from "xlsx";

export type MenuChunk = { id: string; text: string; meta?: Record<string, unknown> };

function clean(s: unknown) {
  return String(s ?? "").replace(/\s+/g, " ").trim();
}

export function excelToChunks(buffer: Buffer): MenuChunk[] {
  const wb = XLSX.read(buffer, { type: "buffer" });
  const chunks: MenuChunk[] = [];

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });

    rows.forEach((row, idx) => {
      // Convert row into a compact "menu fact"
      const entries = Object.entries(row)
        .map(([k, v]) => `${clean(k)}: ${clean(v)}`)
        .filter((x) => !x.endsWith(":"));

      const text = entries.join(" | ").trim();
      if (!text) return;

      chunks.push({
        id: `${sheetName}-${idx}`,
        text,
        meta: { sheet: sheetName, row: idx }
      });
    });
  }

  // Safety cap (tiny file in your answers, but still)
  return chunks.slice(0, 500);
}
