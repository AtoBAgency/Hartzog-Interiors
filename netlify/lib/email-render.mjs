// Builds the HTML for every email the editor sends. Used twice: by the server
// when sending, and by the editor in the browser for the live preview (the
// build copies this file into /admin/), so both always match.
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const safeUrl = (u) => (/^(https?:\/\/|mailto:|tel:)/i.test(String(u || "").trim()) ? String(u).trim() : "");
const safeColor = (c, fallback = "#1f1f1f") => (/^#[0-9a-f]{6}$/i.test(c || "") ? c : fallback);
const SIZES = { heading: { small: 20, normal: 28, large: 38 }, text: { small: 14, normal: 16, large: 19 } };

export const FONT_STYLES = {
  modern: { label: "Modern (Montserrat)", head: "'Montserrat',Helvetica,Arial,sans-serif", body: "'Montserrat',Helvetica,Arial,sans-serif", headWeight: 300, faces: [["Montserrat", 300, "montserrat-300"], ["Montserrat", 400, "montserrat-400"], ["Montserrat", 700, "montserrat-700"]] },
  elegant: { label: "Elegant (Playfair headings)", head: "'Playfair Display',Georgia,'Times New Roman',serif", body: "Helvetica,Arial,sans-serif", headWeight: 400, faces: [["Playfair Display", 400, "playfair-400"], ["Playfair Display", 700, "playfair-700"]] },
  classic: { label: "Classic (Georgia)", head: "Georgia,'Times New Roman',serif", body: "Georgia,'Times New Roman',serif", headWeight: 400, faces: [] },
};

// Fills {first_name} and friends, then turns plain text into safe HTML:
// line breaks kept, **bold**, and web addresses made clickable.
function rich(text, vars) {
  const filled = String(text || "").replace(/\{(first_name|name|project)\}/g, (_, k) => (vars && vars[k]) || "");
  return esc(filled)
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(/(https?:\/\/[^\s<]+[^\s<.,)])/g, '<a href="$1" style="color:inherit">$1</a>')
    .replace(/\n/g, "<br>");
}

// A solid box in the accent colour with light text, like a magazine pull-out.
function box(heading, text, o, own) {
  return `<td style="background:${safeColor(own, o.color)};padding:20px 22px"><div style="font-family:${o.f.head};font-weight:700;font-size:18px;line-height:1.3;color:#ffffff">${rich(heading, o.vars)}</div>${text ? `<div style="font-family:${o.f.body};font-size:14px;line-height:1.6;color:#ffffff;opacity:.92;padding-top:8px">${rich(text, o.vars)}</div>` : ""}</td>`;
}

