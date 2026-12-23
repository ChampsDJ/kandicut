// Who may talk to the server, and what the page may do. The server only listens
// on this computer, but every website open in the browser can still try to reach
// it, so each request has to come from the app's own page.

/** Sent with every answer. The page only ever loads its own files, and no other site may show or read it. */
export const SAFE_HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; media-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

/** Exactly application/json. "text/plain; application/json" is something any website may send without asking. */
export const isJson = (type) => String(type || '').split(';')[0].trim().toLowerCase() === 'application/json';

/** Why a request is refused, as { status, error }, or null if it's fine. */
export function refuse({ method, url, headers }, port) {
  // Addressed to this computer by name: stops a website that points its own name at 127.0.0.1 (DNS rebinding).
  const host = String(headers.host || '');
  if (host !== `localhost:${port}` && host !== `127.0.0.1:${port}`) return { status: 403, error: 'Forbidden' };
  // Browsers say where a request comes from. A link or bookmark may open the page, nothing else.
  const site = headers['sec-fetch-site'];
  const opensPage = method === 'GET' && headers['sec-fetch-mode'] === 'navigate' && /^\/(\?|$)/.test(url);
  if (site && !['same-origin', 'none'].includes(site) && !opensPage) return { status: 403, error: 'Only KandiCUT\'s own page may do that' };
  if (headers.origin !== undefined && headers.origin !== `http://${host}`) return { status: 403, error: 'Only KandiCUT\'s own page may do that' };
  // Changing something takes JSON, which a form or a simple request from another site can't send.
  if (!['GET', 'HEAD'].includes(method) && !isJson(headers['content-type'])) return { status: 415, error: 'Expected JSON' };
  return null;
}
