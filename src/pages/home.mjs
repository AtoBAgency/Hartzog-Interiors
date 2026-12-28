import { esc, img } from "../layout.mjs";

export default function home({ content: c, meta }) {
  const slides = c.hero
    .map(
      (s, i) =>
        `<div class="slide${i === 0 ? " is-active" : ""}" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${c.hero.length}">${img(meta, s.img, s.alt, { sizes: "100vw", eager: i === 0 })}</div>`
    )
    .join("");
  const dots = c.hero
    .map((_, i) => `<button type="button" class="dot${i === 0 ? " is-active" : ""}" aria-label="Show photo ${i + 1}"></button>`)
    .join("");
  const tiles = c.services.tiles
    .map(
      (t) =>
        `<a class="tile" href="${t.href}">${img(meta, t.img, t.alt, { sizes: "(max-width: 809px) 100vw, 34vw" })}<span>${esc(t.label)}</span></a>`
    )
    .join("");

  return `
<section class="hero" aria-roledescription="carousel" aria-label="Featured projects">
  <div class="slides">${slides}</div>
  <button type="button" class="hero-arrow prev" aria-label="Previous photo"><svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" aria-hidden="true"><path fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M22.5 12.5 15 20l7.5 7.5"/></svg></button>
  <button type="button" class="hero-arrow next" aria-label="Next photo"><svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" aria-hidden="true"><path fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.5 12.5 25 20l-7.5 7.5"/></svg></button>
  <div class="hero-dots">${dots}</div>
</section>

<section class="intro">
  <h1>${esc(c.intro.heading)}</h1>
  <p>${esc(c.intro.text)}</p>
  ${c.serviceLinks ? `<p class="intro-links">${c.serviceLinks.map((l) => `<a href="${l.href}">${esc(l.label)}</a>`).join("")}</p>` : ""}
</section>

<section class="services">
  <h2 class="display">${esc(c.services.heading)}</h2>
  <div class="rule rule-center rule-strong"></div>
  <div class="tiles">${tiles}</div>
</section>

<section class="about">
  <div class="about-inner">
    <div class="about-text">
      <h2 class="display">${esc(c.about.heading)}</h2>
      <div class="rule"></div>
      <h3>${esc(c.about.subheading)}</h3>
      <div class="about-img about-img-mobile">${img(meta, c.about.img, c.about.alt, { sizes: "90vw" })}</div>
      <p>${esc(c.about.text)}</p>
      <a class="btn" href="${c.about.button.href}">${esc(c.about.button.label)}</a>
    </div>
    <div class="about-img about-img-desktop">${img(meta, c.about.img, c.about.alt, { sizes: "42vw" })}</div>
  </div>
</section>`;
}
