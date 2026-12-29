// Templates for every page except the home page.
import { contactForm, esc, img } from "../layout.mjs";

const band = (heading, intro) => `
<section class="band">
  <h1>${esc(heading)}</h1>
  ${intro ? `<p>${esc(intro)}</p>` : ""}
</section>`;

// Portfolio grid. The live site fills columns top to bottom, so we do the same.
export function projectGrid(projects, meta) {
  return `<div class="work-grid">${projects
    .map(
      (p) =>
        `<a class="work-tile" href="/projects/${p.slug}">${img(meta, p.cover, `${p.title} project by Hartzog Interiors`, { sizes: "(max-width: 809px) 100vw, 33vw" })}<span>${esc(p.title)}</span></a>`
    )
    .join("")}</div>`;
}

export function work({ content: c, meta, projects }) {
  return `${band(c.heading, c.intro)}
<section class="work">${projectGrid(projects, meta)}</section>`;
}

export function services({ content: c, meta, areas = [] }) {
  const blocks = c.blocks
    .map(
      (b, i) => `
  <div class="svc${i % 2 ? " svc-flip" : ""}" id="${b.id}">
    <div class="svc-inner">
      <div class="svc-text">
        <h2>${esc(b.heading)}</h2>
        <p>${esc(b.text)}</p>
        <ul>${b.items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
        <a class="btn" href="${c.button.href}">${esc(c.button.label)}</a>
        ${b.links ? `<p class="svc-links">${b.links.map((l) => `<a href="${l.href}">${esc(l.label)}</a>`).join("")}</p>` : ""}
      </div>
      <div class="svc-img svc-img-${b.id}">${img(meta, b.img, b.alt, { sizes: "(max-width: 809px) 90vw, 36vw" })}</div>
    </div>
  </div>`
    )
    .join("");
  return `${band(c.heading, c.intro)}
<section class="svcs">${blocks}
</section>
${areas.length ? `<p class="where where-band">Where we work: ${areas.map((a) => `<a href="/areas/${a.slug}">${esc(a.nav)}</a>`).join("")}</p>` : ""}`;
}

function team(c, meta) {
  const lead = c.lead;
  return `
  <h2 class="team-heading">${esc(c.teamHeading)}</h2>
  <div class="lead-card">
    <div class="lead-text">${lead.bio.map((p) => `<p>${esc(p)}</p>`).join("")}</div>
    <div class="lead-photo">
      ${img(meta, lead.img, `${lead.name}, ${lead.role.replace(" | ", " and ")} of Hartzog Interiors`, { sizes: "(max-width: 809px) 90vw, 30vw" })}
      <h3>${esc(lead.name)}</h3>
      <p class="role">${esc(lead.role)}</p>
    </div>
  </div>
  <div class="team-cards">${c.team
    .map(
      (m) => `
    <div class="team-card">
      ${img(meta, m.img, `${m.name}, ${m.role} at Hartzog Interiors`, { sizes: "(max-width: 809px) 80vw, 22vw" })}
      <h3>${esc(m.name)}</h3>
      <p class="role">${esc(m.role)}</p>
      <p class="bio">${esc(m.bio)}</p>
    </div>`
    )
    .join("")}
  </div>`;
}

export function about({ content: c, meta }) {
  return `${band(c.heading, c.intro)}
<section class="about-page">
  <div class="about-top">
    <div class="about-top-img">${img(meta, c.img, c.alt, { sizes: "(max-width: 809px) 90vw, 28vw" })}</div>
    <div class="about-top-text">${c.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}</div>
  </div>
  <hr class="wide-rule">
  ${team(c, meta)}
</section>`;
}

export function contact({ content: c, site }) {
  const a = site.address;
  return `
<section class="contact-page">
  <div class="contact-left">
    <h1 class="display">${esc(c.heading)}</h1>
    <p class="contact-intro">${esc(c.intro)}</p>
    <div class="chips">
      <a class="chip" href="tel:${site.phoneHref}"><i></i>${site.phone}</a>
      <a class="chip" href="mailto:${site.email}"><i></i>${site.email}</a>
      <a class="chip" href="${site.mapsUrl}" target="_blank" rel="noopener"><i></i>${esc(a.street)}., ${esc(a.city)}, ${a.stateCode} ${a.zip}</a>
    </div>
    <p class="side-social">
      <a href="${site.social.instagram}" target="_blank" rel="noopener" aria-label="Hartzog Interiors on Instagram"><img src="/img/icon-instagram.png" width="50" height="50" alt=""></a>
      <a href="${site.social.facebook}" target="_blank" rel="noopener" aria-label="Hartzog Interiors on Facebook"><img src="/img/icon-facebook.png" width="50" height="50" alt=""></a>
    </p>
  </div>
  <div class="contact-right">${contactForm()}</div>
</section>`;
}

