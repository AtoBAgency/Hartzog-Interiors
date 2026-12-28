// The editor's Enquiries tab. GET lists enquiries; POST updates one
// (fit / not a fit, note, read) or deletes it. Signed-in editors only.
import { connectLambda, getStore } from "@netlify/blobs";
import { json, signedIn } from "./_auth.mjs";

export const handler = async (event, context) => {
  if (!signedIn(context)) return json(401, { error: "Please sign in." });
  connectLambda(event);
  const store = getStore("enquiries");
  try {
    if (event.httpMethod === "GET") {
      const { blobs } = await store.list();
      const items = (await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })))).filter(Boolean);
      items.sort((a, b) => (a.at < b.at ? 1 : -1));
      return json(200, { items });
    }
    if (event.httpMethod === "POST") {
      const body = JSON.parse(event.body || "{}");
      if (!body.id || typeof body.id !== "string") return json(400, { error: "Missing id." });
      const item = await store.get(body.id, { type: "json" });
      if (!item) return json(404, { error: "Not found." });
      if (body.remove === true) { await store.delete(body.id); return json(200, { ok: true }); }
      if (["", "fit", "not-fit"].includes(body.fit)) item.fit = body.fit;
      if (typeof body.note === "string") item.note = body.note.slice(0, 2000);
      if (typeof body.read === "boolean") item.read = body.read;
      await store.setJSON(body.id, item);
      return json(200, { item });
    }
    return json(405, { error: "Method not allowed." });
  } catch (err) {
    console.error("submissions failed", err);
    return json(500, { error: "Could not load enquiries." });
  }
};
