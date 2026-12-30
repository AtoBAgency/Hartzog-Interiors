// Shared code for the editor's Clients and Emails tabs.
// Client records live in Netlify Blobs (private), never in the repository.
// Email goes out through Resend once two settings exist in Netlify:
//   RESEND_API_KEY   the API key from the Resend account
//   EMAIL_FROM       for example: Hartzog Interiors <hello@hartzoginteriors.com>
import { getStore } from "@netlify/blobs";
import { randomBytes, randomUUID } from "node:crypto";
import { renderEmail, renderText, textToBlocks } from "./email-render.mjs";

export const clientsStore = () => getStore("crm-clients");
export const configStore = () => getStore("crm-config");
export const imageStore = () => getStore("crm-images");
export const fileStore = () => getStore("crm-files");
export const newId = () => randomUUID();
export const newToken = () => randomBytes(16).toString("hex");
export const emailReady = () => !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
export const siteUrl = () => (process.env.URL || "https://hartzoginteriors.com").replace(/\/$/, "");
export const daysSince = (iso) => (Date.now() - new Date(iso).getTime()) / 86400000;

const SIGN = "\n\nWarmly,\nKatie Hartzog\nHartzog Interiors";
export const DEFAULTS = {
  statuses: [
    { id: "lead", label: "New lead" },
    { id: "pending", label: "Pending project" },
    { id: "progress", label: "Project in progress" },
    { id: "complete", label: "Project complete" },
    { id: "closed", label: "Not moving forward" },
  ],
  replyTo: "info@hartzoginteriors.com",
  address: "Hartzog Interiors, 1116 East State Blvd, Fort Wayne, Indiana 46805",
  reviewUrl: "",
  design: { font: "modern", color: "#1f1f1f" },
  // The email used by "Send request" on the Google reviews tab.
  review: { subject: "Would you share your experience?", body: "Hi {first_name},\n\nNow that you have had some time to enjoy {project}, would you be willing to leave us a short Google review? It only takes a minute and it helps other homeowners find us.\n\n{review_link}\n\nThank you so much." + SIGN },
  // Starter campaigns. Every one begins switched off, so nothing is sent until the wording has been approved.
  campaigns: [
    { id: "welcome", name: "New project welcome", on: false, trigger: { type: "status", status: "pending" }, days: [1, 2, 3, 4, 5], hour: 10, exitOnStatus: false, steps: [
      { type: "email", subject: "Next steps for your project", body: "Hi {first_name},\n\nThank you for choosing Hartzog Interiors. We are getting everything ready for {project} and will be in touch shortly with next steps and timing.\n\nIf you have questions in the meantime, just reply to this email." + SIGN },
    ] },
    { id: "underway", name: "Project underway", on: false, trigger: { type: "status", status: "progress" }, days: [1, 2, 3, 4, 5], hour: 10, exitOnStatus: false, steps: [
      { type: "email", subject: "Your project is underway", body: "Hi {first_name},\n\nGood news: {project} is officially underway. We will keep you posted at each stage, and you can reply to this email any time with questions." + SIGN },
    ] },
    { id: "after", name: "After a project is complete", on: false, trigger: { type: "status", status: "complete" }, days: [2, 3, 4], hour: 10, exitOnStatus: true, steps: [
      { type: "email", subject: "Your project is complete", body: "Hi {first_name},\n\nIt was a pleasure working with you on {project}. We hope you love the finished space as much as we do.\n\nIf anything needs attention as you settle in, reply to this email and we will take care of it." + SIGN },
      { type: "wait", days: 7 },
      { type: "email", subject: "Would you share your experience?", body: "Hi {first_name},\n\nNow that you have had some time to enjoy {project}, would you be willing to leave us a short Google review? It only takes a minute and it helps other homeowners find us.\n\n{review_link}\n\nThank you so much." + SIGN },
      { type: "wait", days: 83 },
      { type: "email", subject: "Checking in on your home", body: "Hi {first_name},\n\nIt has been a few months since we finished {project}, and we wanted to check in. How is everything holding up? If there is anything you would like adjusted, or a next room you have been thinking about, we would love to hear from you." + SIGN },
    ] },
  ],
};

export async function loadSettings() {
  const saved = (await configStore().get("settings", { type: "json" })) || {};
  const s = { ...DEFAULTS, ...saved };
  s.review = { subject: (saved.review && saved.review.subject) || DEFAULTS.review.subject, body: (saved.review && saved.review.body) || DEFAULTS.review.body };
  s.campaigns = Array.isArray(saved.campaigns) ? saved.campaigns : DEFAULTS.campaigns;
  delete s.statusEmails; delete s.checkin;
  s.design = { ...DEFAULTS.design, ...(saved.design || {}) };
  if (!Array.isArray(s.statuses) || !s.statuses.some((x) => x.id === "complete")) s.statuses = DEFAULTS.statuses;
  if (!s.reviewUrl) s.reviewUrl = writeReviewUrl();
  return s;
}

