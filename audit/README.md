# The listings don't expire. They just get older.

An audit of **1,214 Indian internship and entry-level job postings**, captured signed out on 31 Dec 2026, asking one question: is what you are being shown actually current?

**The finding, in ten seconds:**

| | |
| --- | --- |
| **31.3%** of the 732 postings Naukri served were created **more than 90 days ago** | 14.3% more than a year, 5.5% more than two years |
| **"Posted: 3+ weeks ago"** is the oldest label Naukri ever displays | six postings created in 2023–24 all show it, and all still take applications |
| **57.9%** of Naukri's internship listings are marked **Unpaid** | only 29.6% name a stipend amount |
| **97.3%** of Internshala's internship listings name a stipend amount | same job type, same afternoon, 1% unpaid |

The dashboard shows all four, with the raw rows behind them. The built site is in **`dist/`** — that folder is the deployable static root and can be dropped into any app or static host as-is.

![Dashboard](public/evidence/dashboard-hero.png)

## Why it matters

A candidate deciding where to spend an evening applying cannot tell a live posting from a two-year-old one, because the only date signal on the page stops counting at three weeks. The decay is not broken links — only 2.5% of 472 company apply links were unreachable, and 1 of 482 Internshala pages. The decay is volume that never leaves.

## What was captured

| Source | Surface | n | Method |
| --- | --- | --- | --- |
| Naukri | `internship-jobs` + `fresher-jobs` result pages 1–24, 30, 35, 40, 45, 50 (20 cards/page) | 732 | signed-out browser; each card matched to the board's own job record for `createdDate`, pay label, `mode` and apply target |
| Internshala | `/internships/` pages 1–12 | 482 | signed-out HTML; every detail page fetched and checked |
| Company apply links | every crawled Naukri posting's external URL | 472 | direct request, HTTP status recorded |

Age is the board's own `createdDate` for the posting, measured against the capture time (2026-12-31 15:30 IST).

**Liveness definitions**
- *live* — page resolved (2xx/3xx) and the apply action was present
- *dead* — 404/410/5xx, DNS or TLS failure
- *blocked* — 401/403/429, a bot wall answering. Counted separately, never as dead

## Limits, stated plainly

- One afternoon, one country, two boards. This is a snapshot, not a trend.
- `createdDate` is the board's record of when a posting was created. It is not proof that an employer is reading applications today.
- "Live" is not "hiring". Nothing here measures response rates.
- Wellfound renders signed out, but no internship-specific result set was reachable without its logged-in search, so it is excluded rather than approximated.
- No login, no application, nothing submitted anywhere.

## Run it

```bash
npm install
npm run dev          # local dev server
npm run build        # static build into dist/
```

`npm run build` writes `dist/`. Everything inside it is relative-pathed, so the folder can be served from any path (root, a subfolder, or inside another app) without changes. `dist/index.html` is the entry point; `dist/404.html` is a copy for static hosts that need one.

## Repo

```
data/audit.json                 the dataset the dashboard reads (1,214 rows)
scripts/assemble.py             rebuilds data/audit.json from _raw/
_raw/                           every capture, verbatim
  naukri_details.json           732 per-posting records: createdDate, mode, pay, apply target, counts
  naukri_cards.json             732 result-page cards as read
  naukri_external_checks.json   472 company-link liveness checks
  internshala/detail_checks.json  482 detail-page checks
  posted_probe.jsonl            the six old postings re-opened to read their displayed date
collect_internshala.py          Internshala collector
check_internshala.py            Internshala liveness pass
check_external.py               company-link liveness pass
src/                            dashboard: Vite + React + TS, hand-built SVG, no chart library
public/evidence/                dashboard screenshots
dist/                           the built static site (deployable root)
demo.mp4                        walkthrough
```

## Extending it

`_raw/naukri_details.json` is a flat array: `id, c (createdDate), m (mode: jp = posted on the board, crawled = pulled from a company site), sal, ac (applicants), vc (views), vac (vacancies), jt, ar (applyRedirectUrl), t (title), co (company), loc`.
Re-running the same collector a month later turns this snapshot into a longitudinal read: how many of these 732 IDs are still being served, and at what age.
