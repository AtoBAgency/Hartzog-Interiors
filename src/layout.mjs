// Shared page shell: <head>, top bar, header, contact section, footer.
export const esc = (s = "") =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Responsive image. `meta` is public/img/_meta.json; `sizes` is the CSS sizes hint.
export function img(meta, name, alt, { sizes = "100vw", cls = "", eager = false } = {}) {
  const m = meta[name];
  if (!m) { console.warn(`Missing image skipped: ${name}`); return ""; }
  const ext = m.ext || "webp";
  const srcset = m.widths.map((w) => `/img/${name}-${w}.${ext} ${w}w`).join(", ");
  const largest = m.widths[m.widths.length - 1];
  // Where the photo sits inside a cropped frame, set in the editor (left-right %, up-down %).
  const pos = Array.isArray(m.pos) && m.pos.length === 2 ? ` style="object-position:${Math.min(100, Math.max(0, Number(m.pos[0]) || 0))}% ${Math.min(100, Math.max(0, Number(m.pos[1]) || 0))}%"` : "";
  return `<img src="/img/${name}-${largest}.${ext}" srcset="${srcset}" sizes="${sizes}" width="${m.w}" height="${m.h}" alt="${esc(alt)}"${pos}${cls ? ` class="${cls}"` : ""}${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;
}

// URL of an image at (or just above) the wanted width, for share previews.
export function imgUrl(meta, name, want = 1400) {
  const m = meta[name];
  if (!m) return null;
  const w = m.widths.find((x) => x >= want) || m.widths[m.widths.length - 1];
  return `/img/${name}-${w}.${m.ext || "webp"}`;
}

function announcementBar(site) {
  const a = site.announcement;
  if (!a || !a.on || !a.text) return "";
  const link = a.href && a.linkLabel ? ` <a href="${esc(a.href)}">${esc(a.linkLabel)}</a>` : "";
  return `<div class="announce" role="region" aria-label="Announcement"><p>${esc(a.text)}${link}</p></div>\n`;
}

function businessJsonLd(site) {
  return {
    "@context": "https://schema.org",
    "@type": ["HomeAndConstructionBusiness", "LocalBusiness"],
    "@id": `${site.url}/#business`,
    name: site.name,
    url: site.url,
    image: `${site.url}/img/hero-1-1200.jpg`,
    logo: `${site.url}/img/logo-stacked.png`,
    email: site.email,
    telephone: site.phoneHref,
    address: {
      "@type": "PostalAddress",
      streetAddress: site.address.street,
      addressLocality: site.address.city,
      addressRegion: site.address.stateCode,
      postalCode: site.address.zip,
      addressCountry: "US",
    },
    geo: { "@type": "GeoCoordinates", latitude: site.geo.lat, longitude: site.geo.lng },
    openingHoursSpecification: [
      { "@type": "OpeningHoursSpecification", dayOfWeek: site.hours.days, opens: site.hours.opens, closes: site.hours.closes },
    ],
    areaServed: [{ "@type": "City", name: "Fort Wayne" }, { "@type": "AdministrativeArea", name: "Northeast Indiana" }],
    sameAs: [site.social.facebook, site.social.instagram.split("?")[0]],
    founder: { "@type": "Person", name: site.founder },
    foundingDate: site.founded,
    hasMap: site.mapsUrl,
    knowsAbout: ["Interior design", "Home remodeling", "Kitchen remodeling", "Bathroom remodeling", "Custom cabinetry", "Lake home design", "Home furnishing and styling"],
  };
}

export function contactForm() {
  return `<form class="contact-form" name="contact" method="POST" action="/thank-you" data-netlify="true" netlify-honeypot="company-website">
        <input type="hidden" name="form-name" value="contact">
        <p class="hp" aria-hidden="true"><label>Leave this field empty <input name="company-website" tabindex="-1" autocomplete="off"></label></p>
        <label><span>Name</span><input type="text" name="name" placeholder="Your name" autocomplete="name" required></label>
        <label><span>Email</span><input type="email" name="email" placeholder="Email address" autocomplete="email" required></label>
        <label><span>Phone Number</span><input type="tel" name="phone" placeholder="Phone Number" autocomplete="tel"></label>
        <label><span>Address</span><input type="text" name="address" placeholder="Address of Project" autocomplete="street-address"></label>
        <label><span>Budget</span><input type="text" name="budget" placeholder="$5000 - $10,000"></label>
        <label><span>Subject</span><input type="text" name="subject" placeholder="Subject"></label>
        <label class="full"><span>Message</span><textarea name="message" placeholder="Message" required></textarea></label>
        <button type="submit">Submit</button>
      </form>`;
}

