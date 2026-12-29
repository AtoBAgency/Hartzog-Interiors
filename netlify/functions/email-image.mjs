// Serves the photos used in newsletters. Public, because email apps load them
// without signing in; the long random id is the only way to reach one.
import { connectLambda } from "@netlify/blobs";
import { imageStore } from "../lib/crm.mjs";

export const handler = async (event) => {
  const id = (event.queryStringParameters || {}).id || "";
  if (!/^[0-9a-f-]{36}$/.test(id)) return { statusCode: 404, body: "Not found" };
  connectLambda(event);
  const data = await imageStore().get(id);
  if (!data) return { statusCode: 404, body: "Not found" };
  return { statusCode: 200, isBase64Encoded: true, body: data, headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=31536000, immutable" } };
};
