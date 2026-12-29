// The editor's Clients and Emails tabs. Signed-in editors only.
import { connectLambda } from "@netlify/blobs";
import { json, signedIn } from "./_auth.mjs";
import { buildEmail, buildMessage, canEmail, clientsStore, configStore, emailReady, imageStore, listClients, loadSettings, logSend, newId, newToken, sendEmails, siteUrl } from "../lib/crm.mjs";

// Keeps only what a newsletter block is allowed to contain.
const TYPES = ["heading", "text", "image", "button", "project", "divider", "review"];
const cleanBlocks = (list) => (Array.isArray(list) ? list : []).filter((b) => b && TYPES.includes(b.type)).slice(0, 60).map((b) => {
  const o = { type: b.type };
  for (const k of ["text", "src", "alt", "url", "caption", "label", "title", "note", "align", "size"]) if (typeof b[k] === "string") o[k] = b[k].slice(0, k === "text" ? 8000 : 600);
  return o;
});
const cleanNews = (n) => ({ subject: str(n && n.subject, 200).trim(), preheader: str(n && n.preheader, 200).trim(), blocks: cleanBlocks(n && n.blocks) });

const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
const FIELDS = { name: 200, email: 200, phone: 60, address: 300, project: 200, notes: 8000, started: 10, completedAt: 30, enquiryId: 80 };

