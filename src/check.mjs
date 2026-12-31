// check.mjs — one link in, one verdict out.
// The pipeline is deliberately narrow: fetch the page, read the posting's own
// record, cross-check the dates, then judge. Anything it cannot observe stays
// unknown instead of being filled in.

import { fetchPage } from './fetch.mjs';
import { detectPlatform, enrich, naukriRecord, naukriDateFromId } from './platforms.mjs';
import {
  visibleText, findJobPosting, parsePostedLabel, findDeadline, findClosedSignal,
  findPay, findEmails, findApplyControl, findApplicants, findOpenings, findBadge,
} from './extract.mjs';
import { buildVerdict } from './verdict.mjs';

export const ENGINE_VERSION = '1.2.0';

function normalizeUrl(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  return `https://${raw.replace(/^\/+/, '')}`;
}

function detectBlock(page) {
  if (!page.ok) return null;
  const s = page.status;
  if (s === 403 || s === 429 || s === 999) {
    return {
      reason: `the site answered HTTP ${s} instead of the posting`,
    };
  }
  const head = (page.body || '').slice(0, 6000).toLowerCase();
  if (/just a moment\.\.\.|cf-browser-verification|attention required|access denied|verify you are human|enable javascript and cookies to continue/.test(head)) {
    return { reason: 'the site served a bot check instead of the posting' };
  }
  return null;
}

