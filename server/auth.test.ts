// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createAuth, DISABLED_PATHS, type Grants } from "./auth";
import type { Db } from "./db";
import { readEnv } from "./env";

// The tables without bun:sqlite, which Vitest's Node does not have.
vi.mock("./db", async () => ({
  schema: { ...(await import("./db/schema")), ...(await import("./db/oauth-schema")) },
}));

const env = readEnv({
  BETTER_AUTH_SECRET: "x".repeat(48),
  BETTER_AUTH_URL: "https://kontext.test",
});
// Disabled routes answer before anything reaches the database.
const auth = createAuth(env, {} as Db, {} as Grants, async () => "");

describe("Better Auth's own routes", () => {
  it("are off where they would change a person or hand out tokens", async () => {
    for (const path of DISABLED_PATHS) {
      const response = await auth.handler(
        new Request(`https://kontext.test/api/auth${path}`, {
          method: path === "/token" ? "GET" : "POST",
          headers: { "content-type": "application/json", origin: "https://kontext.test" },
          body: path === "/token" ? undefined : JSON.stringify({ name: "Chef" }),
        }),
      );
      expect(response.status, path).toBe(404);
    }
  });

  // Sitzungen enden nur über Kontexts eigene Wege (server/wiring/sign-in.ts, server/access).
  it.each([
    "/revoke-session",
    "/revoke-sessions",
    "/revoke-other-sessions",
    "/oauth2/end-session",
    "/oauth2/end-session/confirm",
  ])("ends no session at %s", async (path) => {
    const response = await auth.handler(
      new Request(`https://kontext.test/api/auth${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://kontext.test" },
        body: "{}",
      }),
    );
    expect(response.status).toBe(404);
  });

  it("applies @speicherstadt/auth-baseline defaults", () => {
    expect(auth.options.advanced?.ipAddress?.ipAddressHeaders).toEqual(["x-kontext-client-ip"]);
    expect(auth.options.account?.accountLinking?.disableImplicitLinking).toBe(true);
    expect(auth.options.account?.storeAccountCookie).toBe(false);
    expect(auth.options.rateLimit?.enabled).toBe(true);
    expect(auth.options.rateLimit?.max).toBe(20);
    expect(auth.options.logger?.log).toBeTypeOf("function");

    const highLimit = createAuth(
      readEnv({
        BETTER_AUTH_SECRET: "x".repeat(48),
        BETTER_AUTH_URL: "https://kontext.test",
        SIGN_IN_PER_MINUTE: "1000",
      }),
      {} as Db,
      {} as Grants,
      async () => "",
    );
    expect(highLimit.options.rateLimit?.max).toBe(1000);
  });
});
