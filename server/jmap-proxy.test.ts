// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Auth } from "./auth";
import { createGrants } from "./auth";
import type { Sealer } from "./crypto";
import type { Db } from "./db";
import { readEnv } from "./env";

vi.mock("./db", async () => ({
  schema: { ...(await import("./db/schema")), ...(await import("./db/oauth-schema")) },
}));

const { createJmapProxy } = await import("./jmap-proxy");

/** One stored grant whose access token is still good. */
const db = {
  select: () => ({
    from: () => ({
      where: async () => [
        {
          sessionId: "s1",
          accessToken: "access",
          refreshToken: "refresh",
          accessExpiresAt: new Date(Date.now() + 60_000),
          updatedAt: new Date(),
        },
      ],
    }),
  }),
} as unknown as Db;
const sealer = { seal: async (v: string) => v, open: async (v: string) => v } as Sealer;
const env = readEnv({
  BETTER_AUTH_SECRET: "x".repeat(48),
  BETTER_AUTH_URL: "https://kontext.test",
  STALWART_URL: "http://stalwart:8080",
});
const auth = {
  api: { getSession: async () => ({ session: { id: "s1", token: "cookie" }, user: {} }) },
} as unknown as Auth;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.stubGlobal("Bun", { file: () => null });
});

describe("the JMAP proxy", () => {
  it("passes Range on to Stalwart and its partial answer back", async () => {
    const upstream = vi.fn(
      async (_url: string, _init: RequestInit) =>
        new Response("%PDF-", { status: 206, headers: { "content-range": "bytes 0-4/9000" } }),
    );
    vi.stubGlobal("fetch", upstream);
    const proxy = createJmapProxy(env, auth, createGrants(db, sealer, env.STALWART_URL));
    const response = await proxy(
      new Request("https://kontext.test/jmap/download/acc/b1/a.pdf?accept=x", {
        headers: { range: "bytes=0-1023", cookie: "session=geheim" },
      }),
    );
    const sent = new Headers(upstream.mock.calls[0]?.[1].headers);
    expect(sent.get("range")).toBe("bytes=0-1023");
    expect(sent.get("cookie")).toBeNull();
    expect(response.status).toBe(206);
    expect(response.headers.get("content-range")).toBe("bytes 0-4/9000");
  });

  it("shows a PDF in the tab under its name when the address asks for it", async () => {
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response("%PDF-", {
          headers: {
            "content-type": "application/pdf",
            "content-disposition": 'attachment; filename="a.pdf"',
          },
        }),
    );
    const proxy = createJmapProxy(env, auth, createGrants(db, sealer, env.STALWART_URL));
    const response = await proxy(
      new Request(
        "https://kontext.test/jmap/download/acc/b1/a.pdf?accept=application%2Fpdf&view=1",
      ),
    );
    expect(response.headers.get("content-disposition")).toBe("inline; filename*=UTF-8''a.pdf");
  });
});
