# Hartzog Interiors website

Static site for hartzoginteriors.com, built by House Edge Marketing.

- `node build.mjs` builds the site into `dist/` (no dependencies needed for the build).
- Content lives in `content/*.json`; templates in `src/`; photos in `public/img` (sizes listed in `public/img/_meta.json`).
- `public/admin/` is the Website Editor (served at `/admin/`). Sign-in is Netlify Identity; publishing makes one commit through Netlify Git Gateway, and Netlify rebuilds.
- `netlify/functions/`:
  - `submission-created` keeps a copy of each contact-form enquiry (Netlify Blobs) for the editor.
  - `submissions` lists enquiries and stores the fit / not-a-fit mark. Signed-in editors only.
  - `analytics` reads Google Analytics for the editor. Needs `GA_PROPERTY_ID` and `GA_SERVICE_ACCOUNT_JSON` in Netlify's environment variables.

  - `clients` is the editor's Clients and Emails tabs (client tracker, status emails, newsletter). Client records are kept in Netlify Blobs, never in this repository.
  - `crm-daily` runs once a day and sends the review request and check-in emails that are due.
  - `unsubscribe` is the unsubscribe link in emails.
  Email needs `RESEND_API_KEY` and `EMAIL_FROM` in Netlify's environment variables; until then nothing is sent.

## Netlify setup the editor needs
1. Project linked to this GitHub repository (so a publish triggers a build).
2. Identity switched on, registration set to invite only.
3. Git Gateway switched on.
4. Each editor invited by email from the Identity page.
