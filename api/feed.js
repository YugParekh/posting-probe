// api/feed.js — the browse feed. Reads the boards' own listing records; never
// deep-checks a posting here, that happens when a row is opened.
import { apiFeed } from '../src/api.mjs';

export default async function handler(req, res) {
  const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const out = await apiFeed(u.searchParams);
  res.statusCode = out.status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(out.body));
}