// Every client has a list of projects (newest first). The first one is the "current"
// project and sets the status shown in the client list.
export function normalize(c) {
  if (!c) return c;
  if (!Array.isArray(c.projects)) {
    c.projects = [{ id: newId(), name: c.project || "", status: c.status || "lead", completedAt: c.completedAt || "", sent: c.sent || {}, history: c.history || [], budget: 0, billed: 0, notes: "" }];
  }
  const cur = c.projects[0];
  c.status = cur ? cur.status : c.status || "lead";
  c.project = cur ? cur.name : "";
  return c;
}
export async function getClient(id) { return normalize(await clientsStore().get(String(id), { type: "json" })); }
export async function listClients() {
  const store = clientsStore();
  const { blobs } = await store.list();
  return (await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })))).filter(Boolean).map(normalize);
}

// ---------- Google reviews (Places API). Needs GOOGLE_PLACES_API_KEY and GOOGLE_PLACE_ID in Netlify. ----------
export const reviewsReady = () => !!(process.env.GOOGLE_PLACES_API_KEY && process.env.GOOGLE_PLACE_ID);
export const writeReviewUrl = () => (process.env.GOOGLE_PLACE_ID ? `https://search.google.com/local/writereview?placeid=${encodeURIComponent(process.env.GOOGLE_PLACE_ID)}` : "");
// Google only hands out a handful of reviews per request, so each one seen is kept;
// over time this builds the full list and shows when each new review arrived.
export async function refreshReviews(force = false) {
  const store = configStore();
  const cache = (await store.get("reviews", { type: "json" })) || { items: {} };
  if (!reviewsReady()) return { connected: false };
  if (!force && cache.fetchedAt && daysSince(cache.fetchedAt) < 0.25) return { connected: true, ...cache };
  const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(process.env.GOOGLE_PLACE_ID)}`, {
    headers: { "X-Goog-Api-Key": process.env.GOOGLE_PLACES_API_KEY, "X-Goog-FieldMask": "rating,userRatingCount,googleMapsUri,reviews" },
  });
  if (!res.ok) { console.error("Places error", res.status, await res.text()); return { connected: true, ...cache, error: `Google did not answer (${res.status}).` }; }
  const d = await res.json();
  const first = !cache.fetchedAt, now = new Date().toISOString();
  for (const r of d.reviews || []) {
    const id = r.name || `${r.authorAttribution?.displayName}|${r.publishTime}`;
    cache.items[id] = {
      id, rating: r.rating || 0, text: (r.originalText?.text || r.text?.text || "").slice(0, 4000),
      author: r.authorAttribution?.displayName || "A Google user", at: r.publishTime || now, url: r.googleMapsUri || "",
      seen: (cache.items[id] && cache.items[id].seen) || (first ? r.publishTime || now : now),
    };
  }
  Object.assign(cache, { fetchedAt: now, rating: d.rating || 0, count: d.userRatingCount || 0, mapsUrl: d.googleMapsUri || "" });
  await store.setJSON("reviews", cache);
  return { connected: true, ...cache };
}

const SITE = { name: "Hartzog Interiors", instagram: "https://www.instagram.com/hartzoginteriors/", facebook: "https://www.facebook.com/hartzoginteriors/" };
export const siteInfo = (settings) => ({ ...SITE, url: siteUrl(), address: settings.address, instagram: settings.instagram || SITE.instagram, facebook: settings.facebook || SITE.facebook });
export const unsubUrl = (client) => `${siteUrl()}/.netlify/functions/unsubscribe?id=${encodeURIComponent(client.id)}&t=${encodeURIComponent(client.token || "")}`;

// Finishes one email for one client. `email` is { subject, preheader, blocks }.
export function buildMessage(email, client, settings, { marketing = true } = {}) {
  const first = (client.name || "").trim().split(/\s+/)[0] || "there";
  const vars = { first_name: first, name: client.name || "", project: client.project || "your project" };
  const opts = { vars, unsubUrl: unsubUrl(client), reviewUrl: settings.reviewUrl, marketing };
  const fill = (t) => String(t || "").replace(/\{(first_name|name|project)\}/g, (_, k) => vars[k]);
  const msg = {
    from: process.env.EMAIL_FROM, to: [client.email], subject: fill(email.subject),
    html: renderEmail(email, settings.design, siteInfo(settings), opts),
    text: renderText(email, siteInfo(settings), opts),
  };
  if (settings.replyTo) msg.reply_to = settings.replyTo;
  if (marketing) msg.headers = { "List-Unsubscribe": `<${opts.unsubUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
  return msg;
}
// The written emails (status, review, check-in) use the same design as the newsletter.
export const buildEmail = (tpl, client, settings, o) => buildMessage({ subject: tpl.subject, blocks: tpl.blocks && tpl.blocks.length ? tpl.blocks : textToBlocks(tpl.body) }, client, settings, o);
// Adds a campaign email's attached files (kept in private storage) to a finished message.
export async function withAttachments(msg, tpl) {
  const list = (tpl.attachments || []).slice(0, 3);
  if (!list.length) return msg;
  const files = await Promise.all(list.map(async (a) => ({ filename: a.name, content: await fileStore().get(a.id) })));
  const ok = files.filter((f) => f.content);
  return ok.length ? { ...msg, attachments: ok } : msg;
}
export const isReviewEmail = (tpl) => /\{review_link\}/.test(tpl.body || "") || (tpl.blocks || []).some((b) => b.type === "review");

