// @vitest-environment node
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mountSignIn, type SignIn } from "./sign-in";

// Die Tabellen ohne bun:sqlite, das Vitests Node nicht hat.
vi.mock("../db", async () => ({
  schema: { ...(await import("../db/schema")), ...(await import("../db/oauth-schema")) },
}));

const APP = "https://kontext.firma.test";
const OWN = { origin: APP, "sec-fetch-site": "same-origin" };

const getSession = vi.fn();
const handler = vi.fn();
const end = vi.fn();
const endSessions = vi.fn();

const app = new Hono();
mountSignIn(app, {
  db: {},
  grants: { end },
  auth: { api: { getSession }, handler, options: { baseURL: APP } },
  documents: { endSessions },
} as unknown as SignIn);

const signOut = (headers: Record<string, string>, body: unknown = {}, path = "sign-out") =>
  app.request(`${APP}/api/auth/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: "session=x", ...headers },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.resetAllMocks();
  getSession.mockResolvedValue({
    session: { id: "s1" },
    user: { id: "u1", email: "anna@firma.test", name: "Anna" },
  });
  handler.mockImplementation(async () => Response.json({ success: true }));
  endSessions.mockResolvedValue(undefined);
});

describe("POST /api/auth/sign-out", () => {
  it("beendet die Sitzung samt Zugang zum Mailserver und Dokumente", async () => {
    expect((await signOut(OWN)).status).toBe(200);
    expect(end).toHaveBeenCalledWith("s1");
    expect(endSessions).toHaveBeenCalledOnce();
    expect(handler).toHaveBeenCalledOnce();
  });

  it.each([
    ["einer Schwesterdomain", { origin: "https://www.firma.test", "sec-fetch-site": "same-site" }],
    ["einer fremden Seite", { origin: "https://andere.test", "sec-fetch-site": "cross-site" }],
    ["einer Seite ohne Fetch Metadata", { origin: "https://www.firma.test" }],
    ["einer Seite ohne Namen", { origin: "null" }],
    ["unbekannter Herkunft", {}],
  ])("tut nichts bei einer Anfrage %s", async (_name, headers) => {
    for (const path of ["sign-out", "sign%2Dout"]) {
      expect((await signOut(headers as Record<string, string>, {}, path)).status).toBe(403);
    }
    expect(end).not.toHaveBeenCalled();
    expect(endSessions).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it("beendet beim Nachholen nur die Sitzung, die gemeint war", async () => {
    const other = await signOut(OWN, { session: "s0" });
    expect(other.status).toBe(200);
    expect(other.headers.has("clear-site-data")).toBe(false);
    expect(end).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
    expect((await signOut(OWN, { session: "s1" })).status).toBe(200);
    expect(end).toHaveBeenCalledWith("s1");
    expect(handler).toHaveBeenCalledOnce();
  });

  it("lässt beim Nachholen das Cookie, denn es kann inzwischen das einer neuen Anmeldung sein", async () => {
    handler.mockImplementation(
      async () => new Response("{}", { headers: { "set-cookie": "session=; Max-Age=0" } }),
    );
    expect((await signOut(OWN, { session: "s1" })).headers.has("set-cookie")).toBe(false);
    expect((await signOut(OWN)).headers.has("set-cookie")).toBe(true);
  });

  it("gelingt beim Nachholen auch, wenn die Sitzung schon beendet ist", async () => {
    getSession.mockResolvedValue(null);
    expect((await signOut(OWN, { session: "s1" })).status).toBe(200);
    expect(handler).toHaveBeenCalledOnce();
  });

  it("leert den Cache des Browsers, wenn das Abmelden gelungen ist", async () => {
    expect((await signOut(OWN)).headers.get("clear-site-data")).toBe('"cache"');
    handler.mockImplementation(async () => Response.json({}, { status: 429 }));
    expect((await signOut(OWN)).headers.has("clear-site-data")).toBe(false);
  });
});
