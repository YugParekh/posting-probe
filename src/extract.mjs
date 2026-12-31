// extract.mjs — pull facts out of a posting page.
// Everything here is a pure function over the HTML/text the checker actually
// received. Nothing is inferred from a pattern library or a guess.

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'",
  '#x27': "'", '#x2F': '/', '#8217': '\u2019', '#8216': '\u2018',
  '#8220': '\u201c', '#8221': '\u201d', '#8211': '\u2013', '#8212': '\u2014',
  rsquo: '\u2019', lsquo: '\u2018', ldquo: '\u201c', rdquo: '\u201d',
  ndash: '\u2013', mdash: '\u2014', hellip: '\u2026', middot: '\u00b7',
};

export function decodeEntities(s) {
  return String(s)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => {
      const n = parseInt(h, 16);
      return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCodePoint(n) : '';
    })
    .replace(/&#(\d+);/g, (_, d) => {
      const n = parseInt(d, 10);
      return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCodePoint(n) : '';
    })
    .replace(/&([a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);/g, (m, name) =>
      Object.prototype.hasOwnProperty.call(ENTITIES, name) ? ENTITIES[name] : m
    );
}

export function visibleText(html) {
  const stripped = String(html)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6]|section|article|header|footer|td|th|dd|dt)>/gi, '\n')
    .replace(/<[^>]+>/g, '\n');
  return decodeEntities(stripped)
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

export function jsonLdObjects(html) {
  const out = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    const raw = m[1].trim().replace(/^<!--/, '').replace(/-->$/, '');
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      const push = (o) => {
        if (!o || typeof o !== 'object') return;
        if (Array.isArray(o['@graph'])) o['@graph'].forEach(push);
        out.push(o);
      };
      Array.isArray(parsed) ? parsed.forEach(push) : push(parsed);
    } catch {
      /* a malformed block is not a fact */
    }
  }
  return out;
}

export function findJobPosting(html) {
  const objs = jsonLdObjects(html);
  const isJob = (o) => {
    const t = o && o['@type'];
    if (!t) return false;
    return Array.isArray(t) ? t.some((x) => /JobPosting/i.test(x)) : /JobPosting/i.test(t);
  };
  return objs.find(isJob) || null;
}

const UNIT_DAYS = { hour: 1 / 24, day: 1, week: 7, month: 30.44, year: 365.25 };

// "Posted 3 days ago", "Posted: today", "Posted: 3+ weeks ago", "30+ days ago"
export function parsePostedLabel(text) {
  const patterns = [
    /posted\s*:?\s*(\d+)\s*\+\s*(hour|day|week|month|year)s?\s*ago/i,
    /posted\s*:?\s*(\d+)\s*\+\s*(hour|day|week|month|year)s?\b/i,
    /(\d+)\s*\+\s*(hour|day|week|month|year)s?\s*ago/i,
    /posted\s*:?\s*(\d+)\s*(hour|day|week|month|year)s?\s*ago/i,
    /posted\s*:?\s*(today|just now|yesterday)\b/i,
    /posted\s*:?\s*few\s+(minutes?|hours?)\s*ago\b/i,
    /posted\s*:?\s*few\s+days?\s*ago\b/i,
    /(\d+)\s*(hour|day|week|month|year)s?\s*ago\b/i,
  ];
  for (let i = 0; i < patterns.length; i++) {
    const m = patterns[i].exec(text);
    if (!m) continue;
    const raw = m[0].replace(/\s+/g, ' ').trim();
    if (/today|just now/i.test(m[1] || '')) return { raw, days: 0, saturated: false };
    if (/yesterday/i.test(m[1] || '')) return { raw, days: 1, saturated: false };
    if (/few\s+(minutes?|hours?)/i.test(raw)) return { raw, days: 0, saturated: false };
    if (/few\s+days?/i.test(raw)) return { raw, days: 3, saturated: false };
    const n = Number(m[1]);
    const unit = String(m[2] || '').toLowerCase();
    const saturated = /\d\s*\+/.test(raw) || i <= 2;
    return { raw, days: Math.round(n * (UNIT_DAYS[unit] ?? 1) * 10) / 10, saturated };
  }
  return null;
}

