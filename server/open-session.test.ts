// @vitest-environment node
import { expect, it, vi } from "vitest";
import { openSession } from "./open-session";

vi.mock("better-auth/cookies", () => ({ setSessionCookie: vi.fn() }));
vi.mock("./stalwart", () => ({ whoAmI: async () => ({ email: "anna@firma.test" }) }));

it("nennt die Adresse und die Kennung der neuen Sitzung, nicht ihren Zugang", async () => {
  const internalAdapter = {
    findUserByEmail: async () => ({ user: { id: "u1", name: "Anna" } }),
    createSession: async () => ({ id: "s1", token: "geheim" }),
  };
  const save = vi.fn(async () => {});
  const ctx = { context: { internalAdapter } } as unknown as Parameters<typeof openSession>[0];
  const tokens = { accessToken: "a", refreshToken: "r", accessExpiresAt: new Date() };
  const deps = { stalwartUrl: "", grants: { save }, nameOf: async () => "Anna" };
  const origin = { secondStep: "code" as const };
  expect(await openSession(ctx, deps, tokens, origin)).toEqual({
    email: "anna@firma.test",
    session: "s1",
  });
  expect(save).toHaveBeenCalledWith("s1", tokens, origin);
});