function blockHtml(b, o) {
  const { f, color, vars, reviewUrl } = o;
  const pad = "padding:0 36px";
  switch (b.type) {
    case "heading":
      return `<tr><td style="${pad};padding-top:26px;padding-bottom:6px;font-family:${f.head};font-weight:${f.headWeight};font-size:${SIZES.heading[b.size] || 28}px;line-height:1.25;color:${safeColor(b.color)};text-align:${b.align === "center" ? "center" : "left"}">${rich(b.text, vars)}</td></tr>`;
    case "text":
      return String(b.text || "").split(/\n\s*\n/).filter((p) => p.trim()).map((p) => `<tr><td style="${pad};padding-top:10px;padding-bottom:6px;font-family:${f.body};font-size:${SIZES.text[b.size] || 16}px;line-height:1.65;color:${safeColor(b.color, "#303030")};text-align:${b.align === "center" ? "center" : "left"}">${rich(p.trim(), vars)}</td></tr>`).join("");
    case "image": {
      const src = safeUrl(b.src); if (!src) return "";
      const pic = `<img src="${esc(src)}" alt="${esc(b.alt || "")}" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0">`;
      const link = safeUrl(b.url);
      return `<tr><td style="padding:18px 0 ${b.caption ? 6 : 12}px">${link ? `<a href="${esc(link)}">${pic}</a>` : pic}</td></tr>` + (b.caption ? `<tr><td style="${pad};padding-bottom:12px;font-family:${f.body};font-size:13px;line-height:1.5;color:#8a8a8a;text-align:center">${rich(b.caption, vars)}</td></tr>` : "");
    }
    case "button": {
      const url = safeUrl(b.url); if (!url || !b.label) return "";
      return `<tr><td align="center" style="${pad};padding-top:18px;padding-bottom:18px"><a href="${esc(url)}" style="display:inline-block;background:${safeColor(b.color, color)};color:#ffffff;font-family:${f.body};font-size:15px;font-weight:700;letter-spacing:.04em;text-decoration:none;padding:14px 28px">${esc(b.label)}</a></td></tr>`;
    }
    case "project": {
      const url = safeUrl(b.url), src = safeUrl(b.src);
      const pic = src ? `<img src="${esc(src)}" alt="${esc(b.title || "")}" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0">` : "";
      return `<tr><td style="padding-top:18px">${url && pic ? `<a href="${esc(url)}">${pic}</a>` : pic}</td></tr>
<tr><td style="${pad};padding-top:18px;font-family:${f.body};font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#8a8a8a">${esc(b.label || "Featured project")}</td></tr>
<tr><td style="${pad};padding-top:4px;font-family:${f.head};font-weight:${f.headWeight};font-size:24px;line-height:1.3;color:#1f1f1f">${esc(b.title || "")}</td></tr>
${b.text ? `<tr><td style="${pad};padding-top:8px;font-family:${f.body};font-size:16px;line-height:1.65;color:#303030">${rich(b.text, vars)}</td></tr>` : ""}
${url ? `<tr><td style="${pad};padding-top:14px;padding-bottom:14px"><a href="${esc(url)}" style="font-family:${f.body};font-size:14px;font-weight:700;letter-spacing:.04em;color:#1f1f1f;text-decoration:underline">See the project</a></td></tr>` : ""}`;
    }
    case "callout":
      return `<tr><td style="padding:14px 36px" class="pad"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${box(b.heading, b.text, o, b.color)}</tr></table></td></tr>`;
    case "callouts":
      return `<tr><td style="padding:14px 28px" class="pad"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td class="col" width="50%" valign="top" style="padding:0 8px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${box(b.heading, b.text, o, b.color)}</tr></table></td>
<td class="col" width="50%" valign="top" style="padding:0 8px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${box(b.heading2, b.text2, o, b.color)}</tr></table></td>
</tr></table></td></tr>`;
    case "split": {
      const src = safeUrl(b.src), url = safeUrl(b.url);
      const pic = `<td class="col" width="50%" valign="top" style="padding:0 8px 12px">${src ? `<img src="${esc(src)}" alt="${esc(b.alt || "")}" width="272" style="display:block;width:100%;height:auto;border:0">` : ""}</td>`;
      const txt = `<td class="col" width="50%" valign="top" style="padding:0 8px 12px"><div style="font-family:${f.head};font-weight:700;font-size:20px;line-height:1.25;color:#1f1f1f;text-transform:uppercase;letter-spacing:.02em">${rich(b.heading, vars)}</div><div style="font-family:${f.body};font-size:15px;line-height:1.6;color:#303030;padding-top:8px">${rich(b.text, vars)}</div>${url && b.label ? `<div style="padding-top:10px"><a href="${esc(url)}" style="font-family:${f.body};font-size:14px;font-weight:700;color:#1f1f1f;text-decoration:underline">${esc(b.label)}</a></div>` : ""}</td>`;
      return `<tr><td style="padding:14px 28px" class="pad"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${b.side === "right" ? txt + pic : pic + txt}</tr></table></td></tr>`;
    }
    case "divider":
      return `<tr><td style="${pad};padding-top:22px;padding-bottom:10px"><div style="border-top:1px solid #dcd5cc;font-size:0;line-height:0">&nbsp;</div></td></tr>`;
    case "review": {
      // Every star opens the same Google review page; the rating itself is chosen on Google.
      const url = safeUrl(reviewUrl); if (!url) return "";
      const stars = [1, 2, 3, 4, 5].map(() => `<a href="${esc(url)}" style="text-decoration:none;color:#e0a526;font-size:38px;line-height:1;padding:0 3px">&#9733;</a>`).join("");
      return `<tr><td align="center" style="${pad};padding-top:18px">${stars}</td></tr>
<tr><td align="center" style="${pad};padding-top:6px;font-family:${f.body};font-size:13px;color:#8a8a8a">${esc(b.note || "Tap a star to leave your review on Google")}</td></tr>
<tr><td align="center" style="${pad};padding-top:14px;padding-bottom:18px"><a href="${esc(url)}" style="display:inline-block;background:${color};color:#ffffff;font-family:${f.body};font-size:15px;font-weight:700;letter-spacing:.04em;text-decoration:none;padding:14px 28px">${esc(b.label || "Leave a Google review")}</a></td></tr>`;
    }
    default:
      return "";
  }
}

