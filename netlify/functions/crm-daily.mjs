// Runs once a day. Sends the review request and the check-in to clients whose
// project was completed long enough ago, if those emails are switched on.
import { buildEmail, canEmail, clientsStore, daysSince, emailReady, listClients, loadSettings, logSend, sendEmails } from "../lib/crm.mjs";

export default async () => {
  if (!emailReady()) return new Response("email not connected");
  const settings = await loadSettings();
  const store = clientsStore();
  let sent = 0;
  for (const c of await listClients()) {
    if (sent >= 40) break; // stay well inside the time limit; the rest go out tomorrow
    if (c.status !== "complete" || !c.completedAt || !canEmail(c)) continue;
    const age = daysSince(c.completedAt);
    const due = [];
    if (settings.review.on && settings.reviewUrl && !(c.sent && c.sent.review) && age >= settings.review.days) due.push(["review", settings.review]);
    if (settings.checkin.on && !(c.sent && c.sent.checkin) && age >= settings.checkin.days) due.push(["checkin", settings.checkin]);
    if (!due.length) continue;
    const [kind, tpl] = due[0]; // one email per client per day
    try {
      await sendEmails([buildEmail(tpl, c, settings)]);
      logSend(c, kind, tpl.subject);
      await store.setJSON(c.id, c);
      sent++;
    } catch (err) { console.error("crm-daily send failed", c.id, err); }
  }
  return new Response("sent " + sent);
};

export const config = { schedule: "0 15 * * *" }; // 15:00 UTC, mid-morning in Indiana
