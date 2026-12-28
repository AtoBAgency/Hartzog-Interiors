// Builds the static site into dist/. No dependencies: `node build.mjs`.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { page } from "./src/layout.mjs";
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

// Each entry: URL path, content, template, plus options.
const routes = [
  { path: "/", content: read("content/home.json"), template: home, bodyClass: "home", header: "home" },
  { path: "/work", content: pages.work, template: inner.work },
  { path: "/services", content: pages.services, template: inner.services },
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
      description: `${p.title}: an interior design project by Hartzog Interiors of Fort Wayne, Indiana. See the finished spaces.`,
      ogImage: `/img/${p.cover}-1000.webp`,
    },
    template: ({ content, meta }) => inner.project({ content: { ...content, title: content.pageTitle }, meta }),
  })),
];

const built = [];
for (const r of routes) {
  const content = r.content;
  const html = page({
    site, meta, path: r.path,
    title: content.title, description: content.description, ogImage: content.ogImage,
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
writeFileSync(join(out, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${site.url}/sitemap.xml\n`);

console.log(`Built ${routes.length} pages (${built.length} in the sitemap)`);
