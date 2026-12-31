// platforms.mjs — which site is this link on, and where else can we read the
// same posting's own record. Enrichers only ever use public endpoints that the
// site serves to anyone.

import { fetchJson } from './fetch.mjs';

export function detectPlatform(rawUrl) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    return { platform: 'invalid', hints: {} };
  }
  const host = u.hostname.replace(/^www\./, '').toLowerCase();
  const path = u.pathname;
  const hints = { host, path };

  if (host.endsWith('internshala.com') && /\/internship\/detail\//.test(path)) {
    const slug = path.split('/').filter(Boolean).pop() || '';
    const m = /(\d{10})$/.exec(slug);
    hints.slug = slug;
    hints.idEpochSeconds = m ? Number(m[1]) : null;
    return { platform: 'internshala', hints };
  }
  if (host.endsWith('internshala.com')) return { platform: 'internshala', hints };

  if (host.endsWith('naukri.com')) {
    const m = /-(\d{6,})(?:\?|$)/.exec(path) || /[?&]jobId=(\d+)/.exec(u.search);
    hints.jobId = m ? m[1] : null;
    return { platform: 'naukri', hints };
  }
  if (host.endsWith('wellfound.com') || host === 'angel.co') {
    const m = /\/jobs\/(\d+)/.exec(path);
    hints.jobId = m ? m[1] : null;
    return { platform: 'wellfound', hints };
  }
  if (host.endsWith('linkedin.com')) return { platform: 'linkedin', hints };
  if (host.endsWith('indeed.com')) return { platform: 'indeed', hints };

  if (host === 'boards.greenhouse.io' || host === 'job-boards.greenhouse.io') {
    const m = /^\/([^/]+)\/jobs\/(\d+)/.exec(path);
    if (m) {
      hints.boardToken = m[1];
      hints.jobId = m[2];
      return { platform: 'greenhouse', hints };
    }
  }
  if (host.endsWith('greenhouse.io')) return { platform: 'greenhouse', hints };

  if (host === 'jobs.lever.co' || host === 'jobs.eu.lever.co') {
    const m = /^\/([^/]+)\/([0-9a-f-]{20,})/i.exec(path);
    if (m) {
      hints.company = m[1];
      hints.postingId = m[2];
    }
    return { platform: 'lever', hints };
  }
  if (host.endsWith('lever.co')) return { platform: 'lever', hints };

  if (host === 'jobs.ashbyhq.com') {
    const m = /^\/([^/]+)\/([0-9a-f-]{20,})/i.exec(path);
    if (m) {
      hints.org = m[1];
      hints.postingId = m[2];
    }
    return { platform: 'ashby', hints };
  }
  if (host.endsWith('ashbyhq.com')) return { platform: 'ashby', hints };

  if (/gh_jid=\d+/.test(u.search)) {
    const m = /gh_jid=(\d+)/.exec(u.search);
    hints.jobId = m[1];
    return { platform: 'greenhouse', hints };
  }

  return { platform: 'generic', hints };
}

const ashbyCache = new Map();

