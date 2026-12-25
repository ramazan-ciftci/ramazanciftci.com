import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const ROUTES = [
  '/',
  '/projects',
  '/projects/postgresql-ha-patroni-etcd',
  '/blog',
  '/blog/postgresql-index-when-it-helps',
  '/about',
  '/tags',
  '/tags/postgresql',
  '/search',
  '/feed',
  '/sitemap',
];

/** Collect console errors, failed requests and real CSP violation events. */
function watch(page: Page) {
  const problems: string[] = [];
  page.addInitScript(() => {
    (window as any).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) =>
      (window as any).__csp.push(`${e.violatedDirective} blocked ${e.blockedURI}`),
    );
  });
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`request failed: ${r.url()}`));
  return problems;
}

for (const route of ROUTES) {
  test(`loads cleanly: ${route}`, async ({ page }) => {
    const problems = watch(page);
    const response = await page.goto(route);
    expect(response?.status()).toBe(200);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('main')).toBeVisible();
    await page.waitForLoadState('networkidle');
    const csp = await page.evaluate(() => (window as any).__csp);
    expect([...problems, ...csp], 'console errors, CSP violations or failed requests').toEqual([]);
  });

  test(`no horizontal overflow on phones: ${route}`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(route);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  for (const theme of ['dark', 'light'] as const) {
    test(`accessibility (axe, ${theme}): ${route}`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
        .analyze();
      const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length} node(s)`);
      expect(summary).toEqual([]);
    });
  }
}

test('unknown URL returns the 404 page with status 404', async ({ page }) => {
  const response = await page.goto('/does-not-exist');
  expect(response?.status()).toBe(404);
  await expect(page.locator('h1')).toContainText('does not exist');
});

test('home: terminal types out all lines', async ({ page }) => {
  await page.goto('/');
  const lines = page.locator('[data-terminal] .t-line');
  const total = await lines.count();
  await expect(page.locator('[data-terminal] .t-line.is-shown')).toHaveCount(total, { timeout: 30_000 });
});

test('reduced motion: terminal is complete immediately', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('/');
  const total = await page.locator('[data-terminal] .t-line').count();
  await expect(page.locator('[data-terminal] .t-line.is-shown')).toHaveCount(total, { timeout: 2_000 });
  await context.close();
});

test('without JavaScript: content is fully visible', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/');
  const lines = page.locator('[data-terminal] .t-line');
  const total = await lines.count();
  expect(total).toBeGreaterThan(0);
  for (let i = 0; i < total; i++) await expect(lines.nth(i)).toBeVisible();
  await expect(page.locator('a[href="/projects"]').first()).toBeVisible();
  await context.close();
});

test('theme toggle switches and persists', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');
  const before = await html.getAttribute('data-theme');
  await page.locator('[data-theme-toggle]').click();
  const after = await html.getAttribute('data-theme');
  expect(after).not.toBe(before);
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', after!);
});

test('search finds a post, without any CSP violation', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/search');
  await page.locator('#search input').fill('patroni');
  await expect(page.locator('#search .pagefind-ui__result').first()).toBeVisible({ timeout: 15_000 });
  const csp = await page.evaluate(() => (window as any).__csp);
  expect([...problems, ...csp]).toEqual([]);
});

test('code blocks get a copy button and render under the strict CSP', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/projects/postgresql-ha-patroni-etcd');
  await expect(page.locator('.copy-btn').first()).toBeAttached();
  await page.locator('pre').first().hover();
  await page.locator('.copy-btn').first().click();
  const csp = await page.evaluate(() => (window as any).__csp);
  expect([...problems, ...csp]).toEqual([]);
});

test('the page ships no inline <style> or <script> elements', async ({ page }) => {
  for (const route of ['/', '/projects', '/blog/postgresql-index-when-it-helps', '/search']) {
    await page.goto(route);
    const inline = await page.evaluate(() => ({
      styles: document.querySelectorAll('style').length,
      scripts: [...document.scripts].filter((s) => !s.src && s.type !== 'application/ld+json').length,
    }));
    expect(inline, route).toEqual({ styles: 0, scripts: 0 });
  }
});

test('project pages state whether results are measured or design-only', async ({ page }) => {
  await page.goto('/projects/postgresql-ha-patroni-etcd');
  await expect(page.getByLabel('About this write-up')).toContainText(/ANONYMIZED DESIGN WRITE-UP|MEASURED/);
});

test('security headers are present', async ({ request }) => {
  const res = await request.get('/');
  const h = res.headers();
  expect(h['content-security-policy']).toContain("default-src 'self'");
  expect(h['content-security-policy']).not.toMatch(/script-src[^;]*unsafe-inline/);
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['strict-transport-security']).toContain('max-age');
});

test('cache policy: hashed assets are immutable, search files and pages are revalidated', async ({ page, request }) => {
  await page.goto('/');
  const asset = await page.evaluate(() => document.querySelector('link[rel="stylesheet"]')!.getAttribute('href')!);
  expect(asset).toContain('/_astro/');
  expect((await request.get(asset)).headers()['cache-control']).toContain('immutable');

  // These keep their file names but change on every build: they must never be immutable.
  for (const path of ['/pagefind/pagefind.js', '/pagefind/pagefind-entry.json', '/', '/rss.xml']) {
    const cc = (await request.get(path)).headers()['cache-control'] ?? '';
    expect(cc, path).not.toContain('immutable');
    expect(cc, path).toContain('no-cache');
  }
});
