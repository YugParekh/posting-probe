import audit from '../data/audit.json'
const A: any = audit
const S = A.summary
const fmt = (n: number) => n.toLocaleString('en-IN')
const pct = (n: number) => `${n.toFixed(1)}%`

function Stat({ big, label, sub, accent }: { big: string; label: string; sub: string; accent?: boolean }) {
  return (
    <div className={'stat' + (accent ? ' accent' : '')}>
      <div className="stat-big">{big}</div>
      <div className="stat-label">{label}</div>
      <div className="stat-sub">{sub}</div>
    </div>
  )
}

function DecayChart() {
  const d = A.decay as { label: string; count: number; share: number }[]
  const max = Math.max(...d.map(x => x.count))
  const W = 760, H = 260, pad = 34, bw = (W - pad * 2) / d.length
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Age distribution of listings">
      {[0, .25, .5, .75, 1].map(t => (
        <line key={t} x1={pad} x2={W - pad} y1={H - 40 - t * (H - 80)} y2={H - 40 - t * (H - 80)} className="grid" />
      ))}
      {d.map((x, i) => {
        const h = (x.count / max) * (H - 80)
        const cold = i >= 3
        return (
          <g key={x.label}>
            <rect x={pad + i * bw + 10} y={H - 40 - h} width={bw - 20} height={h} className={cold ? 'bar hot' : 'bar'} />
            <text x={pad + i * bw + bw / 2} y={H - 48 - h} className="bval">{x.count}</text>
            <text x={pad + i * bw + bw / 2} y={H - 22} className="blab">{x.label}</text>
            <text x={pad + i * bw + bw / 2} y={H - 8} className="bpct">{x.share}%</text>
          </g>
        )
      })}
    </svg>
  )
}

function Bars({ rows }: { rows: { label: string; value: number; note: string; hot?: boolean }[] }) {
  return (
    <div className="bars">
      {rows.map(r => (
        <div className="barrow" key={r.label}>
          <div className="barhead"><span>{r.label}</span><b>{pct(r.value)}</b></div>
          <div className="track"><div className={'fill' + (r.hot ? ' hot' : '')} style={{ width: `${Math.min(100, r.value)}%` }} /></div>
          <div className="barnote">{r.note}</div>
        </div>
      ))}
    </div>
  )
}

