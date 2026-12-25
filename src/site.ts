// Single place to rename the blog and set positioning.
export const SITE = {
  title: 'ramazanciftci.com',
  role: 'Database & Platform Engineer',
  tagline: 'Database & Platform Engineering: PostgreSQL, HA/DR, performance, automation',
  description:
    'Engineering portfolio and technical notes of Ramazan Çiftci, a Database & Platform Engineer working on PostgreSQL, distributed database systems, high availability, performance and automation.',
  lang: 'en',
  author: 'Ramazan Çiftci',
  nav: [
    { href: '/projects', label: 'projects' },
    { href: '/blog', label: 'writing' },
    { href: '/tags', label: 'topics' },
    { href: '/about', label: 'about' },
  ],
  // Fill these in and they appear on the home page, about page and in structured data.
  // email: your professional address, e.g. 'name@yourdomain.com'. Leave empty to hide it everywhere.
  links: {
    github: 'https://github.com/ramazan-ciftci',
    linkedin: 'https://www.linkedin.com/in/ramazan-ciftci/',
    email: '',
  },
  focus: ['PostgreSQL', 'Distributed Systems', 'HA / DR', 'Performance Engineering', 'Automation'],
} as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
if (SITE.links.email && !EMAIL_RE.test(SITE.links.email)) {
  throw new Error(`SITE.links.email is not a valid email address: "${SITE.links.email}"`);
}
for (const key of ['github', 'linkedin'] as const) {
  const v = SITE.links[key];
  if (v && !v.startsWith('https://')) throw new Error(`SITE.links.${key} must be an https URL`);
}

/** Contact links that are actually configured. */
export function contactLinks() {
  const l = SITE.links;
  const out: { label: string; href: string; external: boolean }[] = [];
  if (l.github) out.push({ label: 'GitHub', href: l.github, external: true });
  if (l.linkedin) out.push({ label: 'LinkedIn', href: l.linkedin, external: true });
  if (l.email) out.push({ label: 'Email', href: `mailto:${l.email}`, external: false });
  return out;
}