export function thankYou({ content: c, meta, projects }) {
  return `
<section class="band band-thanks">
  <h1>${esc(c.heading)}</h1>
  <p>${esc(c.intro)}</p>
</section>
<section class="work">
  <h2 class="grid-heading">${esc(c.gridHeading)}</h2>
  ${projectGrid(projects, meta)}
</section>`;
}

export function notFound({ content: c }) {
  return `
<section class="band band-404">
  <h1>${esc(c.heading)}</h1>
  <p>${esc(c.intro)}</p>
  <a class="go-home" href="${c.button.href}">${esc(c.button.label)}</a>
</section>`;
}

export function project({ content: p, meta, services = [] }) {
  let n = 0;
  const rows = (p.rows || [])
    .map((row, r) => {
      const cells = row
        .map((name, i) => {
          n += 1;
          const sizes = row.length === 1 ? "100vw" : `(max-width: 809px) 100vw, ${Math.round(100 / row.length)}vw`;
          return `<div class="shot" style="--ar:${(p.ratios && p.ratios[r] && p.ratios[r][i]) || (meta[name] ? (meta[name].w / meta[name].h).toFixed(3) : 1.5)}">${img(meta, name, `${p.title} by Hartzog Interiors, photo ${n}`, { sizes, eager: n === 1 })}</div>`;
        })
        .join("");
      return `<div class="row row-${row.length}">${cells}</div>`;
    })
    .join("\n  ");
  return `
<section class="project">
  <h1>${esc(p.title)}</h1>
  ${projectStory(p, services)}
  <div class="gallery">
  ${rows}
  </div>
</section>`;
}

