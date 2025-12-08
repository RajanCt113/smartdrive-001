import fs from "fs";
import path from "path";

export default async function handler(req, res) {
  try {
    const limit = Math.max(1, Math.min(1000, parseInt(req.query.limit || "200", 10)));
    const logPath = path.join(process.cwd(), "..", "backend", "logs", "deletions.log");

    if (!fs.existsSync(logPath)) {
      return res.status(200).json({ items: [] });
    }

    const raw = fs.readFileSync(logPath, "utf-8");
    const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);

    const idTimePairs = [];
    const timeRe = /'time':\s*([0-9]+(?:\.[0-9]+)?)/;
    const deletedRe = /'deleted_ids':\s*\[([^\]]*)\]/;
    const strRe = /'([^']+)'/g;

    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i];
      const timeMatch = line.match(timeRe);
      const deletedMatch = line.match(deletedRe);
      if (!deletedMatch) continue;

      const idsChunk = deletedMatch[1] || "";
      const ids = [];
      let m;
      while ((m = strRe.exec(idsChunk)) !== null) {
        ids.push(m[1]);
      }
      if (!ids.length) continue;

      const ts = timeMatch ? Number(timeMatch[1]) : undefined;
      for (const fid of ids) {
        idTimePairs.push([fid, ts]);
      }
    }

    const seen = new Set();
    const finalPairs = [];
    for (const [fid, ts] of idTimePairs) {
      if (seen.has(fid)) continue;
      seen.add(fid);
      finalPairs.push([fid, ts]);
      if (finalPairs.length >= limit) break;
    }

    const items = finalPairs.map(([fid, ts]) => ({ id: fid, time: ts }));

    return res.status(200).json({ items });
  } catch (e) {
    return res.status(500).json({ error: String(e) });
  }
}
