// fetch.mjs — one page fetch with a visible redirect chain.
// No dependencies. Records every hop so the verdict can say "this link now
// redirects to the board's search page", which is how removed postings die.

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const BASE_HEADERS = {
  'user-agent': UA,
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'accept-language': 'en-US,en;q=0.9',
  'upgrade-insecure-requests': '1',
};

export async function fetchPage(url, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? 20000;
  const maxHops = opts.maxHops ?? 6;
  const started = Date.now();
  const redirects = [];
  let current = url;
  let res = null;
  let body = '';

  for (let hop = 0; hop < maxHops; hop++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      res = await fetch(current, {
        redirect: 'manual',
        signal: ctrl.signal,
        headers: { ...BASE_HEADERS, ...(opts.headers || {}) },
      });
    } catch (err) {
      clearTimeout(timer);
      const aborted = err && (err.name === 'AbortError' || /aborted/i.test(String(err.message)));
      return {
        ok: false,
        requested: url,
        finalUrl: current,
        redirects,
        error: aborted ? `timed out after ${timeoutMs}ms` : String(err.message || err),
        ms: Date.now() - started,
      };
    }
    clearTimeout(timer);

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get('location');
      if (!loc) break;
      let next;
      try {
        next = new URL(loc, current).href;
      } catch {
        break;
      }
      redirects.push({ status: res.status, from: current, to: next });
      current = next;
      continue;
    }

    try {
      body = await res.text();
    } catch (err) {
      return {
        ok: false,
        requested: url,
        finalUrl: current,
        status: res.status,
        redirects,
        error: `body read failed: ${String(err.message || err)}`,
        ms: Date.now() - started,
      };
    }
    break;
  }

  return {
    ok: true,
    requested: url,
    finalUrl: current,
    status: res ? res.status : 0,
    contentType: res ? res.headers.get('content-type') || '' : '',
    body,
    bytes: body.length,
    redirects,
    ms: Date.now() - started,
  };
}

export async function fetchJson(url, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? 12000;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'user-agent': UA, accept: 'application/json' },
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json, text };
  } catch (err) {
    return { ok: false, status: 0, json: null, error: String(err.message || err) };
  } finally {
    clearTimeout(timer);
  }
}
