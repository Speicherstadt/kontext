// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { createSchreibzeug } from "./schreibzeug";

afterEach(() => vi.unstubAllGlobals());

const UNREACHABLE = "Dokumente ist gerade nicht erreichbar. Bitte später noch einmal versuchen.";
const person = { id: "mailbox:m1", email: "info@weber.test", name: "info@weber.test" };

it.each(["list", "createFolder", "shares", "share", "unshare", "endSessions"] as const)(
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
    const schreibzeug = client();
    const calls = {
      list: () => schreibzeug.list(person, null),
      createFolder: () => schreibzeug.createFolder(person, null, "info@weber.test"),
      shares: () => schreibzeug.shares(person, "f1"),
      share: () => schreibzeug.share(person, "f1", "jonas@weber.test", "edit"),
      unshare: () => schreibzeug.unshare(person, "f1", "u1"),
      endSessions: () => schreibzeug.endSessions(person),
    };
    await expect(calls[name]()).rejects.toMatchObject({
      message: UNREACHABLE,
      cause: { name: "TimeoutError" },
    });
  },
);

const client = () =>
  createSchreibzeug({
    url: "http://schreibzeug.test",
    issuer: "http://kontext.test/api/auth",
    sign: async () => "token",
    timeoutMs: 20,
  });

it("sagt es auch so, wenn die Antwort mittendrin aufhört", async () => {
  vi.stubGlobal(
    "fetch",
    async (_url: string, { signal }: RequestInit = {}) =>
      new Response(
        new ReadableStream({
          start: (controller) =>
            signal?.addEventListener("abort", () => controller.error(signal.reason)),
        }),
      ),
  );
  await expect(client().list(person, null)).rejects.toThrow(UNREACHABLE);
});

it("sagt es auch so, wenn keine Verbindung zustande kommt", async () => {
  vi.stubGlobal("fetch", async () => {
    throw new TypeError("fetch failed");
  });
  await expect(client().list(person, null)).rejects.toThrow(UNREACHABLE);
});

it("gibt eine Ablehnung mit ihrem Text und Status weiter", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({ error: { message: "Diesen Ordner gibt es nicht." } }, { status: 404 }),
  );
  await expect(client().shares(person, "f1")).rejects.toMatchObject({
    message: "Diesen Ordner gibt es nicht.",
    status: 404,
  });
});