export function welcome({ content: c, meta, site }) {
  const a = site.address;
  const list = (items) => `<ul class="line-list">${items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;
  return `
<section class="welcome-top">
  <h1>${esc(c.heading)}</h1>
  <p>${esc(c.intro)}</p>
</section>
<section class="welcome-body">
  <div class="welcome-hero">${img(meta, c.hero, c.heroAlt, { sizes: "(max-width: 809px) 100vw, 68vw", eager: true })}</div>
  <div class="split">
    <div><h2>${esc(c.process.heading)}</h2><p>${esc(c.process.text)}</p></div>
    ${list(c.process.items)}
  </div>
  <div class="welcome-card">
    <div class="welcome-photos">${c.photos.map((p) => img(meta, p.img, p.alt, { sizes: "(max-width: 809px) 100vw, 28vw" })).join("")}</div>
    <div class="split">
      <div><h2>${esc(c.services.heading)}</h2><p>${esc(c.services.text)}</p></div>
      ${list(c.services.items)}
    </div>
  </div>
  <hr class="wide-rule">
  ${team(c, meta)}
</section>
<section class="rates">
  <div class="rates-text"><h2>${esc(c.rates.heading)}</h2><p>${esc(c.rates.text)}</p></div>
  <div class="rates-grid">${c.rates.items.map((r) => `<div><strong>${esc(r.price)}</strong><span>${esc(r.label)}</span></div>`).join("")}</div>
</section>
<section class="welcome-connect">
  <div class="welcome-connect-card">
    <img class="logo-stacked" src="/img/logo-stacked.png" width="500" height="500" alt="${esc(site.name)} logo" loading="lazy">
    <div>
      <h2>${esc(c.connectHeading)}</h2>
      <p><a href="mailto:${site.email}">${site.email}</a><br><a href="tel:${site.phoneHref}">${site.phone}</a></p>
      <p>${esc(a.street)}<br>${esc(a.city)}, ${esc(a.state)} ${a.zip}</p>
      <p>${site.hours.display.map(esc).join("<br>")}</p>
    </div>
  </div>
</section>`;
}

// ---------- New search pages ----------
const faqBlock = (faq) => `
<section class="faq">
  <h2>Common questions</h2>
  ${faq.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("\n  ")}
</section>`;

const cta = (label = "Schedule A Consultation") => `<p class="cta-row"><a class="btn" href="/contact">${esc(label)}</a></p>`;

function textSections(sections, meta) {
  return sections
    .map(
      (s, i) => `
  <div class="art-row${s.img ? " has-img" : ""}${i % 2 ? " flip" : ""}">
    <div class="art-text"><h2>${esc(s.h)}</h2>${s.p.map((t) => `<p>${esc(t)}</p>`).join("")}</div>
    ${s.img ? `<div class="art-img">${img(meta, s.img, s.alt, { sizes: "(max-width: 809px) 100vw, 42vw" })}</div>` : ""}
  </div>`
    )
    .join("");
}

function related(list, meta, heading) {
  if (!list.length) return "";
  return `
<section class="related">
  <h2>${esc(heading)}</h2>
  <div class="related-grid">${list
    .map(
      (p) =>
        `<a class="work-tile" href="/projects/${p.slug}">${img(meta, p.cover, `${p.title} project by Hartzog Interiors`, { sizes: "(max-width: 809px) 100vw, 33vw" })}<span>${esc(p.title)}</span></a>`
    )
    .join("")}</div>
</section>`;
}

// Service and area pages share one layout.
export function article({ content: c, meta, projects, kind, services = [] }) {
  const list =
    kind === "service"
      ? projects.filter((p) => (p.tags || []).includes(c.slug)).slice(0, 6)
      : (c.projects || []).map((s) => projects.find((p) => p.slug === s)).filter(Boolean);
  return `${band(c.heading, c.intro)}
<section class="art">
  <div class="art-hero">${img(meta, c.hero, c.heroAlt, { sizes: "100vw", eager: true })}</div>
  ${textSections(c.sections, meta)}
  ${c.slug === "lake-home-design" ? `<p class="where"><a href="/areas/northern-indiana-lakes">See where we work on the northern Indiana lakes</a></p>` : ""}
  ${c.includes ? `<div class="includes"><h2>What is included</h2><ul>${c.includes.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>${cta()}</div>` : cta()}
</section>
${c.serviceLinks && services.length ? `<p class="where where-band">What we do here: ${services.map((s) => `<a href="/services/${s.slug}">${esc(s.nav)}</a>`).join("")}</p>` : ""}
${related(list, meta, "Projects")}
${c.faq ? faqBlock(c.faq) : ""}`;
}

export function process({ content: c, meta }) {
  return `${band(c.heading, c.intro)}
<section class="art">
  <div class="art-hero">${img(meta, c.img, c.alt, { sizes: "100vw", eager: true })}</div>
  <p class="art-lead">${esc(c.lead)}</p>
  <ol class="steps">${c.steps.map((s, i) => `<li><span>${i + 1}</span><div><h2>${esc(s.h)}</h2><p>${esc(s.p)}</p></div></li>`).join("")}</ol>
  ${cta()}
</section>`;
}

export function investment({ content: c, meta }) {
  return `${band(c.heading, c.intro)}
<section class="art">
  <div class="art-hero">${img(meta, c.img, c.alt, { sizes: "100vw", eager: true })}</div>
  ${textSections(c.sections, meta)}
  ${c.showRates && c.rates ? ratesBlock(c.rates) : ""}
  ${cta()}
</section>`;
}

export function questions({ content: c }) {
  return `${band(c.heading, c.intro)}
<section class="faq faq-page">
  ${c.faq.map((f) => `<details open><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("\n  ")}
  ${cta()}
</section>`;
}

// Written description shown under the gallery title on project pages.
export function projectStory(p, services) {
  if (!p.text) return "";
  const links = (p.tags || [])
    .map((t) => services.find((s) => s.slug === t))
    .filter(Boolean)
    .map((s) => `<a href="/services/${s.slug}">${esc(s.nav)}</a>`)
    .join("");
  return `
  <div class="story">
    <div class="story-text">
      <p class="story-summary">${esc(p.summary)}</p>
      ${p.text.map((t) => `<p>${esc(t)}</p>`).join("")}
    </div>
    <dl class="story-facts">
      ${p.place ? `<dt>Location</dt><dd>${esc(p.place)}</dd>` : ""}
      <dt>Spaces</dt><dd>${p.rooms.map(esc).join(", ")}</dd>
      ${links ? `<dt>Services</dt><dd class="story-links">${links}</dd>` : ""}
    </dl>
  </div>`;
}

// ---------- Blog ----------
const fmtDate = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

export function blogIndex({ content: c, meta, posts }) {
  const list = posts.length
    ? `<div class="post-list">${posts
        .map(
          (p) => `<a class="post-card" href="/blog/${p.slug}">
      ${p.img && meta[p.img] ? img(meta, p.img, p.alt || p.title, { sizes: "(max-width: 809px) 100vw, 33vw" }) : pic(p.imgUrl, p.title)}
      <span class="post-date">${fmtDate(p.date)}</span>
      <h2>${esc(p.title)}</h2>
      <p>${esc(p.summary || "")}</p>
    </a>`
        )
        .join("")}</div>`
    : `<p class="art-lead">${esc(c.empty)}</p>`;
  return `${band(c.heading, c.intro)}
<section class="art blog">${list}</section>`;
}

// Blog posts that started life as a newsletter are stored as the same sections.
const okUrl = (u) => (/^(https?:\/\/|mailto:|tel:|\/)/i.test(String(u || "").trim()) ? String(u).trim() : "");
const rich = (t) => esc(t || "").replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>").replace(/(https?:\/\/[^\s<]+[^\s<.,)])/g, '<a href="$1">$1</a>').replace(/\n/g, "<br>");
const paras = (t) => String(t || "").split(/\n\s*\n/).filter((x) => x.trim()).map((x) => `<p>${rich(x.trim())}</p>`).join("");
const pic = (src, alt) => (okUrl(src) ? `<img src="${esc(okUrl(src))}" alt="${esc(alt || "")}" loading="lazy" decoding="async">` : "");
function webBlock(b) {
  switch (b.type) {
    case "heading": return `<h2>${rich(b.text)}</h2>`;
    case "text": return paras(b.text);
    case "image": return `<figure>${okUrl(b.url) ? `<a href="${esc(okUrl(b.url))}">${pic(b.src, b.alt)}</a>` : pic(b.src, b.alt)}${b.caption ? `<figcaption>${rich(b.caption)}</figcaption>` : ""}</figure>`;
    case "button": return okUrl(b.url) && b.label ? `<p class="cta-row"><a class="btn" href="${esc(okUrl(b.url))}">${esc(b.label)}</a></p>` : "";
    case "project": return `<figure>${pic(b.src, b.title)}</figure><p class="post-date">${esc(b.label || "Featured project")}</p><h2>${esc(b.title || "")}</h2>${paras(b.text)}${okUrl(b.url) ? `<p><a class="post-link" href="${esc(okUrl(b.url))}">See the project</a></p>` : ""}`;
    case "callout": return `<div class="callout"><h3>${rich(b.heading)}</h3>${paras(b.text)}</div>`;
    case "callouts": return `<div class="callouts"><div class="callout"><h3>${rich(b.heading)}</h3>${paras(b.text)}</div><div class="callout"><h3>${rich(b.heading2)}</h3>${paras(b.text2)}</div></div>`;
    case "split": return `<div class="post-split${b.side === "right" ? " flip" : ""}"><div>${pic(b.src, b.alt)}</div><div><h3>${rich(b.heading)}</h3>${paras(b.text)}${okUrl(b.url) && b.label ? `<p><a class="post-link" href="${esc(okUrl(b.url))}">${esc(b.label)}</a></p>` : ""}</div></div>`;
    case "divider": return "<hr>";
    default: return "";
  }
}

export function blogPost({ content: p, meta }) {
  const body = p.blocks
    ? p.blocks.map(webBlock).join("\n    ")
    : (p.body || []).map((t) => (t.startsWith("## ") ? `<h2>${esc(t.slice(3))}</h2>` : `<p>${esc(t)}</p>`)).join("\n    ");
  return `
<article class="post">
  <p class="post-date">${fmtDate(p.date)}</p>
  <h1>${esc(p.pageTitle)}</h1>
  ${p.img && meta[p.img] && !p.blocks ? `<div class="post-hero">${img(meta, p.img, p.alt || p.pageTitle, { sizes: "(max-width: 900px) 100vw, 900px", eager: true })}</div>` : ""}
  <div class="post-body">
    ${body}
  </div>
  <p class="cta-row"><a class="btn" href="/contact">Schedule A Consultation</a> <a class="post-back" href="/blog">All posts</a></p>
</article>`;
}

export function ratesBlock(r) {
  return `<div class="includes rates-public"><h2>${esc(r.heading)}</h2><ul>${r.items
    .map((i) => `<li><strong>${esc(i.price)}</strong> ${esc(i.label)}</li>`)
    .join("")}</ul></div>`;
}
