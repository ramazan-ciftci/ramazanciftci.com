# Engineering notes

How the site is built, verified and hardened. Everything here is checked automatically by CI.

## Build safety

- `SITE_URL` is **required** for `npm run build`. It must be a bare `https` origin on a real domain; `example.com`, `http://` and URLs with a path fail the build. It drives canonical URLs, `og:url`, the sitemap and the RSS feed.
- `npm run validate` (`scripts/validate-build.mjs`, no dependencies) checks the built `dist/`:
  - title, description, `lang`, viewport and exactly one `<h1>` on every page;
  - canonical and `og:url` match the page path and `SITE_URL`; `og:image` exists;
  - JSON-LD parses and has the right `@type` for the route (Person/WebSite, ProfilePage, CollectionPage, TechArticle, BlogPosting);
  - utility pages (`/search`, `/feed`, `/sitemap`, `/404`) are `noindex`, every indexable page is in the sitemap, and the sitemap lists nothing else;
  - the RSS feed has one valid item per post, all links on `SITE_URL` and resolving;
  - `robots.txt` points at the sitemap;
  - every internal link, asset and `#anchor` resolves to a built file.

## Tests

`npm run test:e2e` (Playwright, serving `dist/` through `scripts/serve-dist.mjs` with the production headers):

- every route loads with status 200, one `<h1>`, no console errors, no failed requests and **no CSP violation events**;
- no horizontal overflow at 375 px;
- axe (WCAG 2 A/AA, 2.1 A/AA and best practices) in dark and light themes on every route;
- terminal animation completes; with `prefers-reduced-motion` it is complete immediately; with JavaScript disabled all content is visible;
- theme toggle persists, search returns results, code copy button works;
- no inline `<style>` or `<script>` elements; security and cache headers are as documented.

Locally, reuse an installed Chrome: `PW_CHANNEL=chrome npm run test:e2e`. In CI the browser is installed with `npx playwright install chromium`.

## Performance

Lighthouse CI runs on five representative pages (`lighthouserc.json`) and fails below: performance 0.9, accessibility 0.95, best practices 0.95, SEO 0.95, CLS 0.1, TBT 200 ms. Fonts are self-hosted and the two used font files are preloaded.

## Content Security Policy and headers

The hosting layer (Caddy, kept in the infrastructure repository) sends:

```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; style-src-attr 'unsafe-inline';
img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self';
form-action 'self'; frame-ancestors 'none'
```

- No inline scripts or `<style>` elements anywhere (Astro is configured to emit external files only).
- `'wasm-unsafe-eval'` is required by Pagefind (WebAssembly search).
- `style-src-attr 'unsafe-inline'` is required only for `style="..."` attributes (Shiki syntax colors, Pagefind UI). Style *elements* stay blocked.
- Also sent: HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP and `X-Frame-Options: DENY`.
- `scripts/serve-dist.mjs` mirrors these headers so tests and Lighthouse exercise the same policy. If you change the hosting config, change that file too.

## Caching

| Path | Policy | Why |
|---|---|---|
| `/_astro/*` | `public, max-age=31536000, immutable` | content-hashed file names |
| icons, `og-image.png` | `public, max-age=86400` | stable names, rarely change |
| everything else, including `/pagefind/*`, HTML, feeds | `no-cache` (revalidate with ETag) | stable names but changing content |

`/pagefind/*` must not be immutable: `pagefind.js` and `pagefind-entry.json` keep their names but change on every build.

## Dependencies

Dependabot proposes weekly updates (npm and GitHub Actions). CI fails on critical `npm audit` advisories and reports high ones as a warning. Known state: the high advisories are transitive build-time dependencies of Astro (`svgo` to `css-select` to `domutils`) that process only the site's own files at build time. They are not shipped to visitors. `npm audit fix --force` would downgrade Astro to an older major, so they are tracked rather than forced.

## Content rules

- Case studies are anonymized: no company, customer, host or ticket details.
- `evidence: design` means no benchmark numbers are published; `evidence: measured` is used only when the method is described next to the numbers.
- Professional experience (`src/data/experience.ts`) lists only real roles, described by type and scale.
