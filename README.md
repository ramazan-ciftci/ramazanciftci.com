# ramazanciftci.com

Source of [ramazanciftci.com](https://ramazanciftci.com): the engineering portfolio and technical notes of Ramazan Çiftci, Database & Platform Engineer.

Built with **Astro 7**, **Tailwind CSS 4**, **MDX** and **Pagefind** search. It is a fully static site, with a terminal-inspired design, light and dark themes, an RSS feed and a sitemap.

## Content

| Path | What |
|---|---|
| `src/content/projects/` | Engineering case studies (anonymized, no numbers unless measured) |
| `src/content/blog/` | Technical posts |
| `src/pages/` | Pages and routes |
| `src/site.ts` | Site name, positioning, navigation, contact links |

Front matter is validated at build time by `src/content.config.ts`. Posts and projects marked `draft: true` are hidden from production builds.

## Quality gates

`npm run ci` runs the type check, build, output validation and the browser tests. See [docs/engineering.md](docs/engineering.md).

## Develop

```bash
npm install
npm run dev        # http://localhost:4321
npm run build      # dist/ plus the Pagefind search index
npm run preview    # serve dist/ (search only works here, not in dev)
```

Node 22 or newer. Set `SITE_URL` for production builds so canonical URLs, the sitemap and the feed use the real domain:

```bash
SITE_URL=https://ramazanciftci.com npm run build
```

## Notes

- No tracking, no database, no server-side code. Scripts and styles are external files so the host can serve a strict Content Security Policy.
- Fonts are self-hosted.
- Blog posts and case studies are written by the author. The code is shared for reference; the written content is not licensed for reuse.
