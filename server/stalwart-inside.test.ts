// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Grants } from "./auth";
import { createDavAuth } from "./dav/auth";
import { readEnv } from "./env";
import { createUserJmap } from "./external/user-jmap";
import { createServerJmap } from "./jmap-server";
import { createMailWatch } from "./push/mail-watch";
import { createSnoozeWaker } from "./snooze/waker";
import { createRuleTasks } from "./tasks/from-rules";

/**
 * Die JMAP-Sitzung nennt die öffentliche Adresse von Stalwart; der Server spricht mit ihm unter
 * seiner Adresse im Netz des Servers, mit demselben Pfad und denselben Parametern.
 */
const INSIDE = "http://stalwart:8080";
const env = readEnv({
  BETTER_AUTH_SECRET: "x".repeat(48),
  BETTER_AUTH_URL: "https://kontext.test",
  STALWART_URL: INSIDE,
});
const MAIL = "urn:ietf:params:jmap:mail";
const session = {
  apiUrl: "https://mail.firma.de/jmap/?v=1",
  uploadUrl: "https://mail.firma.de/jmap/upload/{accountId}/?v=2",
  downloadUrl: "https://mail.firma.de/jmap/download/{accountId}/{blobId}/{name}?accept={type}",
  eventSourceUrl: "https://mail.firma.de/jmap/eventsource/?types={types}",
  primaryAccounts: { [MAIL]: "jonas" },
  accounts: {
    jonas: { name: "jonas@firma.de", isPersonal: true, accountCapabilities: { [MAIL]: {} } },
    info: { name: "info@firma.de", isPersonal: false, accountCapabilities: { [MAIL]: {} } },
  },
};

/** Stalwart antwortet auf jeden Aufruf mit leeren Listen; `urls`: was gefragt wurde. */
const stalwart = () => {
  const urls: string[] = [];
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    urls.push(url);
    if (url.endsWith("/jmap/session")) return Response.json(session);
    if (url.includes("/upload/")) return Response.json({ blobId: "b1" });
    if (url.includes("/eventsource/")) return new Response(new ReadableStream());
    if (url.includes("/download/")) return new Response("mail");
    const { methodCalls } = JSON.parse(String(init?.body)) as {
      methodCalls: [string, unknown, string][];
    };
    return Response.json({
      methodResponses: methodCalls.map(([name, , id]) => [name, { ids: ["x"], list: [] }, id]),
    });
  });
  vi.stubGlobal("fetch", fetch);
  return urls;
};

const grants = { accessToken: async () => "token", forget: async () => undefined };
const API = `${INSIDE}/jmap/?v=1`;

afterEach(() => vi.unstubAllGlobals());

describe("Stalwart unter seiner Adresse im Server", () => {
  it("beim Abruf weiterer Postfächer", async () => {
    const urls = stalwart();
    const jmap = await createUserJmap(env, grants)("s1");
    await jmap!.call([["Mailbox/get", {}, "m"]]);
    await jmap!.download("jonas", "b1");
    expect(urls.slice(1)).toEqual([
      API,
      expect.stringMatching(
        /^http:\/\/stalwart:8080\/jmap\/download\/jonas\/b1\/mail\.eml\?accept=/,
      ),
    ]);
  });

  it("beim Import mit der Anmeldung eines Mitglieds", async () => {
    const urls = stalwart();
    const jmap = createServerJmap({ env, grants, sessions: async () => ["s1"] });
    await jmap.importMessage("info", new Uint8Array([1]));
    expect(urls[1]).toBe(`${INSIDE}/jmap/upload/info/?v=2`);
    expect(new Set(urls.slice(2))).toEqual(new Set([API]));
  });

  it("beim Zurückholen zurückgestellter Mails", async () => {
    const urls = stalwart();
    const owner = { by: "jonas", userId: "u-jonas", createdAt: new Date() };
    const due = { accountId: "info", emailId: "m1", until: "", ...owner };
    const waker = createSnoozeWaker({
      env,
      grants,
      store: {
        due: async () => [due],
        remove: async () => undefined,
        sessionsFor: async () => [{ sessionId: "s1", userId: "u-jonas" }],
      },
      notify: async () => undefined,
    });
    await waker.tick();
    expect(new Set(urls.slice(1))).toEqual(new Set([API]));
  });

  it("beim Warten auf neue Mails", async () => {
    const urls = stalwart();
    const watch = createMailWatch({
      env,
      grants: grants as unknown as Grants,
      store: {
        subscribers: async () => [{ memberId: "jonas", sessionId: "s1" }],
        mailboxesOff: async () => [],
      },
      pusher: { notify: async () => undefined },
    });
    await watch.refresh();
    const stream = `${INSIDE}/jmap/eventsource/?types=Email%2CCalendarAlert`;
    await vi.waitFor(() => expect(urls).toContain(stream));
    watch.stop();
    expect(urls[1]).toBe(API);
  });

  it("bei Aufgaben aus Regeln", async () => {
    const urls = stalwart();
    const ruleTasks = createRuleTasks({
      env,
      grants,
      sessions: async () => ["s1"],
      store: { create: async (task) => task as never },
    });
    await ruleTasks.tick();
    expect(new Set(urls.slice(1))).toEqual(new Set([API]));
  });

  it("bei den Rechten einer CalDAV-Anmeldung", async () => {
    const urls = stalwart();
    const auth = createDavAuth(env);
    await auth(`Basic ${Buffer.from("jonas@firma.de:x").toString("base64")}`, "10.0.0.1");
    expect(urls.slice(1)).toEqual([API]);
  });
});
