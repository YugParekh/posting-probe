# Posting Probe

Two things in one app, because they are the same question at two scales.

**The audit** (at `/`) measures the problem across 1,214 Indian internship and
entry-level postings: how much of what a student is served is already old, and how
the date label hides it.

**The checker** (at `/check/`) answers it for the one link in front of you: paste a
posting, get a verdict in about a second — real age, whether it is still open,
whether it pays, and the red flags.

**Browse** (at `/feed/`) is for arriving without a link: live internship listings
pulled from the boards themselves, filtered to recent, paid, still-listed roles, each
row one tap from the full check.

One repo, one deploy, one link.

---

## The finding

| | |
| --- | --- |
| **31.3%** of the 732 postings Naukri served were created **more than 90 days ago** | 14.3% more than a year, 5.5% more than two years |
| **"Posted: 3+ weeks ago"** is the oldest label Naukri ever displays | six postings created in 2023–24 all show it, and all still take applications |
| **57.9%** of Naukri's internship listings are marked **Unpaid** | only 29.6% name a stipend amount |
| **97.3%** of Internshala's internship listings name a stipend amount | same job type, same afternoon, 1% unpaid |
| **2.5%** of 472 company apply links were unreachable | the decay is not broken links, it is volume that never leaves |

A candidate deciding where to spend an evening applying cannot tell a live posting
from a two-year-old one, because the only date signal on the page stops counting at
three weeks.

## The tool

Paste a link at `/check/`. You get one of four verdicts, with the evidence behind it:

| verdict | meaning |
| --- | --- |
| `APPLY` | live, accepting, nothing in the way |
| `CAUTION` | live, but something a student should see first: very old, unpaid, pay unstated, a personal mailbox, an age label that hides the real date |
| `SKIP` | dead: 404, a redirect to a listing page, "applications closed", apply-by date passed, removed from the board |
| `UNVERIFIABLE` | the page could not be read (bot wall, JavaScript-only shell, network failure). No guess is made. |

Where the facts come from, in priority order — never the label alone:

1. **The board's own record**: Greenhouse `first_published`, Lever `createdAt`,
   Ashby `publishedAt`.
2. **Structured data on the page**: JSON-LD `JobPosting` — `datePosted`,
   `validThrough`, `baseSalary`, `directApply`, `hiringOrganization`.
3. **The posting's own id**: an Internshala id ends in a Unix timestamp
   (`…1798443497` → 28 Dec 2026); a Naukri id starts with the posting date as DDMMYY
   (`…-041124501728` → 4 Nov 2024). Both were checked against postings whose own
   labels were still precise before being used.
4. **The page itself**: the posted label, apply-by date, stipend block, closed
   banner, apply control, contact addresses, applicant count.

When sources disagree the earliest wins and the disagreement is printed as a flag. A
posting cannot be younger than its own record.

### Worked example

An Internshala page, checked live: it still carries an **"Actively hiring"** badge and
says **"Posted 3 weeks ago"**. Its own id encodes **13 Jun 2023**, and its apply-by date
was **27 Jun' 23**. The tool returns `SKIP`, states all four facts, and flags that the
label understates the age by 1,275 days.

A Naukri posting from **9 Jul 2019** — seven and a half years old — displays
**"Posted: 3+ weeks ago"**. Same story, same verdict path.

## Browse

`/feed/` reads the boards' own listing records on every request — no scraping of card
text for dates, no stored snapshot:

| source | what is read | the date it gives |
| --- | --- | --- |
| Internshala | listing pages, keyword search, all roles | the posting id encodes the posting date |
| Greenhouse | Stripe, Databricks, Figma, Airbnb, Groww boards, filtered to intern titles | `first_published` |
| Ashby | Ramp, Notion, OpenAI boards, filtered to intern titles | `publishedAt` |

Each row is scored from the record alone — freshness, whether pay is stated, whether
the title is an internship, and whether the source is the company's own board. Sorting
is that score, then age. **No posting is deep-checked in the feed**: that is fifty
fetches for one screen. The full check runs when a row is opened, and it opens the
same verdict card the checker produces.

