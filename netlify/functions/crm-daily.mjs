// Runs once a day. Sends the review request and the check-in for projects that were
// completed long enough ago (if those emails are switched on), and looks for new Google reviews.
import { buildEmail, canEmail, clientsStore, daysSince, emailReady, forProject, listClients, loadSettings, logSend, refreshReviews, sendEmails } from "../lib/crm.mjs";

export default async () => {
  try { await refreshReviews(true); } catch (err) { console.error("review refresh failed", err); }
  if (!emailReady()) return new Response("email not connected");
  const settings = await loadSettings();
  const store = clientsStore();
  let sent = 0;
  for (const c of await listClients()) {
    if (sent >= 40) break; // stay well inside the time limit; the rest go out tomorrow
    if (!canEmail(c)) continue;
    for (const p of c.projects) {
      if (p.status !== "complete" || !p.completedAt) continue;
      const age = daysSince(p.completedAt), done = p.sent || {};
      let due = null;
      // No review request once the client has been marked as having left a review.
      if (settings.review.on && settings.reviewUrl && !done.review && !c.reviewedAt && age >= settings.review.days) due = ["review", settings.review];
      else if (settings.checkin.on && !done.checkin && age >= settings.checkin.days) due = ["checkin", settings.checkin];
      if (!due) continue;
      try {
        await sendEmails([buildEmail(due[1], forProject(c, p), settings)]);
        logSend(c, p, due[0], due[1].subject);
        await store.setJSON(c.id, c);
        sent++;
      } catch (err) { console.error("crm-daily send failed", c.id, err); }
      break; // one email per client per day
    }
  }
  return new Response("sent " + sent);
};

export const config = { schedule: "0 15 * * *" }; // 15:00 UTC, mid-morning in Indiana
