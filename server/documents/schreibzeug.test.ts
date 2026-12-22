// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { createSchreibzeug } from "./schreibzeug";

afterEach(() => vi.unstubAllGlobals());

const person = { id: "mailbox:m1", email: "info@weber.test", name: "info@weber.test" };

it.each(["list", "createFolder", "shares", "share", "unshare"] as const)(
  "%s gibt auf, wenn Schreibzeug nicht antwortet",
  async (name) => {
    // Antwortet nie, hört aber wie fetch auf das Signal; ohne Signal endet der Test mit "offen".
    vi.stubGlobal("fetch", (_url: string, { signal }: RequestInit = {}) =>
      signal
        ? new Promise((_, reject) => {
            signal.addEventListener("abort", () => reject(signal.reason));
          })
        : Promise.reject(new Error("offen")),
    );
    const schreibzeug = createSchreibzeug({
      url: "http://schreibzeug.test",
      issuer: "http://kontext.test/api/auth",
      sign: async () => "token",
      timeoutMs: 20,
    });
    const calls = {
      list: () => schreibzeug.list(person, null),
      createFolder: () => schreibzeug.createFolder(person, null, "info@weber.test"),
      shares: () => schreibzeug.shares(person, "f1"),
      share: () => schreibzeug.share(person, "f1", "jonas@weber.test", "edit"),
      unshare: () => schreibzeug.unshare(person, "f1", "u1"),
    };
    await expect(calls[name]()).rejects.toMatchObject({ name: "TimeoutError" });
  },
);