const MONTHS = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8,
  oct: 9, nov: 10, dec: 11,
};

// "27 Jun' 23", "27 June 2023", "2023-06-27"
export function parseLooseDate(s) {
  if (!s) return null;
  const cleaned = String(s).replace(/\u00a0/g, ' ').trim();
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(cleaned);
  if (iso) return new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3]));
  const dmy = /(\d{1,2})\s*[-\s]\s*([A-Za-z]{3,9})\.?\s*'?\s*(\d{2,4})/.exec(cleaned);
  if (dmy) {
    const mon = MONTHS[dmy[2].slice(0, 4).toLowerCase()] ?? MONTHS[dmy[2].slice(0, 3).toLowerCase()];
    if (mon === undefined) return null;
    let year = Number(dmy[3]);
    if (year < 100) year += year < 70 ? 2000 : 1900;
    return new Date(Date.UTC(year, mon, Number(dmy[1])));
  }
  return null;
}

// "APPLY BY 27 Jan' 27" / "Apply by 27 Jun 2023"
export function findDeadline(text) {
  const m = /apply\s*by\s*:?\s*([0-9]{1,2}\s*[-\s]?\s*[A-Za-z]{3,9}\.?\s*'?\s*[0-9]{2,4})/i.exec(text);
  if (!m) return null;
  const date = parseLooseDate(m[1]);
  if (!date) return null;
  return { raw: m[0].replace(/\s+/g, ' ').trim(), date: date.toISOString().slice(0, 10) };
}

const CLOSED_PATTERNS = [
  /applications?\s+(?:are|is)\s+(?:now\s+)?closed/i,
  /no\s+longer\s+accepting\s+applications/i,
  /this\s+(?:job|posting|position|internship)\s+(?:has\s+)?(?:expired|been\s+filled|closed|been\s+removed)/i,
  /position\s+(?:has\s+been\s+)?filled/i,
  /closed\s+for\s+applications/i,
  /job\s+posting\s+(?:is\s+)?no\s+longer\s+available/i,
  /this\s+job\s+is\s+no\s+longer\s+available/i,
];

export function findClosedSignal(text) {
  for (const re of CLOSED_PATTERNS) {
    const m = re.exec(text);
    if (m) {
      const start = Math.max(0, m.index - 40);
      return {
        raw: m[0].replace(/\s+/g, ' ').trim(),
        context: text.slice(start, m.index + m[0].length + 40).replace(/\n/g, ' ').trim(),
      };
    }
  }
  return null;
}

const AMOUNT_PATTERNS = [
  /₹\s?[\d,]{3,}(?:\s*(?:-|–|to)\s*₹?\s?[\d,]{3,})?\s*(?:\/\s*(?:month|mo|month\.|year|yr|hour|hr|week))?/i,
  /(?:INR|Rs\.?)\s?[\d,]{3,}(?:\s*(?:-|–|to)\s*(?:INR|Rs\.?)?\s?[\d,]{3,})?\s*(?:\/\s*(?:month|mo|year|yr|hour|hr|week))?/i,
  /\$\s?[\d,.]{2,}k?(?:\s*(?:-|–|to)\s*\$?\s?[\d,.]{2,}k?)?\s*(?:\/\s*(?:hour|hr|month|year|yr))?/i,
];

function cleanAmount(s) {
  return String(s)
    .replace(/\s+/g, ' ')
    .replace(/\s*\/\s*/g, '/')
    .replace(/([₹$€£])\s+/g, '$1')
    .replace(/(\d)\s*[-–]\s*(₹|\$|INR|Rs\.?)?\s*(\d)/g, '$1–$3')
    .trim();
}

const SYMBOLS = { INR: '₹', USD: '$', EUR: '€', GBP: '£' };

const BARE_AMOUNT = /^\s*(?:₹|Rs\.?|INR)?\s?([\d,]{3,})\s*(?:-|–|to)\s*(?:₹|Rs\.?)?\s?([\d,]{3,})\s*\/\s*(month|mo|year|yr|hour|hr)\s*$/i;
const BARE_SINGLE = /^\s*(?:₹|Rs\.?|INR)?\s?([\d,]{3,})\s*\/\s*(month|mo|year|yr|hour|hr)\s*$/i;

export function findPay(text, jobPosting, opts = {}) {
  // 1. structured data first: it is the posting's own claim
  const bs = jobPosting && jobPosting.baseSalary;
  if (bs) {
    const v = bs.value || {};
    const cur = bs.currency || v.currency || '';
    const min = v.minValue ?? v.value ?? null;
    const max = v.maxValue ?? null;
    if (min != null) {
      const unit = v.unitText || '';
      const locale = /^(INR|₹)$/i.test(cur) ? 'en-IN' : 'en-US';
      const symbol = SYMBOLS[String(cur).toUpperCase()] || cur;
      const fmt = (n) => Number(n).toLocaleString(locale);
      const amount = (max && Number(max) !== Number(min) ? `${symbol}${fmt(min)}–${fmt(max)}` : `${symbol}${fmt(min)}`).trim();
      return {
        kind: 'amount',
        amount: unit ? `${amount} / ${unit.toLowerCase()}` : amount,
        raw: amount,
        evidence: `structured data baseSalary: ${JSON.stringify(bs).slice(0, 160)}`,
        source: 'json-ld baseSalary',
      };
    }
  }

  // 2. the visible pay block: "Stipend" / "Salary" label and the lines under it
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (!/^(stipend|salary|compensation|pay|ctc)\b/i.test(lines[i])) continue;
    const block = [lines[i], lines[i + 1] || '', lines[i + 2] || ''].join(' | ');
    if (/unpaid/i.test(block)) {
      return { kind: 'unpaid', amount: null, raw: 'Unpaid', evidence: `pay block: "${block.slice(0, 120)}"`, source: 'page pay block' };
    }
    if (/not\s+disclosed/i.test(block)) {
      return { kind: 'not_disclosed', amount: null, raw: 'Not disclosed', evidence: `pay block: "${block.slice(0, 120)}"`, source: 'page pay block' };
    }
    for (const re of AMOUNT_PATTERNS) {
      const m = re.exec(block);
      if (m) {
        return { kind: 'amount', amount: cleanAmount(m[0]), raw: cleanAmount(m[0]), evidence: `pay block: "${block.slice(0, 140)}"`, source: 'page pay block' };
      }
    }
  }

  // 2b. a bare "15,000/month" line, the way Naukri prints pay with no label.
  // Only the header block counts: below it sit recommended jobs with their own pay.
  const postedIdx = lines.findIndex((l) => /^posted\s*:/i.test(l));
  const header = lines.slice(0, postedIdx > 0 ? postedIdx : 40).join('\n');
  if (/\bunpaid\b/i.test(header)) {
    return { kind: 'unpaid', amount: null, raw: 'Unpaid', evidence: `page header: "${header.split('\n').filter((l) => /unpaid/i.test(l))[0] || 'Unpaid'}"`, source: 'page header' };
  }
  if (/not\s+disclosed/i.test(header)) {
    return { kind: 'not_disclosed', amount: null, raw: 'Not disclosed', evidence: 'the posting header says the pay is not disclosed', source: 'page header' };
  }
  for (const line of lines.slice(0, postedIdx > 0 ? postedIdx : 40)) {
    const m = BARE_AMOUNT.exec(line) || BARE_SINGLE.exec(line);
    if (!m) continue;
    const sym = opts.currency || '₹';
    const unit = m[m.length - 1].toLowerCase();
    const amount = m[2] !== undefined && m[3] !== undefined && !/^[a-z]/i.test(m[3])
      ? `${sym}${m[1]}–${m[2]}/${unit}`
      : `${sym}${m[1]}/${unit}`;
    return { kind: 'amount', amount, raw: amount, evidence: `page line: "${line.trim()}"`, source: 'page pay line' };
  }

  // 3. no pay block: only accept an explicit unpaid / not-disclosed statement
  if (/\bunpaid\b/i.test(text)) {
    const m = /\bunpaid\b[^.\n]{0,60}/i.exec(text);
    return { kind: 'unpaid', amount: null, raw: 'Unpaid', evidence: `page text: "${m[0].trim()}"`, source: 'page text' };
  }
  if (/salary\s*(?:is\s*)?not\s+disclosed|not\s+disclosed/i.test(text)) {
    return { kind: 'not_disclosed', amount: null, raw: 'Not disclosed', evidence: 'page states the pay is not disclosed', source: 'page text' };
  }
  return { kind: 'none', amount: null, raw: null, evidence: null, source: null };
}

