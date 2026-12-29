// Shared code for the editor's Clients and Emails tabs.
// Client records live in Netlify Blobs (private), never in the repository.
// Email goes out through Resend once two settings exist in Netlify:
//   RESEND_API_KEY   the API key from the Resend account
//   EMAIL_FROM       for example: Hartzog Interiors <hello@hartzoginteriors.com>
import { getStore } from "@netlify/blobs";
import { randomBytes, randomUUID } from "node:crypto";

export const clientsStore = () => getStore("crm-clients");
export const configStore = () => getStore("crm-config");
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
  // Every automatic email starts switched off, so nothing is sent until the wording has been approved.
  statusEmails: {
    pending: { on: false, subject: "Next steps for your project", body: "Hi {first_name},\n\nThank you for choosing Hartzog Interiors. We are getting everything ready for {project} and will be in touch shortly with next steps and timing.\n\nIf you have questions in the meantime, just reply to this email." + SIGN },
    progress: { on: false, subject: "Your project is underway", body: "Hi {first_name},\n\nGood news: {project} is officially underway. We will keep you posted at each stage, and you can reply to this email any time with questions." + SIGN },
    complete: { on: false, subject: "Your project is complete", body: "Hi {first_name},\n\nIt was a pleasure working with you on {project}. We hope you love the finished space as much as we do.\n\nIf anything needs attention as you settle in, reply to this email and we will take care of it." + SIGN },
  },
  review: { on: false, days: 7, subject: "Would you share your experience?", body: "Hi {first_name},\n\nNow that you have had some time to enjoy {project}, would you be willing to leave us a short Google review? It only takes a minute and it helps other homeowners find us.\n\n{review_link}\n\nThank you so much." + SIGN },
  checkin: { on: false, days: 90, subject: "Checking in on your home", body: "Hi {first_name},\n\nIt has been a few months since we finished {project}, and we wanted to check in. How is everything holding up? If there is anything you would like adjusted, or a next room you have been thinking about, we would love to hear from you." + SIGN },
};

export async function loadSettings() {
  const saved = (await configStore().get("settings", { type: "json" })) || {};
  const s = { ...DEFAULTS, ...saved };
  s.statusEmails = { ...DEFAULTS.statusEmails, ...(saved.statusEmails || {}) };
  s.review = { ...DEFAULTS.review, ...(saved.review || {}) };
  s.checkin = { ...DEFAULTS.checkin, ...(saved.checkin || {}) };
  if (!Array.isArray(s.statuses) || !s.statuses.some((x) => x.id === "complete")) s.statuses = DEFAULTS.statuses;
  return s;
}

export async function listClients() {
  const store = clientsStore();
  const { blobs } = await store.list();
  return (await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })))).filter(Boolean);
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Turns a plain-text template into a finished email for one client.
export function buildEmail({ subject, body }, client, settings, { marketing = true } = {}) {
  const first = (client.name || "").trim().split(/\s+/)[0] || "there";
  const vars = { first_name: first, name: client.name || "", project: client.project || "your project", review_link: settings.reviewUrl || "" };
  const fill = (t) => String(t || "").replace(/\{(first_name|name|project|review_link)\}/g, (_, k) => vars[k]);
  const unsub = `${siteUrl()}/.netlify/functions/unsubscribe?id=${encodeURIComponent(client.id)}&t=${encodeURIComponent(client.token || "")}`;
  const text = fill(body);
  const paras = text.split(/\n\s*\n/).map((p) => {
    const t = p.trim();
    if (settings.reviewUrl && t === settings.reviewUrl) return `<p style="margin:26px 0"><a href="${esc(t)}" style="background:#1f1f1f;color:#ffffff;padding:13px 24px;text-decoration:none;font-weight:bold;display:inline-block">Leave a Google review</a></p>`;
    return `<p style="margin:0 0 16px">${esc(t).replace(/\n/g, "<br>").replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#1f1f1f">$1</a>')}</p>`;
  }).join("\n");
  const foot = marketing
    ? `${esc(settings.address)}<br><a href="${unsub}" style="color:#8a8a8a">Unsubscribe</a>`
    : esc(settings.address);
  const html = `<!doctype html><html><body style="margin:0;background:#f6f1ee;padding:28px 12px;font-family:Helvetica,Arial,sans-serif;color:#303030;font-size:16px;line-height:1.6"><div style="max-width:560px;margin:0 auto;background:#ffffff;padding:34px 34px 22px">${paras}</div><p style="max-width:560px;margin:16px auto 0;font-size:12px;line-height:1.5;color:#8a8a8a;text-align:center">${foot}</p></body></html>`;
  const msg = {
    from: process.env.EMAIL_FROM, to: [client.email], subject: fill(subject), html,
    text: text + "\n\n--\n" + settings.address + (marketing ? "\nUnsubscribe: " + unsub : ""),
  };
  if (settings.replyTo) msg.reply_to = settings.replyTo;
  if (marketing) msg.headers = { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
  return msg;
}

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
export function logSend(client, kind, subject) {
  client.sent = { ...(client.sent || {}), [kind]: new Date().toISOString() };
  client.log = [{ at: new Date().toISOString(), kind, subject }, ...(client.log || [])].slice(0, 40);
}
