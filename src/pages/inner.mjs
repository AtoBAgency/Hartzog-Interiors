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

export function services({ content: c, meta }) {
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
      </div>
      <div class="svc-img svc-img-${b.id}">${img(meta, b.img, b.alt, { sizes: "(max-width: 809px) 90vw, 36vw" })}</div>
    </div>
  </div>`
    )
    .join("");
  return `${band(c.heading, c.intro)}
<section class="svcs">${blocks}
</section>`;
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

export function project({ content: p, meta }) {
  let n = 0;
  const rows = p.rows
    .map((row, r) => {
      const cells = row
        .map((name, i) => {
          n += 1;
          const sizes = row.length === 1 ? "100vw" : `(max-width: 809px) 100vw, ${Math.round(100 / row.length)}vw`;
          return `<div class="shot" style="--ar:${p.ratios[r][i]}">${img(meta, name, `${p.title} by Hartzog Interiors, photo ${n}`, { sizes, eager: n === 1 })}</div>`;
        })
        .join("");
      return `<div class="row row-${row.length}">${cells}</div>`;
    })
    .join("\n  ");
  return `
<section class="project">
  <h1>${esc(p.title)}</h1>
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
