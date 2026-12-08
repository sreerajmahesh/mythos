// Tiny .env loader (no dependency). Imported first so env vars exist for other modules.
import fs from "node:fs";
import path from "node:path";

export function loadEnv() {
  const candidates = [
    path.join(process.cwd(), ".env"),
    path.join(process.cwd(), "..", ".env"),
  ];
  for (const file of candidates) {
    try {
      const raw = fs.readFileSync(file, "utf8");
      for (const line of raw.split(/\r?\n/)) {
        const m = line.match(/^\s*([\w.]+)\s*=\s*(.*)?\s*$/);
        if (!m) continue;
        const key = m[1];
        let val = m[2] ?? "";
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (process.env[key] === undefined) process.env[key] = val;
      }
      break;
    } catch {
      /* not present — fine */
    }
  }
}
loadEnv();
