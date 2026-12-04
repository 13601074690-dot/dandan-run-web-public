// Pages Function for /assets/* requests.
// Large game assets live in R2 (binding GAME_ASSETS); the small Vite bundles
// (JS/CSS/fonts) are Pages static assets. Because this Function route shadows
// static assets at the same path, we try R2 first and fall back to the Pages
// static asset fetcher (the reserved ASSETS binding) when the object is not in
// R2 — so bundles keep serving from the static CDN.
// R2 object keys mirror the dist-relative path, e.g. "assets/characters/.../face.glb".
export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const key = decodeURIComponent(url.pathname).replace(/^\/+/, "");

  const object = await env.GAME_ASSETS.get(key);
  if (object) {
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set("etag", object.httpEtag);
    headers.set("cache-control", "public, max-age=31536000, immutable");
    headers.set("access-control-allow-origin", "*");
    return new Response(object.body, { status: 200, headers });
  }

  // Not an R2 object: serve the static Vite bundle (or 404 if absent).
  return env.ASSETS.fetch(request);
}