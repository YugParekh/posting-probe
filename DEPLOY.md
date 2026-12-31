# Deploy

One Vercel project, one link. The audit is static at `/`, the browse feed at `/feed/`
and the checker at `/check/`, all talking to four small functions: `/api/feed`,
`/api/check`, `/api/recent`, `/api/health`.

Everything below is copy-paste. Nothing here has been run yet — no account was
created and nothing was pushed.

## 1. Put it on GitHub

From the repo root (`stillhiring/`):

```bash
git init
git add -A
git commit -m "Posting Probe: audit + checker"
git branch -M main
git remote add origin https://github.com/<your-username>/posting-probe.git
git push -u origin main
```

Create the empty repo first at <https://github.com/new> — name it `posting-probe`,
private or public, no README, no .gitignore, no licence (this repo already has
files).

If you would rather not use a terminal, GitHub's web uploader works too: create the
empty repo, then "uploading an existing file" and drag the contents of `stillhiring/`
in, keeping the folder structure (`public/`, `api/`, `src/`, and the files at the
root).

## 2. Import it on Vercel

1. Go to <https://vercel.com/new>.
2. Sign in with GitHub if you have not already, and authorise Vercel to see the repo.
3. Find `posting-probe` in the list and click **Import**.
4. On the configure screen:
   - **Framework Preset**: `Other`
   - **Root Directory**: `./` (leave as is)
   - **Build Command**: leave empty (there is nothing to build; the audit's bundle
     is already in `public/assets/`)
   - **Output Directory**: `public`
   - **Environment Variables**: none needed
5. Click **Deploy**. The first build takes about 30 seconds.

You get a URL like `https://posting-probe.vercel.app`. `/` is the audit,
`/check/` is the checker.

`vercel.json` in the repo already sets the output directory, the function timeouts
(30s for the check, 10s for recent) and long-lived caching for `/assets/`, so the
dashboard's bundle is served straight from the edge.

## 3. Check it worked

Open these three in order:

- `https://<your-app>.vercel.app/` — the audit dashboard, dark, with the charts.
- `https://<your-app>.vercel.app/feed/` — the browse feed, with live listings.
- `https://<your-app>.vercel.app/check/` — the checker, light, with the paste box.
- `https://<your-app>.vercel.app/api/health` — should return
  `{"ok":true,"engine":"1.2.0","storage":"memory","batchMax":5}`.

Then paste a real link into the checker. A live Internshala posting should come back
`APPLY` or `CAUTION` in a couple of seconds.

## What is different on Vercel, and why it is fine

- **No disk.** `src/store.mjs` detects the serverless runtime and keeps recent checks
  in memory for that instance instead of writing files. The page says so. Nothing
  else in the app reads or writes the filesystem at runtime.
- **Timeouts.** Each check gets 9 seconds on a deploy (`CHECK_TIMEOUT_MS`) instead of
  20, and a batch is capped at 5 links (`BATCH_MAX`) instead of 20, so a request
  cannot outlive the function. Both are environment variables if you want to change
  them.
- **Cold starts.** Nothing is cached between requests except the in-memory recent
  list, so a cold instance is a fresh instance. The first check after a cold start
  takes the same second as any other.
- **Blocked sites.** If a site refuses the fetch, the checker returns a
  `UNVERIFIABLE` card with the reason (`the site answered HTTP 429`,
  `the page arrived as a 39 KB empty shell that builds itself with JavaScript`)
  rather than a guess or a 500.

## If it does not work

- **`/` shows "not found"** — the Output Directory did not take. In
  Project → Settings → Build & Deployment, set **Output Directory** to `public`
  and redeploy.
- **`/check/` loads but the verdict never appears** — open `/api/health`. If that
  404s, the functions were not detected: confirm `api/check.js` and `api/recent.js`
  are at the repo root (not inside `public/`) and redeploy.
- **A check returns `UNVERIFIABLE` for everything** — the deploy cannot reach the
  site, or the site blocks datacenter IPs (LinkedIn, sometimes Naukri). That is the
  honest answer, not a bug; it works from a normal connection.

## Alternative: Render, if you would rather run the server as-is

The repo also runs as one plain Node process with no build step, which is what
`server.mjs` does locally. On Render:

- **New** → **Web Service** → connect the same GitHub repo.
- **Runtime**: `Node`
- **Build Command**: `npm install`
- **Start Command**: `node server.mjs`
- **Instance type**: `Free`
- **Environment variables**: `NODE_VERSION=20` (optional; anything 20+ works)

Render sets `PORT` for you and `server.mjs` reads it. On the free instance the app
sleeps after 15 minutes idle and the first request afterwards takes ~30 seconds to
wake; after that it is fast. Free instances also have an ephemeral disk, so recent
checks reset on each deploy — the same behaviour as Vercel, and the page says so.

**Which to pick:** Vercel, because the audit is a static bundle that belongs on a CDN
and the checker is two functions; that is the cheapest and fastest shape for this
app. Render is the fallback if you want one long-lived process (for example to keep
recent checks in a file, or to raise the timeouts well past 30 seconds).
