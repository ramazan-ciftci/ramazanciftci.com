// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

// SITE_URL decides every canonical URL, the sitemap and the RSS feed, so a production build must never
// guess it: `npm run build` fails unless SITE_URL is set to a real https origin.
// Dev and preview fall back to localhost.
const isBuild = process.argv.includes('build');
const rawSite = process.env.SITE_URL;

if (isBuild) {
  if (!rawSite) {
    throw new Error(
      'SITE_URL is required for builds, e.g. SITE_URL=https://ramazanciftci.com npm run build',
    );
  }
  let url;
  try {
    url = new URL(rawSite);
  } catch {
    throw new Error(`SITE_URL is not a valid URL: "${rawSite}"`);
  }
  const placeholder = /(^|\.)example\.(com|org|net)$/.test(url.hostname);
  if (url.protocol !== 'https:' || placeholder || url.pathname !== '/' || url.search || url.hash) {
    throw new Error(
      `SITE_URL must be a bare https origin on a real domain (got "${rawSite}"), e.g. https://ramazanciftci.com`,
    );
  }
}

const site = rawSite ?? 'http://localhost:4321';

export default defineConfig({
  site,
  integrations: [mdx(), sitemap({
      // Utility pages are not meant to be indexed (search is noindex).
      filter: (page) => !/\/(search|feed|sitemap)\/?$/.test(page),
    })],
  vite: {
    plugins: [tailwindcss()],
    // Never inline scripts/assets: lets the server ship a CSP without 'unsafe-inline' for scripts.
    build: { assetsInlineLimit: 0 },
  },
  markdown: {
    shikiConfig: {
      // Dual themes: colors switch with the site theme through CSS variables.
      // High-contrast variants keep code comments above WCAG AA contrast.
      themes: { light: 'github-light-high-contrast', dark: 'github-dark-high-contrast' },
      defaultColor: false,
      wrap: false,
    },
  },
  // Keep CSS in external files so the server can ship a strict CSP.
  build: { inlineStylesheets: 'never' },
  devToolbar: { enabled: false },
});
