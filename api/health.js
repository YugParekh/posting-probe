// api/health.js — a one-line check that the deployment is the version you think it is.
import { apiHealth } from '../src/api.mjs';

export default async function handler(req, res) {
  const out = apiHealth();
  res.statusCode = out.status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(out.body));
}