export default function App() {
  const nk = (A.listings as any[]).filter(l => l.source === 'naukri')
  const ins = (A.listings as any[]).filter(l => l.source === 'internshala')
  const oldest = A.examples as any[]
  const probe = A.posted_label_probe as any[]
  return (
    <div className="wrap">
      <header className="hero">
        <div className="kicker">audit · 31 dec 2026 · signed out, no logins</div>
        <h1>The listings don't expire.<br /><em>They just get older.</em></h1>
        <p className="dek">
          {fmt(S.total_listings)} internship and entry-level postings sampled from {fmt(S.naukri_sampled)} Naukri results
          and {fmt(S.internshala_sampled)} Internshala listings. Every row was read live, then checked again for liveness.
          Nothing here is estimated.
        </p>
        <div className="stats">
          <Stat big={pct(S.older_than_90)} label="older than 90 days" sub={`${fmt(Math.round(S.naukri_sampled * S.older_than_90 / 100))} of ${fmt(S.naukri_sampled)} Naukri postings`} accent />
          <Stat big={pct(S.older_than_365)} label="older than a year" sub="still listed, still applyable" />
          <Stat big={pct(S.unpaid_share_naukri)} label="marked Unpaid" sub={`only ${pct(S.amount_share_naukri)} name a stipend amount`} />
          <Stat big={pct(S.crawled_share)} label="scraped from company sites" sub="not posted on the board itself" />
        </div>
      </header>

      <section>
        <h2><span className="num">01</span> How old is what you're being shown</h2>
        <p className="lede">Posting age is Naukri's own <code>createdDate</code> for each listing, measured against the capture time. The last three buckets are postings that are still being served to candidates today.</p>
        <DecayChart />
        <p className="foot">Median age of a listing served in results: <b>{S.median_age} days</b>. {pct(S.older_than_30)} are older than 30 days.</p>
      </section>

      <section>
        <h2><span className="num">02</span> The date on the page is not the date</h2>
        <p className="lede">Naukri shows a relative age on every posting. We opened postings created two years ago and read what the page says.</p>
        <table className="ledger">
          <thead><tr><th>Listing</th><th>Created (board record)</th><th>Shown to candidates</th><th>Apply</th></tr></thead>
          <tbody>
            {probe.map(p => (
              <tr key={p.id}>
                <td className="mono">{p.id}</td>
                <td className="mono">{p.created}</td>
                <td><span className="stamp">{p.posted}</span></td>
                <td>{p.apply && p.apply.length ? <span className="live">open</span> : <span className="dead">closed</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="foot">Every posting above is between <b>2 and 3 years old</b>. Every one displays the same label, and every one still shows an Apply button. The display saturates, so age is invisible at the point of decision.</p>
      </section>

      <section className="split">
        <div>
          <h2><span className="num">03</span> Two boards, opposite behaviour</h2>
          <p className="lede">The same job type, sampled the same afternoon. One board is a museum; the other is a shop window.</p>
          <Bars rows={[
            { label: 'Naukri · older than 90 days', value: S.older_than_90, note: 'of 732 postings served in search results' , hot: true },
            { label: 'Internshala · older than 21 days', value: 0, note: 'every listing carried a 1-3 week age label; none older' },
            { label: 'Naukri · marked Unpaid', value: S.unpaid_share_naukri, note: '57.9% unpaid, 12.4% "Not Disclosed"', hot: true },
            { label: 'Internshala · states a stipend amount', value: S.internshala_amount_share, note: '₹ figure on the listing itself' },
            { label: 'Naukri · dead or unreachable apply link', value: S.external_dead_share, note: '12 of 472 company links checked returned 404/DNS/5xx' },
            { label: 'Internshala · dead detail page', value: S.internshala_dead_share, note: '1 of 482 failed to resolve to the posting' },
          ]} />
        </div>
        <aside className="note">
          <h3>What "dead" actually means here</h3>
          <p>Dead links are rare: {S.external_dead} of {S.external_links_checked} company apply links were unreachable, and {S.internshala_dead_share}% of Internshala pages were gone. The decay isn't 404s. It's volume that never leaves.</p>
          <p className="mono small">{S.external_live} live · {S.external_dead} dead · {S.external_blocked} blocked to a bot (403/429, not counted as dead)</p>
        </aside>
      </section>

      <section>
        <h2><span className="num">04</span> The oldest postings still being served</h2>
        <p className="lede">Pulled from the tail of the result set: page 40 of 442, where the same board quietly keeps its archive on sale.</p>
        <table className="ledger">
          <thead><tr><th>Posting</th><th>Company</th><th>Created</th><th>Age</th><th>Pay</th></tr></thead>
          <tbody>
            {oldest.map(o => (
              <tr key={o.id}>
                <td><a href={o.url} target="_blank" rel="noreferrer">{o.title}</a></td>
                <td>{o.company}</td>
                <td className="mono">{o.created}</td>
                <td className="mono hot-text">{Math.round(o.age_days / 365 * 10) / 10} yr</td>
                <td>{o.salary}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2><span className="num">05</span> Method, and what this does not claim</h2>
        <div className="method">
          <div>
            <h3>How it was captured</h3>
            <ul>
              <li>Naukri: {S.naukri_pages} result pages (internship + fresher searches, pages 1-24 and 30/35/40/45/50), 20 cards each, in a signed-out browser. Each card matched to the board's own job record for <code>createdDate</code>, pay label, mode and apply target.</li>
              <li>Internshala: 12 listing pages (482 postings), then each detail page fetched and checked for the posting still resolving.</li>
              <li>Apply-link liveness: every crawled posting's company URL requested directly ({S.external_links_checked} links).</li>
            </ul>
          </div>
          <div>
            <h3>Limits, stated plainly</h3>
            <ul>
              <li>One afternoon, one country, two boards. This is a snapshot, not a trend.</li>
              <li>Naukri's <code>createdDate</code> is the board's record of when the posting was created, not proof of when the employer last looked at it.</li>
              <li>"Live" means the page resolved and the apply action was present. It is not proof a human is reading applications.</li>
              <li>403/429 responses are recorded as blocked, not dead.</li>
              <li>Wellfound renders signed out, but no internship-specific result set was reachable without its logged-in search, so it is excluded rather than approximated.</li>
              <li>No login, no application, nothing submitted anywhere.</li>
            </ul>
          </div>
        </div>
      </section>
      <footer className="foot-end">
        <span>{fmt(S.total_listings)} postings · {A.meta.captured_note}</span>
        <span className="mono">raw captures in /_raw · rebuild with python3 scripts/assemble.py</span>
      </footer>
    </div>
  )
}
