import { createOriginCheck } from "@speicherstadt/auth-security/origin";

/**
 * Requests that change something with the session cookie must come from Kontext's own pages.
 * SameSite=Lax alone lets a sister site (dokumente.firma.de, the company's website) send a POST
 * with the cookie, and the routes read JSON whatever its Content-Type – a no-cors `fetch` with a
 * text/plain body would do.
 */

/**
 * Paths with their own sign-in, not the cookie: Better Auth (checks origins itself), agents and
 * CalDAV (bearer and basic), the telephone box (its token), LiveKit's webhook (signed).
 */
const OWN_SIGN_IN = ["/api/auth/", "/mcp", "/dav", "/api/phone/box", "/api/calls/webhook"];

const exempt = (pathname: string) =>
  OWN_SIGN_IN.some(
    (path) => pathname === path || pathname.startsWith(path.endsWith("/") ? path : `${path}/`),
  );

/** Prüft, ob eine ändernde Anfrage von Kontext selbst stammt; Pfade mit eigener Anmeldung bleiben frei. */
export const createCsrfCheck = (appOrigin: string): ((request: Request) => boolean) => {
  const check = createOriginCheck({ allowed: [appOrigin] });
  return (request) => {
    if (exempt(new URL(request.url).pathname)) return true;
    return check(request).ok;
  };
};

/** Whether a request may go on: false for one that changes something and comes from elsewhere. */
export const fromOwnPage = (request: Request, appOrigin: string): boolean =>
  createCsrfCheck(appOrigin)(request);