export const handler = async (event, context) => {
  const user = signedIn(context);
  if (!user) return json(401, { error: "Please sign in." });
  connectLambda(event);
  const store = clientsStore();
  try {
    if (event.httpMethod === "GET") {
      const [clients, settings, news, draft] = await Promise.all([listClients(), loadSettings(), configStore().get("newsletters", { type: "json" }), configStore().get("draft", { type: "json" })]);
      clients.sort((a, b) => (a.updated < b.updated ? 1 : -1));
      return json(200, { clients, settings, newsletters: news || [], draft: draft || null, emailReady: emailReady(), me: user.email || "", siteUrl: siteUrl() });
    }
    if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed." });
    const body = JSON.parse(event.body || "{}");
    const settings = await loadSettings();

    if (body.action === "save") {
      const inp = body.client || {};
      const prev = inp.id ? await store.get(String(inp.id), { type: "json" }) : null;
      const now = new Date().toISOString();
      const c = prev || { id: newId(), token: newToken(), created: now, status: "", history: [], sent: {}, log: [], newsletter: true, optOut: false };
      for (const k of Object.keys(FIELDS)) if (k in inp) c[k] = str(inp[k], FIELDS[k]).trim();
      if (typeof inp.newsletter === "boolean") c.newsletter = inp.newsletter;
      if (!c.name) return json(400, { error: "A client needs a name." });
      const status = settings.statuses.some((s) => s.id === inp.status) ? inp.status : c.status || settings.statuses[0].id;
      const changed = status !== c.status;
      if (changed) {
        c.status = status;
        c.history = [{ status, at: now }, ...(c.history || [])].slice(0, 30);
        if (status === "complete" && !c.completedAt) c.completedAt = now;
      }
      c.updated = now;
      let emailed = false, emailError = "";
      const tpl = settings.statusEmails[status];
      if (changed && body.notify === true && tpl && tpl.on && canEmail(c)) {
        try { await sendEmails([buildEmail(tpl, c, settings, { marketing: false })]); logSend(c, "status:" + status, tpl.subject); emailed = true; }
        catch (err) { emailError = err.message; }
      }
      await store.setJSON(c.id, c);
      return json(200, { client: c, emailed, emailError });
    }

    if (body.action === "remove") { await store.delete(String(body.id)); return json(200, { ok: true }); }

    if (body.action === "settings") {
      const s = body.settings || {};
      const tpl = (t, d) => ({ on: !!(t && t.on), subject: str(t && t.subject, 200) || d.subject, body: str(t && t.body, 6000) || d.body, ...(d.days != null ? { days: Math.min(730, Math.max(0, Number(t && t.days) || d.days)) } : {}) });
      const statuses = (Array.isArray(s.statuses) ? s.statuses : []).map((x) => ({ id: str(x.id, 40).toLowerCase().replace(/[^a-z0-9-]/g, ""), label: str(x.label, 60).trim() })).filter((x) => x.id && x.label).slice(0, 12);
      if (!statuses.some((x) => x.id === "complete")) return json(400, { error: "The \"Project complete\" status cannot be removed. Review requests and check-ins depend on it." });
      const statusEmails = {};
      for (const st of statuses) { const t = s.statusEmails && s.statusEmails[st.id]; if (t) statusEmails[st.id] = tpl(t, settings.statusEmails[st.id] || { subject: "An update on your project", body: "Hi {first_name},\n\n" }); }
      const design = { font: ["modern", "elegant", "classic"].includes(s.design && s.design.font) ? s.design.font : "modern", color: /^#[0-9a-f]{6}$/i.test((s.design && s.design.color) || "") ? s.design.color : "#1f1f1f" };
      const next = { design, statuses, statusEmails, replyTo: str(s.replyTo, 200).trim(), address: str(s.address, 300).trim() || settings.address, reviewUrl: /^https:\/\//.test(s.reviewUrl || "") ? str(s.reviewUrl, 500).trim() : "", review: tpl(s.review, settings.review), checkin: tpl(s.checkin, settings.checkin) };
      await configStore().setJSON("settings", next);
      return json(200, { settings: await loadSettings() });
    }

    if (body.action === "draft") { const d = cleanNews(body.newsletter); await configStore().setJSON("draft", d); return json(200, { draft: d }); }

    // A photo for a newsletter, already resized by the editor. Stored privately and served by the email-image function.
    if (body.action === "image") {
      const data = str(body.data, 2_000_000);
      if (!/^[A-Za-z0-9+/=]+$/.test(data) || data.length < 100) return json(400, { error: "That photo could not be saved." });
      const id = newId();
      await imageStore().set(id, data);
      return json(200, { url: `${siteUrl()}/.netlify/functions/email-image?id=${id}` });
    }

    // Everything below sends email.
    if (!emailReady()) return json(400, { error: "Email is not connected yet." });

    if (body.action === "test") {
      if (!user.email) return json(400, { error: "Your sign-in has no email address." });
      const sample = { id: "test", token: "test", name: "Jordan Sample", email: user.email, project: "your kitchen remodel" };
      const msg = body.newsletter ? buildMessage(cleanNews(body.newsletter), sample, settings) : buildEmail({ subject: str(body.subject, 200), body: str(body.body, 20000) }, sample, settings, { marketing: body.marketing !== false });
      msg.subject = "[Test] " + msg.subject;
      await sendEmails([msg]);
      return json(200, { ok: true, to: user.email });
    }

    if (body.action === "sendOne") {
      const c = await store.get(String(body.id), { type: "json" });
      const tpl = body.kind === "review" ? settings.review : body.kind === "checkin" ? settings.checkin : null;
      if (!c || !tpl) return json(400, { error: "Nothing to send." });
      if (!canEmail(c)) return json(400, { error: c.optOut ? "This client has unsubscribed." : "This client has no email address." });
      if (body.kind === "review" && !settings.reviewUrl) return json(400, { error: "Add your Google review link first (Emails tab)." });
      await sendEmails([buildEmail(tpl, c, settings)]);
      logSend(c, body.kind, tpl.subject);
      await store.setJSON(c.id, c);
      return json(200, { client: c });
    }

    if (body.action === "newsletter") {
      const nl = cleanNews(body.newsletter);
      if (!nl.subject || !nl.blocks.length) return json(400, { error: "A newsletter needs a subject and at least one section." });
      const list = (await listClients()).filter((c) => c.newsletter !== false && canEmail(c));
      const seen = new Set();
      const to = list.filter((c) => { const e = c.email.toLowerCase(); if (seen.has(e)) return false; seen.add(e); return true; });
      if (!to.length) return json(400, { error: "Nobody on the list can receive it yet." });
      if (to.length > 500) return json(400, { error: "The list is over 500 people. Ask House Edge Marketing to raise the limit." });
      const count = await sendEmails(to.map((c) => buildMessage(nl, c, settings)));
      const news = (await configStore().get("newsletters", { type: "json" })) || [];
      news.unshift({ at: new Date().toISOString(), subject: nl.subject, preheader: nl.preheader, blocks: nl.blocks, count });
      await configStore().delete("draft");
      await configStore().setJSON("newsletters", news.slice(0, 24));
      return json(200, { count, newsletters: news.slice(0, 24) });
    }
    return json(400, { error: "Unknown action." });
  } catch (err) {
    console.error("clients failed", err);
    return json(500, { error: err.message && /email/i.test(err.message) ? err.message : "Something went wrong. Please try again." });
  }
};
