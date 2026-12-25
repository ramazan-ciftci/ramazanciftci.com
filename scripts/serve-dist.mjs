#!/usr/bin/env node
// Serves dist/ the way production does: same path resolution, 404 page, security headers and cache policy.
// Used by the Playwright tests and Lighthouse CI so they exercise the real CSP and caching rules.
// The production source of truth is the hosting layer (Caddyfile); keep HEADERS in sync with it.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const DIST = process.argv[2] ?? 'dist';
const PORT = Number(process.env.PORT ?? 4173);

const HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
};

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.xml': 'text/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

async function find(urlPath) {
  const clean = normalize(decodeURIComponent(urlPath.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  for (const c of [clean, join(clean, 'index.html')]) {
    const full = join(DIST, c);
    try {
      if ((await stat(full)).isFile()) return full;
    } catch {}
  }
  return null;
}

const ICONS = new Set(['/favicon.svg', '/favicon.ico', '/logo.svg', '/logo-512.png', '/apple-touch-icon.png', '/og-image.png']);

function cacheFor(path) {
  if (path.startsWith('/_astro/')) return 'public, max-age=31536000, immutable'; // content-hashed names only
  if (ICONS.has(path)) return 'public, max-age=86400';
  return 'no-cache'; // includes /pagefind/*: its entry files keep their names but change every build
}

createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  let file = await find(path);
  let status = 200;
  if (!file) {
    file = join(DIST, '404.html');
    status = 404;
  }
  try {
    const body = await readFile(file);
    res.writeHead(status, {
      ...HEADERS,
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': status === 404 ? 'no-cache' : cacheFor(path),
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(500).end('error');
  }
}).listen(PORT, () => console.log(`serving ${DIST}/ on http://localhost:${PORT}`));
