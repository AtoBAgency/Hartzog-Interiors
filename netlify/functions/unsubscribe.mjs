// The unsubscribe link at the bottom of emails. Works from the link and from
// the one-click button mail apps show.
import { connectLambda } from "@netlify/blobs";
import { clientsStore } from "../lib/crm.mjs";

const page = (msg) => ({ statusCode: 200, headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" }, body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Email preferences | Hartzog Interiors</title><body style="font-family:Helvetica,Arial,sans-serif;background:#f6f1ee;color:#303030;padding:60px 20px;text-align:center"><h1 style="font-weight:300">Hartzog Interiors</h1><p>${msg}</p></body>` });

export const handler = async (event) => {
  const q = event.queryStringParameters || {};
  if (!q.id || !q.t || q.id === "test") return page("You have been unsubscribed.");
  try {
    connectLambda(event);
    const store = clientsStore();
    const c = await store.get(String(q.id), { type: "json" });
    if (c && c.token && c.token === q.t && !c.optOut) {
      c.optOut = true; c.newsletter = false; c.updated = new Date().toISOString();
      await store.setJSON(c.id, c);
    }
  } catch (err) { console.error("unsubscribe failed", err); }
  return page("You have been unsubscribed and will not receive further emails from us.");
};
