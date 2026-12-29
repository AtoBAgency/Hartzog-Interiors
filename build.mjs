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
// The editor previews emails with the same code the server sends them with.
cpSync(join(root, "netlify/lib/email-render.mjs"), join(out, "admin/email-render.js"));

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

// Project descriptions stay within what a search result shows (about 158 characters).
function projectDescription(p) {
  if (!p.summary) return `${p.title}: an interior design project by Hartzog Interiors of Fort Wayne, Indiana.`;
  const base = `${p.title}${p.place ? `, ${p.place}` : ""}. ${p.summary}`;
  const full = `${base} By Hartzog Interiors, Fort Wayne.`;
  return full.length <= 158 ? full : base.length <= 158 ? base : base.slice(0, 155).replace(/\s+\S*$/, "") + "…";
}
const galleryLd = (p) => ({
  "@context": "https://schema.org", "@type": "ImageGallery", name: `${p.title} by Hartzog Interiors`, description: p.summary || undefined,
  url: `${site.url}/projects/${p.slug}`, creator: { "@id": `${site.url}/#business` },
  ...(p.place ? { contentLocation: { "@type": "Place", name: p.place } } : {}),
  image: (p.rows || []).flat().map((n) => imgUrl(meta, n, 1400)).filter(Boolean).map((u) => site.url + u),
});

// Each entry: URL path, content, template, plus options.
const routes = [
  { path: "/", content: read("content/home.json"), template: home, bodyClass: "home", header: "home" },
  { path: "/work", content: pages.work, template: inner.work },
  { path: "/services", content: pages.services, template: (a) => inner.services({ ...a, areas: pages.areaPages }) },
  { path: "/about", content: pages.about, template: inner.about },
  { path: "/contact", content: pages.contact, template: inner.contact, connect: false },
  { path: "/thank-you", content: pages.thankYou, template: inner.thankYou, noindex: true, lead: true },
  { path: "/welcome", content: pages.welcome, template: inner.welcome, connect: false, noindex: true },
  { path: "/404", content: pages.notFound, template: inner.notFound, noindex: true, file: "404.html" },
  ...projects.map((p) => ({
    path: `/projects/${p.slug}`,
    content: {
      ...p,
      title: `${p.title} Project | Hartzog Interiors, Fort Wayne`,
      pageTitle: p.title,
      description: projectDescription(p),
      ogImage: imgUrl(meta, p.cover, 1000),
    },
    template: ({ content, meta }) => inner.project({ content: { ...content, title: content.pageTitle }, meta, services: pages.servicePages }),
    jsonLd: [galleryLd(p), crumbs([["Portfolio", "/work"], [p.title, `/projects/${p.slug}`]])],
  })),
  ...pages.servicePages.map((c) => ({
    path: `/services/${c.slug}`, content: c, ogImage: imgUrl(meta, c.hero),
    template: (a) => inner.article({ ...a, kind: "service" }),
    jsonLd: [serviceLd(c), faqLd(c.faq), crumbs([["Services", "/services"], [c.heading, `/services/${c.slug}`]])],
  })),
  ...pages.areaPages.map((c) => ({
    path: `/areas/${c.slug}`, content: c, ogImage: imgUrl(meta, c.hero),
    template: (a) => inner.article({ ...a, kind: "area", services: pages.servicePages }),
    jsonLd: [...(c.faq ? [faqLd(c.faq)] : []), crumbs([[c.heading, `/areas/${c.slug}`]])],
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
    connect: r.connect !== false, noindex: !!r.noindex, lead: !!r.lead,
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
// A plain-language summary for AI assistants (the llms.txt convention).
writeFileSync(join(out, "llms.txt"), [
  `# ${site.name}`, "",
  `> Full-service interior design firm in ${site.address.city}, ${site.address.state}, founded by ${site.founder} in ${site.founded}. Design, project management and styling for home remodels, kitchens, baths, lower levels, custom cabinetry and lake homes, from a single room to a whole home.`, "",
  `- Studio: ${site.address.street}, ${site.address.city}, ${site.address.state} ${site.address.zip}`,
  `- Phone: ${site.phone}`, `- Email: ${site.email}`, `- Hours: ${site.hours.days[0]} to ${site.hours.days[site.hours.days.length - 1]}, ${site.hours.opens} to ${site.hours.closes} Eastern`,
  `- Service area: Fort Wayne and northeast Indiana, including Lake Wawasee and Crooked Lake; available nationally`, "",
  "## Services", ...pages.servicePages.map((s) => `- [${s.heading}](${site.url}/services/${s.slug}): ${s.intro}`), "",
  "## Projects", ...projects.map((p) => `- [${p.title}](${site.url}/projects/${p.slug})${p.summary ? `: ${p.summary}` : ""}`), "",
  "## More", `- [Process](${site.url}/process)`, `- [Investment](${site.url}/investment)`, `- [Questions](${site.url}/questions)`, `- [About](${site.url}/about)`, `- [Contact](${site.url}/contact)`, "",
].join("\n"));
writeFileSync(join(out, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: ${site.url}/sitemap.xml\n`);

console.log(`Built ${routes.length} pages (${built.length} in the sitemap)`);
