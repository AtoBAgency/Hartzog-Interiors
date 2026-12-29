// The editor's Clients and Emails tabs. Signed-in editors only.
import { connectLambda } from "@netlify/blobs";
import { json, signedIn } from "./_auth.mjs";
import { buildEmail, buildMessage, canEmail, clientsStore, configStore, emailReady, forProject, getClient, imageStore, listClients, loadSettings, logSend, newId, newToken, normalize, refreshReviews, reviewsReady, sendEmails, siteUrl } from "../lib/crm.mjs";

// Keeps only what a newsletter block is allowed to contain.
const TYPES = ["heading", "text", "image", "button", "project", "divider", "review", "callout", "callouts", "split"];
const cleanBlocks = (list) => (Array.isArray(list) ? list : []).filter((b) => b && TYPES.includes(b.type)).slice(0, 60).map((b) => {
  const o = { type: b.type };
  for (const k of ["text", "text2", "heading", "heading2", "src", "alt", "url", "caption", "label", "title", "note", "align", "size", "side"]) if (typeof b[k] === "string") o[k] = b[k].slice(0, k === "text" || k === "text2" ? 8000 : 600);
  return o;
});
const cleanNews = (n) => ({ subject: str(n && n.subject, 200).trim(), preheader: str(n && n.preheader, 200).trim(), masthead: { on: !!(n && n.masthead && n.masthead.on), title: str(n && n.masthead && n.masthead.title, 40), kicker: str(n && n.masthead && n.masthead.kicker, 80), date: str(n && n.masthead && n.masthead.date, 40) }, blocks: cleanBlocks(n && n.blocks) });

const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
const FIELDS = { name: 200, email: 200, phone: 60, address: 300, source: 200, notes: 8000, enquiryId: 80 };
const P_FIELDS = { name: 200, notes: 4000, started: 10, finished: 10 };
const money = (v) => Math.min(1e9, Math.max(0, Math.round((Number(String(v == null ? "" : v).replace(/[^0-9.]/g, "")) || 0) * 100) / 100));

