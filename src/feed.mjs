// feed.mjs — a live browse feed built from the boards' own listing records.
//
// Every item carries the date the board itself publishes for the posting, so the
// age on a row is a record field, not a label scraped off a card. The expensive
// per-posting check is NOT run here: that happens when a row is opened.

import { fetchPage, fetchJson } from './fetch.mjs';
import { decodeEntities } from './extract.mjs';

const CACHE_MS = 5 * 60 * 1000;
const cache = new Map();

function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const value = fn();
  cache.set(key, { at: Date.now(), value });
  return value;
}

function days(iso, now = Date.now()) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((now - t) / 86400000));
}

// ---------------------------------------------------------------- internshala
const ISH_ROLES = {
  all: '',
  software: 'software-development',
  data: 'data-science',
  design: 'design',
  marketing: 'marketing',
  content: 'content-writing',
  finance: 'finance',
  hr: 'human-resources',
  operations: 'operations',
  product: 'product-management',
};

function parseInternshalaCards(html, now) {
  const out = [];
  const blocks = html.split('<div class="container-fluid individual_internship');
  for (const b of blocks.slice(1)) {
    const href = /data-href='([^']+)'/.exec(b);
    const title = /class="job-title-href"[^>]*>([\s\S]*?)<\/a>/.exec(b);
    if (!href || !title) continue;
    const company = /class="company-name">\s*([\s\S]*?)\s*</.exec(b);
    const loc = /class="row-1-item locations">[\s\S]*?<a>([\s\S]*?)<\/a>/.exec(b);
    const stipend = /class='stipend'>([\s\S]*?)<\/span>/.exec(b);
    const posted = /Posted\s*:?\s*([^<]{0,24}?ago|today|yesterday)/i.exec(b);
    const closed = /no longer accepting|applications?\s+closed|position\s+filled/i.test(b);

    const path = decodeEntities(href[1]);
    const slug = path.split('/').filter(Boolean).pop() || '';
    const m = /(\d{10})$/.exec(slug);
    const idDate = m ? new Date(Number(m[1]) * 1000) : null;
    const postedAt = idDate && !Number.isNaN(idDate.getTime()) ? idDate.toISOString() : null;

    const payText = stipend ? decodeEntities(stipend[1]).replace(/\s+/g, ' ').trim() : '';
    let pay = { kind: 'none', amount: null };
    if (/unpaid/i.test(payText)) pay = { kind: 'unpaid', amount: null };
    else if (/₹|rs\.?|inr/i.test(payText)) pay = { kind: 'amount', amount: payText };
    else if (/not disclosed/i.test(payText)) pay = { kind: 'not_disclosed', amount: null };

    out.push({
      source: 'internshala',
      sourceLabel: 'Internshala',
      id: `ish-${m ? m[1] : slug}`,
      title: decodeEntities(title[1]).replace(/\s+/g, ' ').trim(),
      company: company ? decodeEntities(company[1]).replace(/\s+/g, ' ').trim() : null,
      location: loc ? decodeEntities(loc[1]).replace(/\s+/g, ' ').trim() : null,
      url: `https://internshala.com${path}`,
      postedAt,
      postedSource: postedAt ? 'posting id encodes the date' : posted ? `card label "${posted[0]}"` : null,
      ageDays: days(postedAt, now),
      pay,
      type: 'internship',
      dead: closed,
      recordLiveness: 'listing card only',
    });
  }
  return out;
}

async function internshalaSource(role, now) {
  const kw = ISH_ROLES[role] ?? '';
  const url = kw ? `https://internshala.com/internships/keywords-${encodeURIComponent(kw)}` : 'https://internshala.com/internships/';
  return cached(`ish:${url}`, async () => {
    const page = await fetchPage(url, { timeoutMs: 12000 });
    if (!page.ok || page.status !== 200) return { ok: false, reason: `Internshala listing returned ${page.status || page.error}` };
    return { ok: true, items: parseInternshalaCards(page.body, now) };
  });
}

// ---------------------------------------------------------------- greenhouse
const GREENHOUSE_BOARDS = [
  { token: 'stripe', label: 'Stripe' },
  { token: 'databricks', label: 'Databricks' },
  { token: 'figma', label: 'Figma' },
  { token: 'airbnb', label: 'Airbnb' },
  { token: 'groww', label: 'Groww' },
];

async function greenhouseSource(board, now) {
  return cached(`gh:${board.token}`, async () => {
    const r = await fetchJson(`https://boards-api.greenhouse.io/v1/boards/${board.token}/jobs`, { timeoutMs: 10000 });
    if (!r.ok || !r.json || !Array.isArray(r.json.jobs)) {
      return { ok: false, reason: `${board.label} board returned ${r.status || 'an error'}` };
    }
    const items = r.json.jobs
      .filter((j) => /intern/i.test(j.title || ''))
      .map((j) => ({
        source: 'greenhouse',
        sourceLabel: board.label,
        id: `gh-${board.token}-${j.id}`,
        title: j.title,
        company: board.label,
        location: j.location ? j.location.name : null,
        url: j.absolute_url,
        postedAt: j.first_published || j.updated_at || null,
        postedSource: j.first_published ? 'board record first_published' : 'board record updated_at',
        ageDays: days(j.first_published || j.updated_at, now),
        pay: { kind: 'none', amount: null },
        type: 'internship',
        dead: false,
        recordLiveness: 'board still lists it',
      }));
    return { ok: true, items };
  });
}