// Sends up to a few hundred messages, 100 per request. Returns how many were accepted.
export async function sendEmails(messages) {
  if (!emailReady()) throw new Error("Email is not connected yet.");
  let sent = 0;
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    const one = chunk.length === 1;
    const res = await fetch("https://api.resend.com/emails" + (one ? "" : "/batch"), {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify(one ? chunk[0] : chunk),
    });
    if (!res.ok) { console.error("Resend error", res.status, await res.text()); throw new Error(`The email service refused the message (${res.status}).`); }
    sent += chunk.length;
  }
  return sent;
}

export const canEmail = (c) => !!c.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email) && !c.optOut;
export function logSend(client, project, kind, subject) {
  const at = new Date().toISOString();
  if (project) project.sent = { ...(project.sent || {}), [kind]: at };
  client.log = [{ at, kind, subject, project: project ? project.name : "" }, ...(client.log || [])].slice(0, 60);
}
// A client record seen "through" one project, for filling {project} in an email.
export const forProject = (c, p) => ({ ...c, project: (p && p.name) || "your project" });

// ---------- Drip campaigns ----------
// A campaign is a trigger plus a list of steps (wait N days, send an email). A client is
// "enrolled" for one of their projects and moves through the steps one at a time.
const TZ = "America/Indiana/Indianapolis";
function localNow(now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", hour: "numeric", hour12: false }).formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  return { day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday), hour: Number(parts.hour) % 24 };
}
// Emails that follow a wait only go out on the campaign's chosen days, from its chosen hour until 8pm.
export function inWindow(camp, now) {
  const { day, hour } = localNow(now);
  const days = Array.isArray(camp.days) && camp.days.length ? camp.days : [1, 2, 3, 4, 5];
  return days.includes(day) && hour >= (camp.hour ?? 10) && hour < 20;
}
export function enroll(c, camp, p) {
  c.enrollments = c.enrollments || [];
  const pid = p ? p.id : "";
  if (c.enrollments.some((e) => e.campaignId === camp.id && e.projectId === pid && !e.done)) return null;
  const now = new Date().toISOString();
  const e = { id: newId(), campaignId: camp.id, name: camp.name, projectId: pid, startedAt: now, step: 0, nextAt: now, afterWait: false, done: false };
  c.enrollments = [e, ...c.enrollments].slice(0, 40);
  return e;
}
// Moves one client forward through every campaign they are in. Returns how many emails were sent.
export async function advance(c, settings, now = Date.now()) {
  let sent = 0;
  for (const e of c.enrollments || []) {
    if (e.done) continue;
    const camp = settings.campaigns.find((x) => x.id === e.campaignId);
    const stop = (why) => { e.done = true; e.reason = why; e.endedAt = new Date(now).toISOString(); };
    if (!camp) { stop("The campaign was deleted"); continue; }
    if (!camp.on) continue; // paused while the campaign is switched off
    const p = e.projectId ? c.projects.find((x) => x.id === e.projectId) : null;
    if (e.projectId && !p) { stop("The project was removed"); continue; }
    if (camp.exitOnStatus && camp.trigger.type === "status" && p && p.status !== camp.trigger.status) { stop("The project moved to another status"); continue; }
    let sentNow = false;
    for (let guard = 0; guard < 30; guard++) {
      if (e.step >= camp.steps.length) { stop("Finished"); break; }
      if (new Date(e.nextAt).getTime() > now) break;
      const step = camp.steps[e.step];
      if (step.type === "wait") {
        const days = Math.max(0, Number(step.days) || 0);
        e.nextAt = new Date(now + days * 86400000).toISOString();
        if (days > 0) e.afterWait = true;
        e.step++;
        continue;
      }
      if (sentNow) break; // one email per campaign per run
      if (!canEmail(c)) { stop(c.optOut ? "Unsubscribed" : "No email address"); break; }
      const isReview = isReviewEmail(step);
      // A review request is skipped once the client has left a review, or if there is no review link yet.
      if (isReview && (c.reviewedAt || !settings.reviewUrl)) { e.step++; continue; }
      if (e.afterWait && !inWindow(camp, now)) break;
      if (!emailReady()) break;
      try { await sendEmails([await withAttachments(buildEmail(step, forProject(c, p), settings), step)]); } catch (err) { console.error("campaign send failed", c.id, err); break; }
      logSend(c, p, isReview ? "review" : "campaign:" + camp.id, step.subject);
      e.step++; e.afterWait = false; e.lastSentAt = new Date(now).toISOString(); sent++;
      // Keep going so a wait that follows starts counting from now, not from the next hourly run.
      sentNow = true; e.nextAt = new Date(now).toISOString();
    }
  }
  return sent;
}