// email: { subject, preheader, blocks }   design: { font, color }
// site:  { url, name, address, facebook, instagram }   opts: { vars, unsubUrl, reviewUrl, marketing }
export function renderEmail(email, design, site, opts = {}) {
  const f = FONT_STYLES[(design && design.font) || "modern"] || FONT_STYLES.modern;
  const color = safeColor(design && design.color);
  const base = String(site.url || "").replace(/\/$/, "");
  const faces = f.faces.map(([fam, w, file]) => `@font-face{font-family:'${fam}';font-style:normal;font-weight:${w};src:url('${base}/fonts/${file}.woff2') format('woff2')}`).join("");
  const rows = (email.blocks || []).map((b) => blockHtml(b, { f, color, vars: opts.vars, reviewUrl: opts.reviewUrl })).join("\n");
  const logo = (w) => `<a href="${esc(base)}"><img src="${esc(base)}/img/logo-stacked.png" alt="${esc(site.name || "")}" width="${w}" style="display:inline-block;width:${w}px;height:auto;border:0"></a>`;
  const m = email.masthead;
  // Masthead: a thin line with the name and date, then a large title, like the front page of a printed newsletter.
  const head = m && m.on
    ? `<tr><td class="pad" style="padding:26px 36px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="font-family:${f.body};font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#1f1f1f;border-bottom:2px solid #1f1f1f;padding-bottom:8px">${esc(m.kicker || site.name || "")}</td><td align="right" style="font-family:${f.body};font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#1f1f1f;border-bottom:2px solid #1f1f1f;padding-bottom:8px">${esc(m.date || "")}</td></tr></table></td></tr>
<tr><td class="pad mast" style="padding:14px 36px 8px;font-family:${f.head};font-weight:700;font-size:54px;line-height:1.05;letter-spacing:.06em;text-transform:uppercase;color:#1f1f1f">${esc(m.title || "Newsletter")}</td></tr>`
    : `<tr><td align="center" style="padding:30px 36px 14px">${logo(150)}</td></tr>`;
  const social = [["Website", base], ["Instagram", site.instagram], ["Facebook", site.facebook]].filter((x) => safeUrl(x[1])).map((x) => `<a href="${esc(x[1])}" style="color:#8a8a8a;text-decoration:underline">${x[0]}</a>`).join(" &nbsp;·&nbsp; ");
  const unsub = opts.marketing !== false && opts.unsubUrl ? `<br><a href="${esc(opts.unsubUrl)}" style="color:#8a8a8a;text-decoration:underline">Unsubscribe</a>` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(email.subject || "")}</title><style>${faces}body{margin:0}img{max-width:100%}@media (max-width:620px){.pad{padding-left:16px!important;padding-right:16px!important}.col{display:block!important;width:100%!important;box-sizing:border-box}.mast{font-size:38px!important}}</style></head>
<body style="margin:0;padding:0;background:#f6f1ee">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(email.preheader || "")}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f6f1ee"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff">
${head}
${rows}
<tr><td style="padding:22px 0 0;font-size:0;line-height:0">&nbsp;</td></tr>
</table>
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px">${m && m.on ? `<tr><td align="center" style="padding:20px 20px 0">${logo(90)}</td></tr>` : ""}<tr><td align="center" style="padding:18px 20px 0;font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:1.7;color:#8a8a8a">${social}<br>${esc(site.address || "")}${unsub}</td></tr></table>
</td></tr></table>
</body></html>`;
}

// Plain-text version, sent alongside the HTML.
export function renderText(email, site, opts = {}) {
  const v = opts.vars || {};
  const fill = (t) => String(t || "").replace(/\{(first_name|name|project)\}/g, (_, k) => v[k] || "").replace(/\*\*/g, "");
  const parts = (email.blocks || []).map((b) => {
    if (b.type === "heading") return fill(b.text).toUpperCase();
    if (b.type === "text") return fill(b.text);
    if (b.type === "button") return `${b.label}: ${b.url}`;
    if (b.type === "project") return `${b.title}\n${fill(b.text)}\n${b.url || ""}`;
    if (b.type === "review" && opts.reviewUrl) return `Leave a Google review: ${opts.reviewUrl}`;
    if (b.type === "callout") return `${fill(b.heading)}\n${fill(b.text)}`;
    if (b.type === "callouts") return `${fill(b.heading)}\n${fill(b.text)}\n\n${fill(b.heading2)}\n${fill(b.text2)}`;
    if (b.type === "split") return `${fill(b.heading).toUpperCase()}\n${fill(b.text)}${b.url ? "\n" + b.url : ""}`;
    if (b.type === "divider") return "----------";
    return "";
  }).filter(Boolean);
  return parts.join("\n\n") + `\n\n--\n${site.address || ""}` + (opts.marketing !== false && opts.unsubUrl ? `\nUnsubscribe: ${opts.unsubUrl}` : "");
}

// Turns a simple written message (the status, review and check-in emails) into blocks.
// A line containing only {review_link} becomes the row of stars and the review button.
export function textToBlocks(body) {
  const blocks = [];
  let buf = [];
  const flush = () => { if (buf.length) { blocks.push({ type: "text", text: buf.join("\n\n") }); buf = []; } };
  for (const p of String(body || "").split(/\n\s*\n/)) {
    if (p.trim() === "{review_link}") { flush(); blocks.push({ type: "review" }); } else if (p.trim()) buf.push(p.trim());
  }
  flush();
  return blocks;
}
