// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { SECOND_STEP_REQUIRED } from "@/lib/second-step-required";
import type { Auth } from "./auth";
import { createGrants } from "./auth";
import type { Sealer } from "./crypto";
import type { Db } from "./db";
import { readEnv } from "./env";
import { createSecondStepGate, withSecondStep } from "./second-step-gate/gate";
import { saveDuty } from "./second-step-gate/policy";
import { addSession, testDatabase } from "./test-database";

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

// let: je Test eine frische Datenbank, in der ein Zugang mit zweiter Stufe steht
let marked: ReturnType<typeof testDatabase>;

const unlocked = { awaitsSetup: async () => false };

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
    const proxy = createJmapProxy(env, auth, createGrants(db, sealer, env.STALWART_URL), unlocked);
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

  it("starts the event stream at once, before Stalwart has anything to tell", async () => {
    // let: der Strom gibt seinen Controller erst beim Anlegen heraus.
    let stalwart!: ReadableStreamDefaultController<Uint8Array>;
    const cancelled = vi.fn();
    const quiet = new ReadableStream<Uint8Array>({
      start: (controller) => {
        stalwart = controller;
      },
      cancel: cancelled,
    });
    vi.stubGlobal(
      "fetch",
      async () => new Response(quiet, { headers: { "content-type": "text/event-stream" } }),
    );
    const proxy = createJmapProxy(env, auth, createGrants(db, sealer, env.STALWART_URL), unlocked);
    const response = await proxy(new Request("https://kontext.test/jmap/eventsource/?types=*"));
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    const first = await Promise.race([
      reader.read().then(({ value }) => value),
      new Promise((resolve) => setTimeout(() => resolve("nichts"), 200)),
    ]);
    expect(first).toBe(": connected\n\n");
    stalwart.enqueue(new TextEncoder().encode("event: state\ndata: {}\n\n"));
    expect((await reader.read()).value).toBe("event: state\ndata: {}\n\n");
    await reader.cancel();
    await vi.waitFor(() => expect(cancelled).toHaveBeenCalled());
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
    const proxy = createJmapProxy(env, auth, createGrants(db, sealer, env.STALWART_URL), unlocked);
    const response = await proxy(
      new Request(
        "https://kontext.test/jmap/download/acc/b1/a.pdf?accept=application%2Fpdf&view=1",
      ),
    );
    expect(response.headers.get("content-disposition")).toBe("inline; filename*=UTF-8''a.pdf");
  });

  // Der Stichtag für die zweite Stufe kommt, während die Anfrage schon hinter der Sperre ist.
  it.each([
    ["bevor sie den Zugang hat", async () => null, async () => new Response("{}")],
    [
      "während Stalwart antwortet",
      async () => "access",
      async () => new Response("", { status: 401 }),
    ],
  ])("behält die Sitzung für die Einrichtung: %s", async (_when, accessToken, upstream) => {
    vi.stubGlobal("fetch", upstream);
    const revokeSession = vi.fn();
    const forget = vi.fn();
    const proxy = createJmapProxy(
      env,
      { api: { ...auth.api, revokeSession } } as unknown as Auth,
      { ...createGrants(db, sealer, env.STALWART_URL), accessToken, forget },
      { awaitsSetup: async () => true },
    );
    const response = await proxy(new Request("https://kontext.test/jmap/session"));
    expect(revokeSession).not.toHaveBeenCalled();
    expect(forget).not.toHaveBeenCalled();
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: SECOND_STEP_REQUIRED });
  });

  // Ohne Zeile in `stalwart_grant` ist jede Sitzung „gesperrt“, auch eine mit zweiter Stufe.
  it.each([
    ["Stalwart erneuert ihn nicht", 1, async () => new Response("", { status: 401 })],
    [
      "Stalwart kennt ihn nicht mehr, und eine zweite Anfrage merkte es zuerst",
      Date.now() + 3_600_000,
      async () => {
        marked.sqlite.exec("DELETE FROM stalwart_grant");
        return new Response("", { status: 401 });
      },
    ],
  ])(
    "meldet nach dem Stichtag ab, wer mit zweiter Stufe den Zugang verliert: %s",
    async (_why, expires, upstream) => {
      marked = testDatabase();
      addSession(marked.sqlite, { id: "s1", user: "max", mark: "code" });
      marked.sqlite.prepare("UPDATE stalwart_grant SET access_expires_at = ?").run(expires);
      await saveDuty(marked.db, { from: "2020-01-01T00:00:00.000Z" });
      const gate = createSecondStepGate(marked.db);
      const grants = createGrants(marked.db, sealer, env.STALWART_URL, async () => ({
        status: "rejected",
      }));
      vi.stubGlobal("fetch", upstream);
      const revokeSession = vi.fn();
      const proxy = createJmapProxy(
        env,
        { api: { ...auth.api, revokeSession } } as unknown as Auth,
        withSecondStep(grants, gate),
        gate,
      );
      const response = await proxy(new Request("https://kontext.test/jmap/session"));
      expect(response.status).toBe(401);
      expect(revokeSession).toHaveBeenCalledOnce();
    },
  );

  it("meldet auch niemanden ab, wenn sich der Stichtag dann nicht lesen lässt", async () => {
    const revokeSession = vi.fn();
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const proxy = createJmapProxy(
      env,
      { api: { ...auth.api, revokeSession } } as unknown as Auth,
      { ...createGrants(db, sealer, env.STALWART_URL), accessToken: async () => null },
      { awaitsSetup: () => Promise.reject(new Error("nicht lesbar")) },
    );
    const response = await proxy(new Request("https://kontext.test/jmap/session"));
    expect(revokeSession).not.toHaveBeenCalled();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: SECOND_STEP_REQUIRED });
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
  });
});
