// Runs by itself every time a form on the site is submitted (Netlify calls a
// function with this exact name). Keeps a copy of the enquiry for the editor.
import { connectLambda, getStore } from "@netlify/blobs";

export const handler = async (event) => {
  try {
    connectLambda(event);
    const { payload } = JSON.parse(event.body || "{}");
    if (!payload || !payload.id) return { statusCode: 200, body: "ignored" };
    const d = payload.data || {};
    const pick = (k) => (typeof d[k] === "string" ? d[k].slice(0, 5000) : "");
    await getStore("enquiries").setJSON(payload.id, {
      id: payload.id,
      at: payload.created_at || new Date().toISOString(),
      form: payload.form_name || "contact",
      name: pick("name"), email: pick("email"), phone: pick("phone"), address: pick("address"),
      budget: pick("budget"), subject: pick("subject"), message: pick("message"),
      fit: "", note: "", read: false,
    });
    return { statusCode: 200, body: "saved" };
  } catch (err) {
    console.error("submission-created failed", err);
    return { statusCode: 200, body: "error" };
  }
};