// --------------------------------------------------------------------- ashby
const ASHBY_BOARDS = [
  { org: 'ramp', label: 'Ramp' },
  { org: 'notion', label: 'Notion' },
  { org: 'openai', label: 'OpenAI' },
];

async function ashbySource(board, now) {
  return cached(`ash:${board.org}`, async () => {
    const r = await fetchJson(`https://api.ashbyhq.com/posting-api/job-board/${board.org}`, { timeoutMs: 12000 });
    if (!r.ok || !r.json || !Array.isArray(r.json.jobs)) {
      return { ok: false, reason: `${board.label} board returned ${r.status || 'an error'}` };
    }
    const items = r.json.jobs
      .filter((j) => /intern/i.test(j.title || ''))
      .map((j) => ({
        source: 'ashby',
        sourceLabel: board.label,
        id: `ash-${board.org}-${j.id}`,
        title: j.title,
        company: board.label,
        location: j.location || null,
        url: j.jobUrl,
        postedAt: j.publishedAt || null,
        postedSource: 'board record publishedAt',
        ageDays: days(j.publishedAt, now),
        pay: { kind: 'none', amount: null },
        type: 'internship',
        dead: j.isListed === false,
        recordLiveness: j.isListed === false ? 'board marks it unlisted' : 'board still lists it',
      }));
    return { ok: true, items };
  });
}

// ------------------------------------------------------------------- scoring
function scoreItem(item, now) {
  let score = 0;
  const a = item.ageDays;
  if (a != null) {
    if (a <= 3) score += 40;
    else if (a <= 7) score += 34;
    else if (a <= 14) score += 26;
    else if (a <= 30) score += 18;
    else if (a <= 90) score += 8;
  } else score += 6;
  if (item.pay.kind === 'amount') score += 25;
  else if (item.pay.kind === 'none') score += 8;
  else if (item.pay.kind === 'not_disclosed') score += 5;
  score += /intern|graduate|trainee|apprentice/i.test(item.title) ? 20 : 6;
  score += item.source === 'internshala' ? 6 : 10;
  return Math.max(0, Math.min(100, score));
}

function chips(item) {
  const out = [];
  if (item.ageDays != null && item.ageDays <= 7) out.push({ k: 'fresh', label: item.ageDays === 0 ? 'today' : `${item.ageDays}d old` });
  else if (item.ageDays != null && item.ageDays > 90) out.push({ k: 'stale', label: `${item.ageDays}d old` });
  if (item.pay.kind === 'amount') out.push({ k: 'paid', label: item.pay.amount });
  else if (item.pay.kind === 'unpaid') out.push({ k: 'unpaid', label: 'unpaid' });
  if (item.source === 'internshala') out.push({ k: 'agg', label: 'Internshala' });
  else out.push({ k: 'board', label: `${item.sourceLabel} board` });
  return out;
}

export const FEED_SOURCES = {
  internshala: 'Internshala listing pages, keyword search',
  greenhouse: GREENHOUSE_BOARDS.map((b) => b.label).join(', '),
  ashby: ASHBY_BOARDS.map((b) => b.label).join(', '),
};

export async function buildFeed(opts = {}) {
  const now = Date.now();
  const role = opts.role && ISH_ROLES[opts.role] != null ? opts.role : 'all';
  const q = String(opts.q || '').trim().toLowerCase();
  const withinDays = Number(opts.days || 14);
  // 'paid' (default) = only postings that state an amount
  // 'nounpaid'       = anything that is not explicitly unpaid
  // 'any'            = everything
  const payMode = ['paid', 'nounpaid', 'any'].includes(opts.pay) ? opts.pay : 'paid';
  const hideDead = opts.dead !== '0' && opts.dead !== 'false';
  const limit = Math.min(Number(opts.limit || 60), 120);

  const results = await Promise.all([
    internshalaSource(role, now),
    ...GREENHOUSE_BOARDS.map((b) => greenhouseSource(b, now)),
    ...ASHBY_BOARDS.map((b) => ashbySource(b, now)),
  ]);

  const failures = [];
  const items = [];
  for (const r of results) {
    if (!r || !r.ok) {
      if (r && r.reason) failures.push(r.reason);
      continue;
    }
    items.push(...r.items);
  }

  let list = items.map((it) => ({ ...it, score: scoreItem(it, now) }));

  if (q) {
    list = list.filter((it) => `${it.title} ${it.company || ''} ${it.location || ''}`.toLowerCase().includes(q));
  }
  let hiddenForPay = 0;
  if (payMode === 'paid') {
    const before = list.length;
    list = list.filter((it) => it.pay.kind === 'amount');
    hiddenForPay = before - list.length;
  } else if (payMode === 'nounpaid') {
    list = list.filter((it) => it.pay.kind !== 'unpaid');
  }
  if (hideDead) list = list.filter((it) => !it.dead);
  if (withinDays > 0) list = list.filter((it) => it.ageDays == null || it.ageDays <= withinDays);

  list.sort((a, b) => b.score - a.score || (a.ageDays ?? 999) - (b.ageDays ?? 999));

  const out = list.slice(0, limit).map((it) => ({ ...it, chips: chips(it) }));

  return {
    generatedAt: new Date(now).toISOString(),
    filters: { role, q, days: withinDays, pay: payMode, hideDead },
    hiddenForPay,
    total: list.length,
    shown: out.length,
    failures,
    items: out,
  };
}
