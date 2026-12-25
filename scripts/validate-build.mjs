#!/usr/bin/env node
// Validates the built site in dist/ against the production URL. No dependencies.
//
//   SITE_URL=https://ramazanciftci.com npm run build && npm run validate
//
// Checks: metadata on every route, canonical/og:url consistency, structured data,
// sitemap and RSS correctness, robots.txt, and that every internal link and anchor resolves.
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const DIST = process.argv[2] ?? 'dist';
const SITE = (process.env.SITE_URL ?? '').replace(/\/$/, '');
if (!SITE) {
  console.error('validate: SITE_URL is required (the same value used for the build).');
  process.exit(2);
}
if (!existsSync(DIST)) {
  console.error(`validate: ${DIST}/ not found. Run the build first.`);
  process.exit(2);
}

const errors = [];
const warnings = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const warn = (where, msg) => warnings.push(`${where}: ${msg}`);

// ---------- collect files ----------
function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}
const files = walk(DIST);
const rel = (f) => '/' + relative(DIST, f).split(sep).join('/');
const htmlFiles = files.filter((f) => f.endsWith('.html') && !rel(f).startsWith('/pagefind/'));

/** URL path -> built file, or null. */
function resolvePath(path) {
  const clean = decodeURIComponent(path.split(/[?#]/)[0]);
  const candidates = [clean, clean.replace(/\/$/, '') + '/index.html', clean + '.html'];
  for (const c of candidates) {
    const full = join(DIST, c);
    if (existsSync(full) && statSync(full).isFile()) return full;
  }
  return null;
}

/** Route path (e.g. /blog/x) for a built html file. */
function routeOf(file) {
  const r = rel(file);
  if (r === '/index.html') return '/';
  if (r.endsWith('/index.html')) return r.slice(0, -'/index.html'.length);
  return r.replace(/\.html$/, '');
}

const attr = (html, re) => html.match(re)?.[1];
const ids = new Map();
function idsOf(file, html) {
  if (!ids.has(file)) ids.set(file, new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  return ids.get(file);
}

// ---------- per-page checks ----------
const indexable = new Map(); // canonical URL -> file
const NOINDEX_ROUTES = new Set(['/search', '/feed', '/sitemap', '/404']);

for (const file of htmlFiles) {
  const route = routeOf(file);
  const where = route;
  const html = readFileSync(file, 'utf8');

  const title = attr(html, /<title>([^<]*)<\/title>/);
  const description = attr(html, /<meta name="description" content="([^"]*)"/);
  const canonical = attr(html, /<link rel="canonical" href="([^"]*)"/);
  const robots = attr(html, /<meta name="robots" content="([^"]*)"/);
  const noindex = /noindex/.test(robots ?? '');
  const expectedCanonical = SITE + (route === '/' ? '/' : route);

  if (!title || title.length < 10) err(where, 'missing or very short <title>');
  else if (title.length > 80) warn(where, `long title (${title.length} chars)`);
  if (!description) err(where, 'missing meta description');
  else if (!NOINDEX_ROUTES.has(route) && (description.length < 50 || description.length > 300)) warn(where, `description length ${description.length}`);
  if (!/<html[^>]*lang="en"/.test(html)) err(where, 'missing lang="en"');
  if (!/<meta name="viewport"/.test(html)) err(where, 'missing viewport meta');
  const h1s = (html.match(/<h1[\s>]/g) ?? []).length;
  if (h1s !== 1) err(where, `expected exactly one <h1>, found ${h1s}`);

  if (route === '/404') {
    if (canonical) err(where, '404 page must not declare a canonical URL');
  } else if (!canonical) err(where, 'missing canonical');
  else {
    if (canonical !== expectedCanonical && canonical !== expectedCanonical + '/') {
      err(where, `canonical "${canonical}" does not match "${expectedCanonical}"`);
    }
    if (!canonical.startsWith(SITE + '/')) err(where, `canonical is not on SITE_URL (${SITE})`);
  }

  if (NOINDEX_ROUTES.has(route) && !noindex) err(where, 'utility page must be noindex');
  if (!NOINDEX_ROUTES.has(route) && noindex) err(where, 'unexpected noindex');

  const ogUrl = attr(html, /<meta property="og:url" content="([^"]*)"/);
  if (route !== '/404' && ogUrl !== canonical) err(where, `og:url (${ogUrl}) differs from canonical (${canonical})`);
  for (const p of ['og:title', 'og:description', 'og:type', 'og:image']) {
    if (!new RegExp(`<meta property="${p}" content="[^"]+"`).test(html)) err(where, `missing ${p}`);
  }
  const ogImage = attr(html, /<meta property="og:image" content="([^"]*)"/);
  if (ogImage) {
    if (!ogImage.startsWith(SITE + '/')) err(where, `og:image not on SITE_URL: ${ogImage}`);
    else if (!resolvePath(ogImage.slice(SITE.length))) err(where, `og:image file missing: ${ogImage}`);
  }

  if (/example\.com|localhost/.test(html)) err(where, 'contains example.com or localhost');

  // Structured data
  const types = [];
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      const data = JSON.parse(m[1]);
      const list = Array.isArray(data) ? data : [data];
      for (const d of list) {
        types.push(d['@type']);
        if (!d['@context']) err(where, 'JSON-LD block without @context');
        for (const key of ['url', 'mainEntityOfPage']) {
          const v = typeof d[key] === 'string' ? d[key] : null;
          if (v && !v.startsWith(SITE)) err(where, `JSON-LD ${key} not on SITE_URL: ${v}`);
        }
      }
    } catch (e) {
      err(where, `invalid JSON-LD: ${e.message}`);
    }
  }
  const need = (t) => {
    if (!types.includes(t)) err(where, `expected JSON-LD @type ${t}, found [${types.join(', ')}]`);
  };
  if (route === '/') {
    need('Person');
    need('WebSite');
  } else if (route === '/about') need('ProfilePage');
  else if (route === '/projects') need('CollectionPage');
  else if (route.startsWith('/projects/')) need('TechArticle');
  else if (route.startsWith('/blog/')) need('BlogPosting');

  if (canonical && !noindex) indexable.set(canonical.replace(/\/$/, '') || SITE, file);

  // Internal links and assets
  const seen = new Set();
  for (const m of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    let url = m[1];
    if (/^(mailto:|tel:|data:|javascript:)/.test(url)) continue;
    if (url.startsWith(SITE + '/') || url === SITE) url = url.slice(SITE.length) || '/';
    if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('//')) continue; // external
    if (seen.has(url)) continue;
    seen.add(url);
    const [pathPart, hash] = [url.split('#')[0], url.split('#')[1]];
    const targetPath = pathPart === '' ? route : pathPart;
    const target = targetPath === route && pathPart === '' ? file : resolvePath(targetPath);
    if (!target) {
      err(where, `broken internal link: ${url}`);
      continue;
    }
    if (hash && target.endsWith('.html')) {
      const th = readFileSync(target, 'utf8');
      if (!idsOf(target, th).has(hash)) err(where, `anchor not found: ${url}`);
    }
  }
}

