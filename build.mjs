// Builds the static site into dist/. No dependencies: `node build.mjs`.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { page, imgUrl } from "./src/layout.mjs";
import home from "./src/pages/home.mjs";
import * as inner from "./src/pages/inner.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const read = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));
const out = join(root, "dist");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, "public"), out, { recursive: true });

const site = read("content/site.json");
const meta = read("public/img/_meta.json");

const pages = read("content/pages.json");
const { projects } = read("content/projects.json");
const posts = read("content/posts.json").posts.filter((p) => p.published !== false).sort((a, b) => (a.date < b.date ? 1 : -1));
// The footer shows a Blog link once there is at least one post.
if (posts.length) site.footerLinks = [...(site.footerLinks || []), { label: "Blog", href: "/blog" }];

// Structured data helpers.
const crumbs = (items) => ({
  "@context": "https://schema.org", "@type": "BreadcrumbList",
  itemListElement: [["Home", "/"], ...items].map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: site.url + path })),
});
const faqLd = (faq) => ({
  "@context": "https://schema.org", "@type": "FAQPage",
  mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
});
const serviceLd = (c) => ({
  "@context": "https://schema.org", "@type": "Service", name: c.heading, description: c.description,
  url: `${site.url}/services/${c.slug}`, provider: { "@id": `${site.url}/#business` },
  areaServed: [{ "@type": "City", name: "Fort Wayne" }, { "@type": "AdministrativeArea", name: "Northeast Indiana" }],
});

// Each entry: URL path, content, template, plus options.
const routes = [
  { path: "/", content: read("content/home.json"), template: home, bodyClass: "home", header: "home" },
  { path: "/work", content: pages.work, template: inner.work },
  { path: "/services", content: pages.services, template: (a) => inner.services({ ...a, areas: pages.areaPages }) },
  { path: "/about", content: pages.about, template: inner.about },
  { path: "/contact", content: pages.contact, template: inner.contact, connect: false },
  { path: "/thank-you", content: pages.thankYou, template: inner.thankYou, noindex: true },
  { path: "/welcome", content: pages.welcome, template: inner.welcome, connect: false, noindex: true },
  { path: "/404", content: pages.notFound, template: inner.notFound, noindex: true, file: "404.html" },
  ...projects.map((p) => ({
    path: `/projects/${p.slug}`,
    content: {
      ...p,
      title: `${p.title} | Interior Design Project | Hartzog Interiors`,
      pageTitle: p.title,
      description: p.summary ? `${p.title}${p.place ? `, ${p.place}` : ""}. ${p.summary} An interior design project by Hartzog Interiors.` : `${p.title}: an interior design project by Hartzog Interiors of Fort Wayne, Indiana.`,
      ogImage: imgUrl(meta, p.cover, 1000),
    },
    template: ({ content, meta }) => inner.project({ content: { ...content, title: content.pageTitle }, meta, services: pages.servicePages }),
    jsonLd: [crumbs([["Portfolio", "/work"], [p.title, `/projects/${p.slug}`]])],
  })),
  ...pages.servicePages.map((c) => ({
    path: `/services/${c.slug}`, content: c, ogImage: imgUrl(meta, c.hero),
    template: (a) => inner.article({ ...a, kind: "service" }),
    jsonLd: [serviceLd(c), faqLd(c.faq), crumbs([["Services", "/services"], [c.heading, `/services/${c.slug}`]])],
  })),
  ...pages.areaPages.map((c) => ({
    path: `/areas/${c.slug}`, content: c, ogImage: imgUrl(meta, c.hero),
    template: (a) => inner.article({ ...a, kind: "area" }),
    jsonLd: [crumbs([[c.heading, `/areas/${c.slug}`]])],
  })),
  { path: "/process", content: pages.process, template: inner.process },
  { path: "/investment", content: { ...pages.investment, rates: pages.welcome.rates }, template: inner.investment },
  { path: "/blog", content: pages.blog, template: (a) => inner.blogIndex({ ...a, posts }), noindex: posts.length === 0 },
  ...posts.map((p) => ({
    path: `/blog/${p.slug}`,
    content: { ...p, title: `${p.title} | Hartzog Interiors`, pageTitle: p.title, description: p.summary || p.title },
    ogImage: p.img ? imgUrl(meta, p.img) : undefined,
    template: inner.blogPost,
    jsonLd: [
      { "@context": "https://schema.org", "@type": "BlogPosting", headline: p.title, datePublished: p.date, description: p.summary || "", author: { "@type": "Organization", name: site.name }, publisher: { "@id": `${site.url}/#business` }, mainEntityOfPage: `${site.url}/blog/${p.slug}`, ...(p.img && meta[p.img] ? { image: site.url + imgUrl(meta, p.img) } : {}) },
      crumbs([["Blog", "/blog"], [p.title, `/blog/${p.slug}`]]),
    ],
  })),
  { path: "/questions", content: pages.questions, template: inner.questions, jsonLd: [faqLd(pages.questions.faq)] },
];

const built = [];
for (const r of routes) {
  const content = r.content;
  const html = page({
    site, meta, path: r.path,
    title: content.title, description: content.description, ogImage: r.ogImage || content.ogImage, jsonLd: r.jsonLd || [],
    body: r.template({ content, site, meta, projects }),
    bodyClass: r.bodyClass || "inner", header: r.header || "inner",
    connect: r.connect !== false, noindex: !!r.noindex,
  });
  const file = r.file || (r.path === "/" ? "index.html" : join(r.path.slice(1), "index.html"));
  mkdirSync(dirname(join(out, file)), { recursive: true });
  writeFileSync(join(out, file), html);
  if (!r.noindex) built.push(r.path);
}

// Sitemap and robots are generated from the route table so they cannot drift.
const today = new Date().toISOString().slice(0, 10);
writeFileSync(
  join(out, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    built.map((p) => `  <url><loc>${site.url}${p === "/" ? "/" : p}</loc><lastmod>${today}</lastmod></url>`).join("\n") +
    `\n</urlset>\n`
);
writeFileSync(join(out, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: ${site.url}/sitemap.xml\n`);

console.log(`Built ${routes.length} pages (${built.length} in the sitemap)`);
