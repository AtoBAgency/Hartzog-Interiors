// Runs every hour. Moves each client forward through the drip campaigns they are in
// (sending whatever is due), and keeps the Google reviews list fresh.
import { advance, clientsStore, emailReady, listClients, loadSettings, refreshReviews } from "../lib/crm.mjs";

export default async () => {
  try { await refreshReviews(false); } catch (err) { console.error("review refresh failed", err); }
  if (!emailReady()) return new Response("email not connected");
  const settings = await loadSettings();
  if (!settings.campaigns.some((c) => c.on)) return new Response("no campaigns on");
  const store = clientsStore();
  let sent = 0;
  for (const c of await listClients()) {
    if (sent >= 40) break; // stay well inside the time limit; the rest go out next hour
    if (!(c.enrollments || []).some((e) => !e.done)) continue;
    const before = JSON.stringify(c.enrollments);
    try { sent += await advance(c, settings); } catch (err) { console.error("campaign run failed", c.id, err); }
    if (JSON.stringify(c.enrollments) !== before) await store.setJSON(c.id, c);
  }
  return new Response("sent " + sent);
};

export const config = { schedule: "5 * * * *" }; // five past every hour