// ---------- sitemap ----------
const sitemapFiles = [];
const indexPath = join(DIST, 'sitemap-index.xml');
if (!existsSync(indexPath)) err('sitemap', 'sitemap-index.xml missing');
else {
  const idx = readFileSync(indexPath, 'utf8');
  for (const m of idx.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    if (!m[1].startsWith(SITE + '/')) err('sitemap-index', `not on SITE_URL: ${m[1]}`);
    const f = resolvePath(m[1].slice(SITE.length));
    if (!f) err('sitemap-index', `sitemap file missing: ${m[1]}`);
    else sitemapFiles.push(f);
  }
}
const inSitemap = new Set();
for (const f of sitemapFiles) {
  for (const m of readFileSync(f, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const loc = m[1];
    if (!loc.startsWith(SITE)) {
      err('sitemap', `not on SITE_URL: ${loc}`);
      continue;
    }
    const key = loc.replace(/\/$/, '') || SITE;
    inSitemap.add(key);
    const path = loc.slice(SITE.length) || '/';
    if (!resolvePath(path)) err('sitemap', `URL has no built page: ${loc}`);
    else if (!indexable.has(key)) err('sitemap', `lists a noindex or non-canonical page: ${loc}`);
  }
}
for (const [canon] of indexable) {
  if (!inSitemap.has(canon)) err('sitemap', `indexable page missing from sitemap: ${canon}`);
}

// ---------- RSS ----------
const rssPath = join(DIST, 'rss.xml');
if (!existsSync(rssPath)) err('rss', 'rss.xml missing');
else {
  const rss = readFileSync(rssPath, 'utf8');
  if (!rss.includes(`<link>${SITE}/</link>`)) err('rss', 'channel link is not the SITE_URL root');
  const items = [...rss.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
  const postDirs = files.filter((f) => /\/blog\/[^/]+\/index\.html$/.test(rel(f)));
  if (items.length !== postDirs.length) err('rss', `${items.length} items but ${postDirs.length} blog posts built`);
  for (const it of items) {
    const link = attr(it, /<link>([^<]+)<\/link>/);
    if (!link?.startsWith(SITE + '/blog/')) err('rss', `item link not a blog URL on SITE_URL: ${link}`);
    else if (!resolvePath(link.slice(SITE.length))) err('rss', `item link does not resolve: ${link}`);
    const date = attr(it, /<pubDate>([^<]+)<\/pubDate>/);
    if (!date || Number.isNaN(Date.parse(date))) err('rss', `invalid pubDate in ${link}`);
    if (!/<title>[^<]+<\/title>/.test(it) || !/<description>/.test(it)) err('rss', `item incomplete: ${link}`);
  }
}

// ---------- robots ----------
const robotsPath = join(DIST, 'robots.txt');
if (!existsSync(robotsPath)) err('robots', 'robots.txt missing');
else if (!readFileSync(robotsPath, 'utf8').includes(`Sitemap: ${SITE}/sitemap-index.xml`)) {
  err('robots', `robots.txt must reference ${SITE}/sitemap-index.xml`);
}

// ---------- report ----------
console.log(`validate: ${htmlFiles.length} pages, ${sitemapFiles.length} sitemap file(s), SITE_URL=${SITE}`);
for (const w of warnings) console.log(`  warn  ${w}`);
if (errors.length) {
  for (const e of errors) console.error(`  FAIL  ${e}`);
  console.error(`validate: ${errors.length} error(s)`);
  process.exit(1);
}
console.log('validate: OK');
