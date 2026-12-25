// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

// Set SITE_URL at build time: SITE_URL=https://blog.example.com npm run build
const site = process.env.SITE_URL ?? 'https://example.com';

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
