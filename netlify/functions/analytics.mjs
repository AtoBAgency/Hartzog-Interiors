// The editor's Analytics tab: reads Google Analytics (GA4) for signed-in editors.
// Needs two settings in Netlify (Project configuration > Environment variables):
//   GA_PROPERTY_ID            the numeric GA4 property id, for example 412345678
//   GA_SERVICE_ACCOUNT_JSON   the full JSON key of a Google service account that
//                             has Viewer access to that property
import { createSign } from "node:crypto";
import { json, signedIn } from "./_auth.mjs";

const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");

async function accessToken(key) {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: key.client_email, scope: "https://www.googleapis.com/auth/analytics.readonly", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 600 })}`;
  const sig = createSign("RSA-SHA256").update(unsigned).sign(key.private_key).toString("base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
  });
  if (!res.ok) throw new Error("Google sign-in failed: " + res.status);
  return (await res.json()).access_token;
}

export const handler = async (event, context) => {
  if (!signedIn(context)) return json(401, { error: "Please sign in." });
  const property = process.env.GA_PROPERTY_ID;
  const raw = process.env.GA_SERVICE_ACCOUNT_JSON;
  if (!property || !raw) return json(200, { connected: false });
  const days = [7, 28, 90].includes(Number(event.queryStringParameters?.days)) ? Number(event.queryStringParameters.days) : 28;
  try {
    const token = await accessToken(JSON.parse(raw));
    const range = [{ startDate: `${days}daysAgo`, endDate: "yesterday" }];
    const report = (dimensions, metrics, extra = {}) => ({ dateRanges: range, dimensions: dimensions.map((name) => ({ name })), metrics: metrics.map((name) => ({ name })), ...extra });
    const res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(property)}:batchRunReports`, {
      method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ requests: [
        report([], ["activeUsers", "sessions", "screenPageViews", "averageSessionDuration"]),
        report(["date"], ["activeUsers"], { orderBys: [{ dimension: { dimensionName: "date" } }] }),
        report(["pagePath"], ["screenPageViews"], { limit: 10, orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }] }),
        report(["sessionDefaultChannelGroup"], ["sessions"], { limit: 8, orderBys: [{ metric: { metricName: "sessions" }, desc: true }] }),
        report(["city"], ["activeUsers"], { limit: 8, orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }] }),
      ] }),
    });
    if (!res.ok) { console.error("GA error", res.status, await res.text()); return json(200, { connected: true, error: "Google Analytics did not answer (" + res.status + "). Check that the service account has Viewer access to the property." }); }
    const { reports = [] } = await res.json();
    const rows = (r) => (r && r.rows ? r.rows.map((x) => [...(x.dimensionValues || []).map((d) => d.value), ...x.metricValues.map((m) => Number(m.value))]) : []);
    const t = rows(reports[0])[0] || [0, 0, 0, 0];
    return json(200, { connected: true, days, totals: { visitors: t[0], visits: t[1], pageViews: t[2], avgSeconds: Math.round(t[3]) }, byDay: rows(reports[1]), pages: rows(reports[2]), channels: rows(reports[3]), cities: rows(reports[4]) });
  } catch (err) {
    console.error("analytics failed", err);
    return json(200, { connected: true, error: "Could not read Google Analytics. Check the two settings in Netlify." });
  }
};
