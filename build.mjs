// Builds the static site into dist/. No dependencies: `node build.mjs`.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { page } from "./src/layout.mjs";
import home from "./src/pages/home.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const read = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));
const out = join(root, "dist");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, "public"), out, { recursive: true });

const site = read("content/site.json");
const meta = read("public/img/_meta.json");

// Each entry: URL path, content file, template.
const routes = [{ path: "/", content: "content/home.json", template: home, bodyClass: "home" }];

const built = [];
for (const r of routes) {
  const content = read(r.content);
  const html = page({
    site, meta, path: r.path,
    title: content.title, description: content.description, ogImage: content.ogImage,
    body: r.template({ content, site, meta }), bodyClass: r.bodyClass,
  });
  const file = r.path === "/" ? "index.html" : join(r.path.slice(1), "index.html");
  mkdirSync(dirname(join(out, file)), { recursive: true });
  writeFileSync(join(out, file), html);
  built.push(r.path);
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

console.log(`Built ${built.length} page(s): ${built.join(", ")}`);