function jobIdIn(url) {
  const m =
    /gh_jid=(\d+)/.exec(url) ||
    /\/jobs\/(\d+)/.exec(url) ||
    /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(url) ||
    /-(\d{6,})(?:[?#]|$)/.exec(url);
  return m ? m[1] : null;
}

// A search or board page is not a posting. Catching that saves the user from
// reading a verdict about the wrong thing.
function looksLikeListing(platform, hints, html) {
  if (platform === 'internshala') return !/\/internship\/detail\//.test(hints.path || '');
  if (platform === 'naukri' || platform === 'wellfound') return !hints.jobId;
  if (platform === 'greenhouse' || platform === 'lever' || platform === 'ashby') return !hints.jobId && !hints.postingId;
  if (!html) return false;
  const links = html.match(/href="[^"]*(?:\/job|\/career|\/position|\/internship|\/opening)[^"]*"/gi) || [];
  return new Set(links).size >= 8;
}

function isoDay(d) {
  return d ? new Date(d).toISOString().slice(0, 10) : null;
}

function daysBetween(a, b) {
  return Math.floor((new Date(b).getTime() - new Date(a).getTime()) / 86400000);
}

export async function check(inputUrl, opts = {}) {
  const now = opts.now ? new Date(opts.now) : new Date();
  const url = normalizeUrl(inputUrl);
  if (!url) throw new Error('no URL given');

  const { platform, hints } = detectPlatform(url);
  if (platform === 'invalid') {
    return {
      url: inputUrl,
      checkedAt: now.toISOString(),
      engine: ENGINE_VERSION,
      verdict: 'UNVERIFIABLE',
      headline: "Can't verify. That does not look like a link.",
      score: 0,
      flags: [{ code: 'bad_url', severity: 'blocker', label: 'Not a link', detail: String(inputUrl) }],
      facts: null,
    };
  }

  let page;
  const captured = opts.captureHtml != null || opts.captureText != null;
  if (captured) {
    const html =
      opts.captureHtml != null
        ? String(opts.captureHtml)
        : `<pre>${String(opts.captureText).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`;
    page = { ok: true, requested: url, finalUrl: url, status: 200, redirects: [], ms: 0, bytes: html.length, body: html };
  } else {
    page = await fetchPage(url, { timeoutMs: opts.timeoutMs ?? 20000 });
  }
  const block = detectBlock(page);
  const html = page.ok ? page.body : '';
  const text = html ? visibleText(html) : '';
  const jp = html ? findJobPosting(html) : null;
  // A page that ships an empty shell and fills itself in with JavaScript cannot
  // be read from a plain request. Say so instead of judging the shell.
  const unreadable =
    page.ok && page.status < 400 && !block && !jp && text.trim().length < 400 && !captured;

  // The board's own record, when the board publishes one.
  let enrichment = {};
  if (!page.ok || page.status === 200 || page.status === 404) {
    enrichment = await enrich(platform, hints);
  }

  // ---- dates ------------------------------------------------------------
  let posted = { at: null, source: null, sourceKind: null, precise: false };
  const candidates = [];

  if (enrichment.firstPublished) {
    candidates.push({
      at: enrichment.firstPublished,
      source: `${enrichment.source} first_published ${enrichment.firstPublished}`,
      kind: 'board record',
      precise: true,
    });
  }
  if (jp && jp.datePosted) {
    candidates.push({
      at: new Date(jp.datePosted).toISOString(),
      source: `structured data datePosted ${jp.datePosted}`,
      kind: 'structured data',
      precise: true,
    });
  }
  if (platform === 'internshala' && hints.idEpochSeconds) {
    const d = new Date(hints.idEpochSeconds * 1000);
    if (d.getFullYear() > 2015 && d.getTime() < now.getTime() + 86400000) {
      candidates.push({
        at: d.toISOString(),
        source: `posting id ${hints.idEpochSeconds} encodes ${isoDay(d)}`,
        kind: 'url id',
        precise: true,
      });
    }
  }
  if (platform === 'naukri' && hints.jobId) {
    const idDate = naukriDateFromId(hints.jobId);
    if (idDate) {
      candidates.push({
        at: `${idDate}T00:00:00.000Z`,
        source: `job id ${hints.jobId} encodes ${idDate}`,
        kind: 'url id',
        precise: true,
      });
    }
  }
  if (platform === 'naukri' && html) {
    const rec = naukriRecord(html);
    if (rec.createdAt) {
      candidates.push({
        at: rec.createdAt,
        source: `page record ${rec.dateKey} ${rec.createdAt.slice(0, 10)}`,
        kind: 'page record',
        precise: true,
      });
    }
  }

  const label = text ? parsePostedLabel(text) : null;
  if (candidates.length) {
    // earliest structured date wins: a posting cannot be younger than its own record
    candidates.sort((a, b) => new Date(a.at) - new Date(b.at));
    posted = candidates[0];
  } else if (label) {
    const at = new Date(now.getTime() - label.days * 86400000);
    posted = {
      at: at.toISOString(),
      source: `page label "${label.raw}"`,
      kind: 'page label',
      precise: false,
    };
  }

  const ageDays = posted.at ? daysBetween(posted.at, now) : null;

  // ---- deadline, closed state, pay, apply route -------------------------
  const deadlineRaw = text ? findDeadline(text) : null;
  let deadline = null;
  if (deadlineRaw) {
    const passed = new Date(`${deadlineRaw.date}T23:59:59Z`).getTime() < now.getTime();
    deadline = {
      ...deadlineRaw,
      passed,
      daysPast: passed ? daysBetween(`${deadlineRaw.date}T00:00:00Z`, now) : 0,
    };
  }

  const closed = text ? findClosedSignal(text) : null;
  const apply = html ? findApplyControl(html, text, jp) : { found: false, evidence: "no page" };

  let accepting = { state: 'unknown', evidence: 'no closed banner and no apply control found' };
  if (closed) {
    accepting = { state: 'closed', evidence: `page states "${closed.raw}"` };
  } else if (enrichment.exists === true) {
    accepting = { state: 'open', evidence: `the board still serves this posting (${enrichment.source})` };
  } else if (apply.found) {
    accepting = { state: 'open', evidence: apply.evidence };
  } else if (deadline && !deadline.passed) {
    accepting = { state: 'open', evidence: `apply-by date ${deadline.date} is still in the future` };
  }

  const pay =
    text || jp
      ? findPay(text, jp, { currency: platform === 'naukri' || platform === 'internshala' ? '₹' : '$' })
      : { kind: 'none', amount: null, raw: null, evidence: null, source: null };

  // ---- title / company --------------------------------------------------
  let title = jp && jp.title ? String(jp.title).trim() : null;
  if (!title) {
    const og = /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']{3,160})["']/i.exec(html);
    if (og) title = og[1].trim();
  }
  let company =
    (jp && jp.hiringOrganization && (jp.hiringOrganization.name || jp.hiringOrganization)) || null;
  if (company && typeof company === 'object') company = company.name || null;
  if (!company && enrichment.company) company = enrichment.company;
  if (!company) {
    const og = /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']{2,80})["']/i.exec(html);
    if (og) company = og[1].trim();
  }

  // ---- date cross-check -------------------------------------------------
  let dateConflict = null;
  const structured = candidates.find((c) => c.kind !== 'page label');
  if (structured && label && !label.saturated) {
    const structAge = daysBetween(structured.at, now);
    if (structAge - label.days > 14) {
      dateConflict = `the page says "${label.raw}" but its own record (${structured.source}) points to ${isoDay(structured.at)}`;
    }
  }
  if (structured && deadline && deadline.passed && !dateConflict) {
    const structAge = daysBetween(structured.at, now);
    const deadlineAge = Math.abs(daysBetween(`${deadline.date}T00:00:00Z`, structured.at));
    if (deadlineAge > 400) {
      dateConflict = `the apply-by date is ${deadline.date} while the page's date field says ${isoDay(structured.at)}`;
    }
  }

  // ---- platform caveats -------------------------------------------------
  const extraFlags = [];
  const notes = [];
  if (platform === 'wellfound') {
    notes.push('Wellfound rewrites the posted date when a role is bumped, so the date is "last bumped", not necessarily first posted.');
    extraFlags.push({
      code: 'date_is_bumped',
      severity: 'info',
      label: 'Date may be a bump',
      detail: 'this board refreshes the posted date when a listing is pushed back to the top',
    });
  }
  if (platform === 'naukri' && html) {
    notes.push('Naukri aggregates many postings from company sites, so the board date can inherit the source page.');
  }

  const extras = {
    applicants: text ? findApplicants(text) : null,
    openings: findOpenings(text, jp),
    badge: text ? findBadge(text) : null,
    firstPublished: enrichment.firstPublished || null,
    updatedAt: enrichment.updatedAt || null,
    workplaceType: enrichment.workplaceType || null,
    commitment: enrichment.commitment || null,
    location: enrichment.location || null,
  };

  const facts = {
    url,
    finalUrl: page.finalUrl,
    platform,
    captured: captured ? true : false,
    isListingPage: looksLikeListing(platform, hints, html),
    now: now.toISOString(),
    http: {
      ok: page.ok,
      status: page.status || 0,
      finalUrl: page.finalUrl,
      requestedUrl: url,
      redirects: page.redirects || [],
      ms: page.ms,
      bytes: page.bytes || 0,
      error: page.error || null,
      blocked: Boolean(block),
      blockReason: block ? block.reason : null,
      unreadable,
      unreadableReason: unreadable
        ? `the page arrived as a ${Math.round((page.bytes || 0) / 1024)} KB empty shell that builds itself with JavaScript, so the posting text never arrived`
        : null,
    },
    title,
    company,
    location: extras.location,
    posted,
    ageDays,
    label,
    deadline,
    accepting,
    pay,
    apply,
    contacts: text ? findEmails(text) : [],
    extras,
    notes,
    enrichment: enrichment && enrichment.source ? enrichment : null,
    dateConflict,
    extraFlags,
  };

  const originalId = jobIdIn(url);
  facts.http.idLost = Boolean(
    page.ok && page.redirects && page.redirects.length && originalId && !String(page.finalUrl).includes(originalId)
  );

  const verdict = buildVerdict(facts);

  const checks = [
    {
      name: 'Link resolves',
      status: !page.ok ? 'fail' : page.status >= 400 ? 'fail' : block ? 'fail' : 'pass',
      detail: page.ok
        ? `HTTP ${page.status} in ${page.ms}ms${page.redirects.length ? `, ${page.redirects.length} redirect(s)` : ''}`
        : page.error,
    },
    {
      name: 'Still accepting',
      status: accepting.state === 'open' ? 'pass' : accepting.state === 'closed' ? 'fail' : 'unknown',
      detail: accepting.evidence,
    },
    {
      name: 'Posting date',
      status: posted.at ? (posted.precise ? 'pass' : 'warn') : 'unknown',
      detail: posted.source || 'no date on the page and none published by the board',
    },
    {
      name: 'Pay stated',
      status: pay.kind === 'amount' ? 'pass' : pay.kind === 'unpaid' ? 'fail' : 'warn',
      detail: pay.kind === 'amount' ? `${pay.amount} (${pay.source})` : pay.evidence || 'no pay information found',
    },
    {
      name: 'Apply route',
      status: apply.found ? 'pass' : 'warn',
      detail: apply.evidence,
    },
  ];

  return {
    url,
    finalUrl: page.finalUrl,
    checkedAt: now.toISOString(),
    engine: ENGINE_VERSION,
    platform,
    verdict: verdict.verdict,
    headline: verdict.headline,
    score: verdict.score,
    flags: verdict.flags,
    checks,
    facts,
  };
}

export async function checkMany(urls, opts = {}) {
  const out = [];
  for (const u of urls) {
    try {
      out.push(await check(u, opts));
    } catch (err) {
      out.push({
        url: u,
        verdict: 'UNVERIFIABLE',
        headline: `Can't verify. ${String(err.message || err)}`,
        flags: [{ code: 'error', severity: 'blocker', label: 'Check failed', detail: String(err.message || err) }],
        checks: [],
        facts: null,
      });
    }
  }
  return out;
}