const PLATFORM_DOMAINS = [
  'internshala.com', 'naukri.com', 'wellfound.com', 'linkedin.com', 'indeed.com',
  'greenhouse.io', 'lever.co', 'ashbyhq.com', 'workday.com', 'myworkdayjobs.com',
  'internshala', 'angel.co', 'instahyre.com', 'hirist.com', 'cutshort.io',
];

export function findEmails(text) {
  const seen = new Set();
  const out = [];
  const re = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  let m;
  while ((m = re.exec(text))) {
    const address = m[0].toLowerCase().replace(/[.,;]$/, '');
    if (seen.has(address)) continue;
    seen.add(address);
    const domain = address.split('@')[1] || '';
    if (PLATFORM_DOMAINS.some((d) => domain.endsWith(d))) continue;
    if (/^(noreply|no-reply|donotreply|support|help|info|contact|careers|jobs)@/.test(address)) continue;
    const personal = /@(gmail|googlemail|yahoo|yahoo\.co\.in|rediffmail|hotmail|outlook|live|aol|proton|protonmail|icloud)\./i.test(address);
    out.push({ address, personal });
  }
  return out.slice(0, 6);
}

export function findApplyControl(html, text, jobPosting) {
  if (jobPosting && jobPosting.directApply === true) {
    return { found: true, evidence: 'structured data marks the posting as directly applyable (directApply: true)' };
  }
  const checks = [
    { re: /href="[^"]*\/apply\b[^"]*"/i, label: 'an /apply link' },
    { re: />\s*apply\s+(?:now|for this job|here|on company site|now\s*!)\s*</i, label: 'an Apply button' },
    { re: /id="apply[_-]?button"/i, label: 'the apply button element' },
    { re: /easy\s+apply/i, label: 'an Easy Apply control' },
  ];
  for (const c of checks) {
    if (c.re.test(html)) return { found: true, evidence: `page contains ${c.label}` };
  }
  if (/^\s*apply\s*$/im.test(text)) return { found: true, evidence: 'page shows an "Apply" control' };
  return { found: false, evidence: 'no apply control found in the page' };
}

export function findApplicants(text) {
  const m = /(\d[\d,]*)\s+applicants?\b/i.exec(text);
  return m ? Number(m[1].replace(/,/g, '')) : null;
}

export function findOpenings(text, jobPosting) {
  if (jobPosting && jobPosting.totalJobOpenings) {
    const n = Number(jobPosting.totalJobOpenings);
    if (Number.isFinite(n)) return n;
  }
  const m = /(\d+)\s+openings?\b/i.exec(text);
  return m ? Number(m[1]) : null;
}

export function findBadge(text) {
  const m = /(actively\s+hiring|urgently\s+hiring|be an early applicant|early\s+applicant)/i.exec(text);
  return m ? m[0].replace(/\s+/g, ' ').trim() : null;
}

export function daysBetween(fromIso, toDate = new Date()) {
  const from = new Date(fromIso);
  if (Number.isNaN(from.getTime())) return null;
  return Math.floor((toDate.getTime() - from.getTime()) / 86400000);
}
