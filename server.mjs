// server.mjs — the local server. One process serves the audit page, the
// checker, the static build and the JSON API. The serverless deploy runs the
// same handlers from src/api.mjs through api/*.js.
//
//   node server.mjs          → http://localhost:4173
//   PORT=8080 node server.mjs

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiCheckGet, apiCheckPost, apiRecent, apiHealth, apiFeed } from './src/api.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, 'public');
const PORT = Number(process.env.PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

function json(res, code, body) {
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 2_000_000) reject(new Error('body too large'));
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function serveStatic(pathname, res) {
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    rel = pathname;
  }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.join(PUBLIC, path.normalize(rel).replace(/^([/\\])+/, ''));
  if (!file.startsWith(PUBLIC)) {
    res.writeHead(403, { 'content-type': 'text/plain' });
    return res.end('forbidden');
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      // a directory without a trailing slash, e.g. /check
      const asDir = path.join(file, 'index.html');
      return fs.readFile(asDir, (err2, data2) => {
        if (err2) {
          res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
          return res.end('not found');
        }
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(data2);
      });
    }
    res.writeHead(200, {
      'content-type': MIME[path.extname(file)] || 'application/octet-stream',
      'cache-control': file.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = url.pathname;

  if (p === '/api/check' && req.method === 'GET') {
    const out = await apiCheckGet(url.searchParams.get('url'));
    return json(res, out.status, out.body);
  }

  if (p === '/api/check' && req.method === 'POST') {
    let body = {};
    try {
      body = JSON.parse((await readBody(req)) || '{}');
    } catch {
      return json(res, 400, { error: 'bad json' });
    }
    const out = await apiCheckPost(body);
    return json(res, out.status, out.body);
  }

  if (p === '/api/feed') {
    const out = await apiFeed(url.searchParams);
    return json(res, out.status, out.body);
  }

  if (p === '/api/recent') {
    const out = await apiRecent();
    return json(res, out.status, out.body);
  }

  if (p === '/api/health') {
    const out = apiHealth();
    return json(res, out.status, out.body);
  }

  if (p.startsWith('/api/')) return json(res, 404, { error: 'no such endpoint' });

  serveStatic(p, res);
});

server.listen(PORT, () => {
  console.log(`posting probe on http://localhost:${PORT}  (audit at /, checker at /check/)`);
});
