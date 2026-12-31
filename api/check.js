// api/check.js — the Vercel function behind /api/check.
// Same handler the local server uses, so there is one code path to trust.
import { apiCheckGet, apiCheckPost } from '../src/api.mjs';

export default async function handler(req, res) {
  let out;
  try {
    if (req.method === 'GET') {
      const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      out = await apiCheckGet(u.searchParams.get('url'));
    } else if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      out = await apiCheckPost(body);
    } else {
      out = { status: 405, body: { error: 'method not allowed' } };
    }
  } catch (err) {
    out = { status: 500, body: { error: String((err && err.message) || err) } };
  }
  res.statusCode = out.status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(out.body));
}
