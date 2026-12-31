const $ = (sel) => document.querySelector(sel);

const VERDICT_CLASS = {
  APPLY: 'v-apply',
  CAUTION: 'v-caution',
  SKIP: 'v-skip',
  UNVERIFIABLE: 'v-unverifiable',
};

const CHECK_GLYPH = { pass: '●', warn: '◐', fail: '✕', unknown: '○' };

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function timeAgo(iso) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

function factTiles(f) {
  const ageValue = f.ageDays == null ? 'unknown' : `${f.ageDays} days`;
  const ageClass = f.ageDays == null ? '' : f.ageDays > 365 ? 'bad' : f.ageDays > 90 ? 'warn' : 'good';
  const ageSub = f.posted && f.posted.source ? f.posted.source : 'no date on the page, none from the board';

  const acc = f.accepting || { state: 'unknown', evidence: '' };
  const accValue = acc.state === 'open' ? 'yes' : acc.state === 'closed' ? 'no' : 'unclear';
  const accClass = acc.state === 'open' ? 'good' : acc.state === 'closed' ? 'bad' : '';

  const pay = f.pay || { kind: 'none' };
  const payValue =
    pay.kind === 'amount' ? pay.amount : pay.kind === 'unpaid' ? 'Unpaid' : pay.kind === 'not_disclosed' ? 'Not disclosed' : 'not stated';
  const payClass = pay.kind === 'amount' ? (f.ageDays != null && f.ageDays > 90 ? '' : 'good') : pay.kind === 'unpaid' ? 'bad' : 'warn';
  const paySub = pay.source ? `from ${pay.source}` : 'nothing on the page states pay';

  const dl = f.deadline;
  const dlValue = dl ? dl.date : '—';
  const dlClass = dl ? (dl.passed ? 'bad' : 'good') : '';
  const dlSub = dl ? (dl.passed ? `passed · ${dl.raw}` : `apply-by · ${dl.raw}`) : 'no apply-by date shown';

  return `
    <div class="fact ${ageClass}">
      <div class="k">Age of posting</div>
      <div class="v">${esc(ageValue)}</div>
      <div class="s">${esc(ageSub)}</div>
    </div>
    <div class="fact ${accClass}">
      <div class="k">Still accepting</div>
      <div class="v">${esc(accValue)}</div>
      <div class="s">${esc(acc.evidence || '')}</div>
    </div>
    <div class="fact ${payClass}">
      <div class="k">Pay</div>
      <div class="v">${esc(payValue)}</div>
      <div class="s">${esc(paySub)}</div>
    </div>
    <div class="fact ${dlClass}">
      <div class="k">Apply by</div>
      <div class="v">${esc(dlValue)}</div>
      <div class="s">${esc(dlSub)}</div>
    </div>`;
}

function flagsBlock(flags) {
  if (!flags || !flags.length) return '';
  return `<div class="flags">${flags
    .map(
      (f) => `<div class="flag ${f.severity}">
        <span class="dot">${f.severity === 'blocker' ? '■' : f.severity === 'warning' ? '▲' : '·'}</span>
        <span class="lab">${esc(f.label)}</span>
        <span class="det">${esc(f.detail)}</span>
      </div>`
    )
    .join('')}</div>`;
}

function checksBlock(checks) {
  if (!checks || !checks.length) return '';
  return `<div class="checks">
    <div class="checks-head">what was actually checked</div>
    ${checks
      .map(
        (c) => `<div class="check-row ${c.status}">
          <span class="st">${CHECK_GLYPH[c.status] || '○'}</span>
          <span class="nm">${esc(c.name)}</span>
          <span class="dt">${esc(c.detail || '')}</span>
        </div>`
      )
      .join('')}
  </div>`;
}

