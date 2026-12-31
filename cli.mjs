#!/usr/bin/env node
// cli.mjs — check one or more links from the terminal.
//   node cli.mjs <url> [<url> ...] [--json] [--save]

import fs from 'node:fs';
import path from 'node:path';
import { check } from './src/check.mjs';

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));

// --capture-text <file>: judge a page you saved yourself, for sites that will
// not serve the posting to a plain request.
let captureText = null;
const capIdx = args.indexOf('--capture-text');
if (capIdx >= 0) {
  const file = args[capIdx + 1];
  if (!file) {
    console.error('--capture-text needs a file path');
    process.exit(1);
  }
  captureText = fs.readFileSync(file, 'utf8');
  args.splice(capIdx, 2);
}

const urls = args.filter((a) => !a.startsWith('--'));

if (!urls.length) {
  console.error('usage: node cli.mjs <url> [<url> ...] [--capture-text FILE] [--json] [--save]');
  process.exit(1);
}

const GREEN = '\x1b[32m', RED = '\x1b[31m', YELLOW = '\x1b[33m', DIM = '\x1b[2m', BOLD = '\x1b[1m', OFF = '\x1b[0m';
const color = { APPLY: GREEN, CAUTION: YELLOW, SKIP: RED, UNVERIFIABLE: DIM };

const results = [];
for (const url of urls) {
  process.stderr.write(`${DIM}checking ${url}${OFF}\n`);
  const r = await check(url, captureText != null ? { captureText } : {});
  results.push(r);
  if (flags.has('--json')) continue;

  console.log('');
  console.log(`${BOLD}${color[r.verdict] || ''}${r.verdict}${OFF}  ${r.headline}`);
  console.log(`${DIM}${r.url}${OFF}`);
  const f = r.facts;
  if (f) {
    const line = (k, v) => console.log(`  ${DIM}${k.padEnd(11)}${OFF} ${v}`);
    line('platform', r.platform);
    line('age', f.ageDays == null ? 'unknown' : `${f.ageDays} days — ${f.posted.source}`);
    line('accepting', `${f.accepting.state} — ${f.accepting.evidence}`);
    line('pay', f.pay.kind === 'amount' ? f.pay.amount : f.pay.raw || 'nothing stated');
    line('apply', f.apply.evidence);
    if (f.deadline) line('deadline', `${f.deadline.raw}${f.deadline.passed ? ' (passed)' : ''}`);
    if (f.dateConflict) line('conflict', f.dateConflict);
    line('http', `HTTP ${f.http.status} · ${f.http.ms}ms · ${f.http.redirects.length} redirect(s) → ${f.finalUrl}`);
  }
  for (const fl of r.flags) console.log(`  ${fl.severity === 'blocker' ? RED + '!' : fl.severity === 'warning' ? YELLOW + '•' : DIM + '·'}${OFF} ${fl.label} — ${fl.detail}`);
}

if (flags.has('--json')) console.log(JSON.stringify(results, null, 2));

if (flags.has('--save')) {
  const dir = path.join(process.cwd(), 'data', 'checks');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(dir, `${stamp}.json`);
  fs.writeFileSync(file, JSON.stringify({ checkedAt: new Date().toISOString(), results }, null, 2));
  process.stderr.write(`${DIM}saved ${file}${OFF}\n`);
}
