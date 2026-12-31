// api.mjs — the JSON surface, shared by the local server and the serverless
// functions, so both run the identical code path.

import { check, checkMany, ENGINE_VERSION } from './check.mjs';
import { buildFeed } from './feed.mjs';
import { saveResult, recentResults, storageMode } from './store.mjs';

// A serverless function has a wall clock. Keep each check well inside it.
const SERVERLESS = Boolean(process.env.VERCEL);
const CHECK_TIMEOUT_MS = Number(process.env.CHECK_TIMEOUT_MS || (SERVERLESS ? 9000 : 20000));
export const BATCH_MAX = Number(process.env.BATCH_MAX || (SERVERLESS ? 5 : 20));

export async function runOne(url, extra = {}) {
  const result = await check(url, { timeoutMs: CHECK_TIMEOUT_MS, ...extra });
  saveResult(result);
  return result;
}

export async function apiCheckGet(url) {
  if (!url) return { status: 400, body: { error: 'no url' } };
  try {
    return { status: 200, body: await runOne(url) };
  } catch (err) {
    return { status: 500, body: { error: String((err && err.message) || err) } };
  }
}

export async function apiCheckPost(body) {
  try {
    if (body && body.captureText && body.url) {
      return { status: 200, body: await runOne(body.url, { captureText: body.captureText }) };
    }
    const urls = ((body && body.urls) || []).filter(Boolean).slice(0, BATCH_MAX);
    if (!urls.length) return { status: 400, body: { error: 'no urls' } };
    const results = [];
    for (const u of urls) {
      try {
        results.push(await runOne(u));
      } catch (err) {
        results.push({
          url: u,
          verdict: 'UNVERIFIABLE',
          headline: `Can't verify. ${String((err && err.message) || err)}`,
          flags: [],
          checks: [],
          facts: null,
        });
      }
    }
    return { status: 200, body: results };
  } catch (err) {
    return { status: 500, body: { error: String((err && err.message) || err) } };
  }
}

export async function apiRecent() {
  return { status: 200, body: { mode: storageMode(), rows: recentResults() } };
}

export async function apiFeed(params) {
  try {
    const body = await buildFeed({
      role: params.get('role') || 'all',
      q: params.get('q') || '',
      days: params.get('days') || 14,
      pay: params.get('pay') || 'paid',
      dead: params.get('dead') || '1',
      limit: params.get('limit') || 60,
    });
    return { status: 200, body };
  } catch (err) {
    return { status: 500, body: { error: String((err && err.message) || err) } };
  }
}

export function apiHealth() {
  return { status: 200, body: { ok: true, engine: ENGINE_VERSION, storage: storageMode(), batchMax: BATCH_MAX } };
}