export const handler = async (event, context) => {
  const user = signedIn(context);
  if (!user) return json(401, { error: "Please sign in." });
  connectLambda(event);
  const store = clientsStore();
  try {
    if (event.httpMethod === "GET") {
      const [clients, settings, news, draft] = await Promise.all([listClients(), loadSettings(), configStore().get("newsletters", { type: "json" }), configStore().get("draft", { type: "json" })]);
      clients.sort((a, b) => (a.updated < b.updated ? 1 : -1));
      return json(200, { clients, settings, newsletters: news || [], draft: draft || null, emailReady: emailReady(), reviewsReady: reviewsReady(), me: user.email || "", siteUrl: siteUrl() });
    }
    if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed." });
    const body = JSON.parse(event.body || "{}");
    const settings = await loadSettings();

    if (body.action === "save") {
      const inp = body.client || {};
      const prev = inp.id ? await getClient(inp.id) : null;
      const now = new Date().toISOString();
      const c = prev || { id: newId(), token: newToken(), created: now, projects: [], log: [], newsletter: true, optOut: false };
      for (const k of Object.keys(FIELDS)) if (k in inp) c[k] = str(inp[k], FIELDS[k]).trim();
      if (typeof inp.newsletter === "boolean") c.newsletter = inp.newsletter;
      if (typeof inp.reviewed === "boolean") c.reviewedAt = inp.reviewed ? c.reviewedAt || now : "";
      if (!c.name) return json(400, { error: "A client needs a name." });
      const valid = (id) => settings.statuses.some((s) => s.id === id);
      const old = new Map((c.projects || []).map((p) => [p.id, p]));
      const changedProjects = [];
      const list = Array.isArray(inp.projects) && inp.projects.length ? inp.projects : (c.projects.length ? c.projects : [{ name: "", status: inp.status }]);
      c.projects = list.slice(0, 40).map((x) => {
        const p = old.has(String(x.id || "")) ? { ...old.get(String(x.id)) } : { id: newId(), status: "", sent: {}, history: [] };
        for (const k of Object.keys(P_FIELDS)) if (k in x) p[k] = str(x[k], P_FIELDS[k]).trim();
        if ("budget" in x) p.budget = money(x.budget);
        if ("billed" in x) p.billed = money(x.billed);
        const status = valid(x.status) ? x.status : p.status || settings.statuses[0].id;
        if (status !== p.status) {
          p.status = status;
          p.history = [{ status, at: now }, ...(p.history || [])].slice(0, 20);
          if (status === "complete") p.completedAt = p.completedAt || now; else p.completedAt = "";
          changedProjects.push(p);
        }
        return p;
      });
      normalize(c);
      c.updated = now;
      let emailed = 0, emailError = "";
      const notify = Array.isArray(body.notify) ? body.notify.map(String) : [];
      for (const p of changedProjects) {
        const tpl = settings.statusEmails[p.status];
        if (!notify.includes(p.id) && !(notify.includes("new") && !old.has(p.id))) continue;
        if (!tpl || !tpl.on || !canEmail(c)) continue;
        try { await sendEmails([buildEmail(tpl, forProject(c, p), settings, { marketing: false })]); logSend(c, p, "status:" + p.status, tpl.subject); emailed++; }
        catch (err) { emailError = err.message; }
      }
      await store.setJSON(c.id, c);
      return json(200, { client: c, emailed, emailError });
    }

    // Bulk import from a spreadsheet. Never sends email; rows whose email already exists are skipped.
    if (body.action === "import") {
      const rows = Array.isArray(body.clients) ? body.clients.slice(0, 1000) : [];
      const existing = await listClients();
      const have = new Set(existing.map((c) => (c.email || "").toLowerCase()).filter(Boolean));
      const valid = (id) => settings.statuses.some((s) => s.id === id);
      const now = new Date().toISOString(), fresh = [];
      for (const r of rows) {
        const name = str(r && r.name, 200).trim(), email = str(r && r.email, 200).trim().toLowerCase();
        if (!name || (email && have.has(email))) continue;
        if (email) have.add(email);
        const x = (Array.isArray(r.projects) && r.projects[0]) || {};
        const status = valid(x.status) ? x.status : settings.statuses[0].id;
        fresh.push(normalize({
          id: newId(), token: newToken(), created: now, updated: now, name, email, phone: str(r.phone, 60).trim(), address: str(r.address, 300).trim(),
          source: str(r.source, 200).trim(), notes: str(r.notes, 8000).trim(), newsletter: r.newsletter !== false, optOut: false, log: [], imported: true,
          // Imported finished projects are marked as already asked, so a bulk import can never set off a wave of automatic emails.
          projects: [{ id: newId(), name: str(x.name, 200).trim(), status, budget: money(x.budget), billed: money(x.billed), notes: "", history: [{ status, at: now }], completedAt: status === "complete" ? now : "", sent: status === "complete" ? { review: "imported", checkin: "imported" } : {} }],
        }));
      }
      for (let i = 0; i < fresh.length; i += 25) await Promise.all(fresh.slice(i, i + 25).map((c) => store.setJSON(c.id, c)));
      const clients = existing.concat(fresh).sort((a, b) => (a.updated < b.updated ? 1 : -1));
      return json(200, { added: fresh.length, clients });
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

    if (body.action === "reviews") return json(200, await refreshReviews(body.refresh === true));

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
      const c = await getClient(body.id);
      const tpl = body.kind === "review" ? settings.review : body.kind === "checkin" ? settings.checkin : null;
      const p = c && (c.projects.find((x) => x.id === body.projectId) || c.projects[0]);
      if (!c || !tpl || !p) return json(400, { error: "Nothing to send." });
      if (!canEmail(c)) return json(400, { error: c.optOut ? "This client has unsubscribed." : "This client has no email address." });
      if (body.kind === "review" && !settings.reviewUrl) return json(400, { error: "Add your Google review link first (Emails tab)." });
      await sendEmails([buildEmail(tpl, forProject(c, p), settings)]);
      logSend(c, p, body.kind, tpl.subject);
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
      news.unshift({ at: new Date().toISOString(), subject: nl.subject, preheader: nl.preheader, masthead: nl.masthead, blocks: nl.blocks, count });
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