function connectSection(site) {
  const a = site.address;
  return `
<section class="connect" id="contact">
  <div class="connect-inner">
    <aside class="connect-side">
      <img class="logo-stacked" src="/img/logo-stacked.png" width="500" height="500" alt="${esc(site.name)} logo" loading="lazy">
      <h3>${esc(site.connect.sideHeading)}</h3>
      <p class="side-email"><a href="mailto:${site.email}">${site.email}</a></p>
      <hr class="m-only">
      <p class="side-phone"><a href="tel:${site.phoneHref}">${site.phone}</a></p>
      <hr>
      <p><a href="${site.mapsUrl}" target="_blank" rel="noopener">${esc(a.street)}<br>${esc(a.city)}, ${esc(a.state)} ${a.zip}</a></p>
      <hr>
      <p>${site.hours.display.map(esc).join("<br>")}</p>
      <hr>
      <p class="side-social">
        <a href="${site.social.instagram}" target="_blank" rel="noopener" aria-label="Hartzog Interiors on Instagram"><img src="/img/icon-instagram.png" width="50" height="50" alt="" loading="lazy"></a>
        <a href="${site.social.facebook}" target="_blank" rel="noopener" aria-label="Hartzog Interiors on Facebook"><img src="/img/icon-facebook.png" width="50" height="50" alt="" loading="lazy"></a>
      </p>
    </aside>
    <div class="connect-main">
      <h2 class="display">${esc(site.connect.heading)}</h2>
      <div class="rule rule-center"></div>
      <p class="connect-intro">${esc(site.connect.intro)}</p>
      ${contactForm()}
    </div>
  </div>
</section>`;
}

export function page({ site, meta, path, title, description, ogImage, body, jsonLd = [], bodyClass = "", header = "inner", connect = true, noindex = false, lead = false }) {
  const canonical = site.url + (path === "/" ? "/" : path);
  const og = site.url + (ogImage || "/img/hero-1-1200.jpg");
  const ld = [businessJsonLd(site), ...jsonLd];
  const link = (n) => `<a href="${n.href}"${path === n.href || (n.href === "/work" && path.startsWith("/projects/")) ? ' aria-current="page"' : ""}>${esc(n.label)}</a>`;
  const nav = site.nav.map(link).join("");
  const navInner = site.navInner.map(link).join("");
  const headerHtml = header === "home"
    ? `<div class="topbar">
  <div class="topbar-social">
    <a href="${site.social.facebook}" target="_blank" rel="noopener" aria-label="Hartzog Interiors on Facebook"><img src="/img/icon-facebook-sm.png" width="24" height="24" alt=""></a>
    <a href="${site.social.instagram}" target="_blank" rel="noopener" aria-label="Hartzog Interiors on Instagram"><img src="/img/icon-instagram-sm.png" width="24" height="24" alt=""></a>
  </div>
  <a class="topbar-contact" href="#contact">Contact Us</a>
</div>
<header class="site-header">
  <a class="logo" href="/" aria-label="${esc(site.name)} home"><img src="/img/logo-wide.png" width="590" height="170" alt="${esc(site.name)}"></a>
  <button class="menu-toggle" aria-label="Menu" aria-expanded="false" aria-controls="site-nav"><span></span><span></span><span></span></button>
  <nav class="site-nav" id="site-nav" aria-label="Main">${nav}<a class="nav-contact" href="#contact">Contact Us</a></nav>
</header>`
    : `<header class="bar-header">
  <a class="bar-logo" href="/" aria-label="${esc(site.name)} home"><img src="/img/logo-footer.png" width="590" height="170" alt="${esc(site.name)}"></a>
  <button class="menu-toggle" aria-label="Menu" aria-expanded="false" aria-controls="site-nav"><span></span><span></span><span></span></button>
  <nav class="bar-nav" id="site-nav" aria-label="Main">${navInner}</nav>
</header>`;
  const year = new Date().getFullYear();
  const clean = (v) => String(v || "").replace(/[^A-Za-z0-9-]/g, "");
  const ads = clean(site.tracking && site.tracking.googleAds);
  const pixel = clean(site.tracking && site.tracking.metaPixel);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">${noindex ? '\n<meta name="robots" content="noindex">' : ""}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${og}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${og}">
<link rel="icon" href="/img/logo-stacked.png" type="image/png">
<link rel="preload" href="/fonts/montserrat-100.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/montserrat-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/css/site.css">
${ld.map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join("\n")}
<script async src="https://www.googletagmanager.com/gtag/js?id=${site.ga4}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${site.ga4}');${ads ? `gtag('config','${ads}');` : ""}${lead ? "gtag('event','generate_lead',{form_name:'contact'});" : ""}</script>${pixel ? `
<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${pixel}');fbq('track','PageView');${lead ? "fbq('track','Lead');" : ""}</script>` : ""}
</head>
<body${bodyClass ? ` class="${bodyClass}"` : ""}>
<a class="skip" href="#main">Skip to content</a>
${announcementBar(site)}${headerHtml}
<main id="main">
${body}
${connect ? connectSection(site) : ""}
</main>
<nav class="footer-links" aria-label="More">${(site.footerLinks || []).map((l) => `<a href="${l.href}">${esc(l.label)}</a>`).join("")}</nav>
<footer class="site-footer">
  <a class="footer-logo" href="/"><img src="/img/logo-footer.png" width="590" height="170" alt="${esc(site.name)}" loading="lazy"></a>
  <a class="footer-email" href="mailto:${site.email}">${site.email}</a>
  <span class="footer-copy">${esc(site.copyright)}, ${year}</span>
</footer>
<script src="/js/site.js" defer></script>
</body>
</html>
`;
}
