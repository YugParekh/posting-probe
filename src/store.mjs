// store.mjs — where check results are kept.
// On a laptop they go to data/checks/ and survive restarts. On a serverless
// deploy there is no writable disk that persists, so the store degrades to a
// per-instance memory list and says so, instead of pretending to be a database.

import fs from 'node:fs';
import path from 'node:path';

const SERVERLESS = Boolean(process.env.VERCEL) || process.env.STILLHIRING_STORE === 'memory';
const DISK = path.join(process.cwd(), 'data', 'checks');
const MEMORY_MAX = 14;
const memory = [];

export function storageMode() {
  return SERVERLESS ? 'memory' : 'disk';
}

export function saveResult(result) {
  memory.unshift({
    url: result.url,
    verdict: result.verdict,
    headline: result.headline,
    platform: result.platform,
    checkedAt: result.checkedAt,
  });
  if (memory.length > MEMORY_MAX) memory.length = MEMORY_MAX;

  if (SERVERLESS) return;
  try {
    fs.mkdirSync(DISK, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const key = Buffer.from(result.url).toString('base64url').slice(0, 24);
    fs.writeFileSync(path.join(DISK, `${stamp}__${key}.json`), JSON.stringify(result, null, 2));
  } catch {
    /* saving evidence must never break a check */
  }
}

export function recentResults(limit = 14) {
  if (SERVERLESS) return memory.slice(0, limit);
  try {
    const files = fs
      .readdirSync(DISK)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .reverse()
      .slice(0, limit);
    return files.map((f) => {
      const r = JSON.parse(fs.readFileSync(path.join(DISK, f), 'utf8'));
      return {
        url: r.url,
        verdict: r.verdict,
        headline: r.headline,
        platform: r.platform,
        checkedAt: r.checkedAt,
      };
    });
  } catch {
    return memory.slice(0, limit);
  }
}