// Read the board's own record for this posting. Returns {} when the board does
// not expose one, or when the request fails — a failed enrichment is not a fact.
export async function enrich(platform, hints) {
  try {
    if (platform === 'greenhouse' && hints.boardToken && hints.jobId) {
      const r = await fetchJson(
        `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(hints.boardToken)}/jobs/${encodeURIComponent(hints.jobId)}`
      );
      if (r.status === 404) return { reachable: true, exists: false, status: 404, source: 'greenhouse board API' };
      if (!r.ok || !r.json) return { reachable: false, status: r.status };
      const j = r.json;
      return {
        reachable: true,
        exists: true,
        firstPublished: j.first_published || null,
        updatedAt: j.updated_at || null,
        title: j.title || null,
        company: j.company_name || null,
        location: j.location ? j.location.name : null,
        source: 'greenhouse board API',
      };
    }

    if (platform === 'lever' && hints.company && hints.postingId) {
      const r = await fetchJson(
        `https://api.lever.co/v0/postings/${encodeURIComponent(hints.company)}/${encodeURIComponent(hints.postingId)}`
      );
      if (r.status === 404) return { reachable: true, exists: false, status: 404, source: 'lever posting API' };
      if (r.status === 404) return { reachable: true, exists: false, status: 404, source: 'greenhouse board API' };
      if (!r.ok || !r.json) return { reachable: false, status: r.status };
      const j = r.json;
      return {
        reachable: true,
        exists: true,
        firstPublished: j.createdAt ? new Date(j.createdAt).toISOString() : null,
        title: j.text || null,
        company: hints.company,
        location: j.categories ? j.categories.location : null,
        workplaceType: j.workplaceType || null,
        commitment: j.categories ? j.categories.commitment : null,
        applyUrl: j.applyUrl || null,
        source: 'lever posting API',
      };
    }

    if (platform === 'ashby' && hints.org && hints.postingId) {
      if (!ashbyCache.has(hints.org)) {
        const r = await fetchJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(hints.org)}`);
        ashbyCache.set(hints.org, r.ok && r.json ? r.json : null);
      }
      const board = ashbyCache.get(hints.org);
      if (!board || !Array.isArray(board.jobs)) return { reachable: false };
      const job = board.jobs.find((j) => j.id === hints.postingId);
      if (!job) return { reachable: true, exists: false, source: 'ashby job board API' };
      return {
        reachable: true,
        exists: true,
        firstPublished: job.publishedAt || null,
        updatedAt: job.updatedAt || null,
        title: job.title || null,
        company: board.jobs[0] && board.jobs[0].organizationName ? board.jobs[0].organizationName : hints.org,
        location: job.location || null,
        workplaceType: job.workplaceType || null,
        isListed: job.isListed !== false,
        source: 'ashby job board API',
      };
    }
  } catch {
    return { reachable: false };
  }
  return {};
}

// A Naukri job id starts with the posting date as DDMMYY, e.g.
// 041124501728 -> 04 Nov 2024. Checked against postings whose own label was
// still precise ("Posted: 6 days ago" for 251226008037).
export function naukriDateFromId(id) {
  if (!id || id.length < 6) return null;
  const dd = Number(id.slice(0, 2));
  const mm = Number(id.slice(2, 4));
  const yy = Number(id.slice(4, 6));
  if (!(dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12)) return null;
  const year = 2000 + yy;
  const d = new Date(Date.UTC(year, mm - 1, dd));
  if (Number.isNaN(d.getTime())) return null;
  const now = Date.now();
  if (d.getTime() > now + 2 * 86400000) return null;
  if (d.getTime() < Date.UTC(2015, 0, 1)) return null;
  return d.toISOString().slice(0, 10);
}

// Naukri embeds the posting record in the page. Different builds use different
// key names, so read every spelling the site is known to use and take the first
// one that parses as a date.
export function naukriRecord(html) {
  const out = { createdAt: null, payLabel: null, isActive: null, applyCount: null };
  const dateKeys = ['createdDate', 'postedDate', 'created_date', 'posted_date', 'firstPostedDate'];
  for (const k of dateKeys) {
    const m = new RegExp(`"${k}"\\s*:\\s*"([^"]{6,40})"`).exec(html);
    if (m) {
      const d = new Date(m[1].replace(' ', 'T'));
      if (!Number.isNaN(d.getTime())) {
        out.createdAt = d.toISOString();
        out.dateKey = k;
        break;
      }
    }
  }
  const pay = /"(?:salaryDetail|salary)"\s*:\s*"([^"]{2,60})"/.exec(html);
  if (pay) out.payLabel = pay[1];
  const active = /"(?:isActive|is_active|jobActive)"\s*:\s*(true|false)/.exec(html);
  if (active) out.isActive = active[1] === 'true';
  const applicants = /"applyCount"\s*:\s*(\d+)/.exec(html);
  if (applicants) out.applyCount = Number(applicants[1]);
  return out;
}