function render(r) {
  const f = r.facts || {};
  const cls = VERDICT_CLASS[r.verdict] || 'v-unverifiable';
  const postingBits = [];
  if (f.title) postingBits.push(`<strong>${esc(f.title)}</strong>`);
  if (f.company) postingBits.push(esc(f.company));
  if (f.extras && f.extras.location) postingBits.push(esc(f.extras.location));

  const http = f.http || {};
  const redirectNote =
    http.redirects && http.redirects.length
      ? ` · ${http.redirects.length} redirect(s) → ${esc(http.finalUrl)}`
      : '';

  $('#result').innerHTML = `
    <div class="result-top">
      <div class="stamp-cell ${cls}">
        <div class="pp-stamp">${esc(r.verdict)}<small>${r.verdict === 'SKIP' ? 'do not apply' : r.verdict === 'APPLY' ? 'worth your time' : r.verdict === 'CAUTION' ? 'read the flags' : 'not readable'}</small></div>
        <div class="score">
          <div class="score-bar"><div class="score-fill" style="width:${r.score}%"></div></div>
          <div class="score-label">posting health ${r.score}/100</div>
        </div>
      </div>
      <div class="headline-cell">
        <h2 class="headline">${esc(r.headline)}</h2>
        <div class="posting-line">
          <span class="platform-tag">${esc(r.platform || 'link')}</span>
          ${postingBits.join(' <span>·</span> ')}
        </div>
      </div>
    </div>
    ${f.pay ? `<div class="facts">${factTiles(f)}</div>` : ''}
    ${flagsBlock(r.flags)}
    ${checksBlock(r.checks)}
    <div class="evidence">
      <b>link checked</b> ${esc(r.url)}<br />
      <b>landed on</b> ${esc(r.finalUrl || r.url)} · HTTP ${esc(http.status ?? '—')} · ${esc(http.ms ?? 0)}ms${redirectNote}<br />
      <b>checked at</b> ${esc(new Date(r.checkedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }))} IST · engine ${esc(r.engine)}${f.captured ? ' · read from a saved copy of the page' : ''}
    </div>`;
  $('#result').classList.remove('hidden');
  $('#result').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function runCheck(url) {
  const result = $('#result');
  result.innerHTML = `<div class="loading"><span class="spinner"></span> reading the page, then the board's own record for it…</div>`;
  result.classList.remove('hidden');
  const btn = $('#check-btn');
  btn.disabled = true;
  btn.textContent = '…';
  try {
    const res = await fetch(`/api/check?url=${encodeURIComponent(url)}`);
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    render(data);
    loadRecent();
  } catch (err) {
    result.innerHTML = `<div class="loading">could not check that link: ${esc(err.message)}</div>`;
  } finally {
    btn.disabled = false;
    btn.textContent = 'CHECK';
  }
}

async function loadRecent() {
  try {
    const res = await fetch('/api/recent');
    const payload = await res.json();
    const rows = payload.rows || [];
    const box = $('#recent-list');
    const label = document.querySelector('.recent-head .dim');
    if (label && payload.mode === 'memory') {
      label.textContent = 'checks run since this instance started (a deploy keeps no history)';
    }
    if (!rows.length) {
      box.innerHTML = '<div class="recent-empty">nothing checked yet. paste a link above.</div>';
      return;
    }
    box.innerHTML = rows
      .map(
        (r) => `<div class="recent-row" data-url="${esc(r.url)}">
          <span class="v ${esc(r.verdict)}">${esc(r.verdict)}</span>
          <span class="h">${esc(r.headline)}</span>
          <span class="mono dim">${esc(r.platform || '')}</span>
          <span class="t">${esc(timeAgo(r.checkedAt))}</span>
        </div>`
      )
      .join('');
  } catch {
    /* recent list is a convenience, not the tool */
  }
}

$('#check-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const url = $('#url-input').value.trim();
  if (url) runCheck(url);
});

$('#samples').addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  $('#url-input').value = chip.dataset.url;
  runCheck(chip.dataset.url);
});

$('#recent-list').addEventListener('click', (e) => {
  const row = e.target.closest('.recent-row');
  if (!row) return;
  $('#url-input').value = row.dataset.url;
  runCheck(row.dataset.url);
});

$('#batch-toggle').addEventListener('click', () => {
  $('#batch').classList.toggle('hidden');
});
$('#batch-close').addEventListener('click', () => $('#batch').classList.add('hidden'));

$('#batch-run').addEventListener('click', async () => {
  const urls = $('#batch-input')
    .value.split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20);
  if (!urls.length) return;
  const out = $('#batch-out');
  out.innerHTML = `<div class="loading" style="margin-top:12px"><span class="spinner"></span> checking ${urls.length} links…</div>`;
  const res = await fetch('/api/check', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ urls }),
  });
  const rows = await res.json();
  out.innerHTML = `<table class="batch-table">
    <thead><tr><th>verdict</th><th>age</th><th>pay</th><th>posting</th><th>link</th></tr></thead>
    <tbody>${rows
      .map(
        (r) => `<tr>
          <td class="v ${esc(r.verdict)}">${esc(r.verdict)}</td>
          <td>${r.facts && r.facts.ageDays != null ? r.facts.ageDays + 'd' : '—'}</td>
          <td>${esc(
            r.facts && r.facts.pay
              ? r.facts.pay.kind === 'amount'
                ? r.facts.pay.amount
                : r.facts.pay.kind === 'unpaid'
                ? 'Unpaid'
                : r.facts.pay.kind === 'not_disclosed'
                ? 'Not disclosed'
                : '—'
              : '—'
          )}</td>
          <td>${esc(r.headline)}</td>
          <td class="u">${esc(r.url)}</td>
        </tr>`
      )
      .join('')}</tbody></table>`;
  loadRecent();
});

if (window.__STATIC_RESULT__) {
  // static snapshot mode: the page is a saved verdict, nothing to fetch
  render(window.__STATIC_RESULT__);
  document.querySelector('.probe').style.display = 'none';
  document.querySelector('.samples').style.display = 'none';
  document.querySelector('.recent').style.display = 'none';
} else {
  loadRecent();
}

// ?url=... runs a check on load, so a result can be linked to directly
const bootUrl = window.__STATIC_RESULT__ ? null : new URLSearchParams(location.search).get('url');
if (bootUrl) {
  $('#url-input').value = bootUrl;
  runCheck(bootUrl);
}
