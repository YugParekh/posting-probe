const $ = (s) => document.querySelector(s);
const state = { role: 'all', q: '', days: '14', pay: 'paid', dead: true };

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function ageText(it) {
  if (it.ageDays == null) return 'date unknown';
  if (it.ageDays === 0) return 'today';
  if (it.ageDays === 1) return '1 day';
  return `${it.ageDays} days`;
}

function row(it) {
  const chips = (it.chips || [])
    .map((c) => `<span class="fchip ${esc(c.k)}">${esc(c.label)}</span>`)
    .join('');
  return `<article class="feed-row" data-url="${esc(it.url)}">
    <div class="fr-main">
      <a class="fr-title" href="/check/?url=${encodeURIComponent(it.url)}" title="run the full check on this posting">${esc(it.title)}</a>
      <div class="fr-sub">
        <span>${esc(it.company || 'company not stated')}</span>
        ${it.location ? `<span class="dot">·</span><span>${esc(it.location)}</span>` : ''}
        ${it.ageDays == null || it.ageDays > 7 ? `<span class="dot">·</span><span class="pp-mono">${esc(ageText(it))}</span>` : ''}
      </div>
    </div>
    <div class="fr-chips">${chips}</div>
    <div class="fr-score" title="score from the board record alone">
      <div class="fr-bar"><span style="width:${it.score}%"></span></div>
      <span class="pp-mono">${it.score}</span>
    </div>
    <a class="fr-check" href="/check/?url=${encodeURIComponent(it.url)}">CHECK →</a>
  </article>`;
}

function meta(d) {
  const bits = [];
  bits.push(`<strong>${d.shown}</strong> posting${d.shown === 1 ? '' : 's'}`);
  if (d.total > d.shown) bits.push(`${d.total} matched, showing ${d.shown}`);
  const f = d.filters;
  if (f.pay === 'paid') bits.push('paid only');
  if (f.days) bits.push(`posted within ${f.days} days`);
  if (f.hideDead) bits.push('dead hidden');
  let html = `<span class="pp-mono dim">${bits.join(' · ')}</span>`;
  if (d.hiddenForPay > 0) {
    html += ` <button class="ghost inline" id="show-unpaid">${d.hiddenForPay} more from company boards don't state pay — show them</button>`;
  }
  if (d.failures && d.failures.length) {
    html += `<div class="pp-mono dim small-note">could not read: ${esc(d.failures.join('; '))}</div>`;
  }
  $('#meta').innerHTML = html;
  const btn = $('#show-unpaid');
  if (btn) {
    btn.addEventListener('click', () => {
      state.pay = 'nounpaid';
      $('#pay').value = 'nounpaid';
      load();
    });
  }
}

async function load() {
  const feed = $('#feed');
  feed.innerHTML = `<div class="loading"><span class="spinner"></span> reading the boards' own listing records…</div>`;
  const qs = new URLSearchParams({
    role: state.role,
    q: state.q,
    days: state.days,
    pay: state.pay,
    dead: state.dead ? '1' : '0',
    limit: '60',
  });
  try {
    const res = await fetch(`/api/feed?${qs}`);
    const d = await res.json();
    if (d.error) throw new Error(d.error);
    meta(d);
    if (!d.items.length) {
      feed.innerHTML = `<div class="feed-empty">
        <p><strong>Nothing passes those filters right now.</strong></p>
        <p class="dim">That is a real answer, not an error: the boards are being read live. Try a wider window, another role, or "exclude unpaid" to include postings that do not state pay.</p>
      </div>`;
      return;
    }
    feed.innerHTML = d.items.map(row).join('');
  } catch (err) {
    feed.innerHTML = `<div class="feed-empty"><p><strong>Could not read the boards.</strong></p><p class="dim">${esc(err.message)}</p></div>`;
  }
}

$('#feed-form').addEventListener('submit', (e) => {
  e.preventDefault();
  state.q = $('#q').value.trim();
  load();
});

$('#roles').addEventListener('click', (e) => {
  const b = e.target.closest('.role');
  if (!b) return;
  document.querySelectorAll('.role').forEach((x) => x.classList.remove('active'));
  b.classList.add('active');
  state.role = b.dataset.role;
  load();
});

$('#days').addEventListener('change', (e) => {
  state.days = e.target.value;
  load();
});
$('#pay').addEventListener('change', (e) => {
  state.pay = e.target.value;
  load();
});
$('#dead').addEventListener('change', (e) => {
  state.dead = e.target.checked;
  load();
});

load();
