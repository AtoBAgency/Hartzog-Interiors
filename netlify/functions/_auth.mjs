// Shared helpers for the editor's functions.
// Netlify verifies the sign-in token and passes the signed-in person in clientContext.
export const json = (status, body) => ({ statusCode: status, headers: { "content-type": "application/json", "cache-control": "no-store" }, body: JSON.stringify(body) });
export const signedIn = (context) => (context && context.clientContext && context.clientContext.user) || null;
