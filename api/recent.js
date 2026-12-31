// api/recent.js — recent checks. On a serverless deploy this is per-instance
// memory, not a database, and the response says so.
import { apiRecent } from '../src/api.mjs';

export default async function handler(req, res) {
  const out = await apiRecent();
  res.statusCode = out.status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(out.body));
}