Filters, strict by default: paid only, posted within 14 days, dead hidden. Pay is the
honest sticking point — only Internshala states a stipend on the listing, and company
boards usually do not, so with "paid only" on those rows are **counted and hidden, not
guessed at**: the count sits above the list and one click brings them back.

Not in the feed, and why: Naukri (pages arrive as a JavaScript shell, postings load
afterwards), LinkedIn (HTTP 429 to a plain request), Wellfound (internship search needs
a login). None are approximated.

## Method

- **Naukri**: `internship-jobs` and `fresher-jobs` result pages 1–24, 30, 35, 40, 45,
  50 (20 cards/page), 732 postings, signed out. Each card matched to the board's own
  job record for `createdDate`, pay label, mode and apply target.
- **Internshala**: `/internships/` pages 1–12, 482 postings, signed out; every detail
  page fetched and checked.
- **Company apply links**: every crawled Naukri posting's external URL, 472 direct
  requests with HTTP status recorded.
- Age is the board's own `createdDate` measured against the capture time
  (2026-12-31 15:30 IST).
- Liveness: *live* = page resolved and an apply action was present; *dead* = 404/410/
  5xx, DNS or TLS failure; *blocked* = 401/403/429 or a bot wall, counted separately
  and never as dead.

The checker uses the same rules on a single link, live, at the moment you paste it.

## Limits, stated plainly

- **The audit is one afternoon, one country, two boards.** A snapshot, not a trend.
- **`createdDate` is when a posting was created.** It is not proof an employer is
  reading applications today. "Live" is not "hiring".
- **Wellfound** renders signed out, but no internship-specific result set was
  reachable without its logged-in search, so the audit excludes it rather than
  approximating it.
- **Naukri cannot be checked by fetch.** Its pages arrive as a ~39 KB JavaScript
  shell and the posting is loaded afterwards, so no plain request can read one. The
  checker returns `UNVERIFIABLE` for Naukri links, still reports the date the link's
  own id carries, and supports checking a page you saved yourself
  (`node cli.mjs --capture-text page.txt <url>`). The two Naukri verdicts in the test
  set were produced that way, from pages read in a real browser.
- **LinkedIn** answers HTTP 429 to a plain request; the checker says so instead of
  guessing.
- **Wellfound** rewrites the posted date when a role is bumped, so the checker labels
  its date as "last bumped", not "first posted".
- **No scam detection.** A personal mailbox is a signal, not proof.
- Nothing here logs in, applies, or writes to any site. The checker only reads.

## Run it

```bash
node server.mjs          # http://localhost:4173  → audit at /, checker at /check/
node cli.mjs <url> ...   # same engine in the terminal
```

Node 20+, no dependencies for the app itself. (`puppeteer-core` is a dev dependency
used only by the screenshot script.)

Deploy: see **[DEPLOY.md](DEPLOY.md)**.

## Repo

```
public/index.html        the audit page: the shell around the built dashboard
public/assets/           the audit's built Vite bundle (unchanged)
public/check/            the checker page
public/feed/             the browse feed
public/style.css         the frame both pages share
server.mjs               local server: static + JSON API
api/check.js             the same API as a serverless function
api/feed.js
api/health.js
api/recent.js
src/check.mjs            the pipeline: fetch → read → cross-check → judge
src/extract.mjs          JSON-LD, labels, dates, pay, closed banners, contacts
src/platforms.mjs        platform detection, board APIs, id-encoded dates
src/verdict.mjs          flags and the verdict
src/feed.mjs             the browse feed: sources, scoring, filters
src/api.mjs              shared request handlers
src/store.mjs            disk on a laptop, per-instance memory on serverless
cli.mjs                  terminal front end
audit/                   the audit's source, data and raw captures (see audit/README.md)
data/checks/             one JSON per check, with every fact and evidence string
evidence/                test set, results table, screenshots
```

The audit's own README — method, capture detail, how to re-run the collectors — is
at [`audit/README.md`](audit/README.md). Its dataset is `audit/data/audit.json` and
its raw captures are in `audit/_raw/`.
