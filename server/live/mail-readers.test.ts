import { describe, expect, it } from "vitest";
import type { SessionAccount } from "../categories/routes";
import type { Viewer } from "../chat/chat";
import { createHub, type LiveEvent } from "./hub";
import { createMailReaderRoutes } from "./mail-reader-routes";
import { createMailReaders, type MailReadersEvent, TTL_MS } from "./mail-readers";

const MAIL = { accountId: "info", emailId: "m1", threadId: "t1" };

/** Ein Hub mit Zuhörern, deren Rechte sich im Test ändern lassen. */
const setUp = () => {
  const clock = { now: 1_000 };
  const rights: Record<string, string[]> = {
    anna: ["anna", "info"],
    jonas: ["jonas", "info"],
    max: ["max"],
  };
  const hub = createHub();
  const heard: Record<string, MailReadersEvent[]> = {};
  for (const me of Object.keys(rights)) {
    heard[me] = [];
    const viewer = (): Viewer => ({ me, accountIds: rights[me]! });
    const send = (event: LiveEvent) => {
      if (event.type === "mail-readers") heard[me]!.push(event);
    };
    hub.subscribe(viewer(), send, async () => viewer());
  }
  const readers = createMailReaders({ hub, now: () => clock.now });
  const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
  return { clock, rights, heard, readers, settled };
};

describe("createMailReaders", () => {
  it("meldet, wer eine Mail offen hat und wer antwortet, und wenn es vorbei ist", async () => {
    const { heard, readers, settled } = setUp();
    readers.report("anna", "tab", { ...MAIL, state: "open" });
    readers.report("anna", "tab", { ...MAIL, state: "reply" });
    readers.report("anna", "tab", null);
    await settled();
    const mail = { emailId: "m1", threadId: "t1", memberId: "anna" };
    expect(heard.jonas!.map((event) => event.readers)).toEqual([
      [{ ...mail, state: "open" }],
      [{ ...mail, state: "reply" }],
      [],
    ]);
    expect(heard.jonas!.map((event) => event.seq)).toEqual([1, 2, 3]);
  });

  it("sagt Leuten ohne das Postfach nichts, und nichts mehr, wer es verliert", async () => {
    const { heard, rights, readers, settled } = setUp();
    readers.report("anna", "tab", { ...MAIL, state: "open" });
    await settled();
    expect(heard.max).toEqual([]);
    expect(heard.jonas).toHaveLength(1);
    // Jonas verliert info@, seine Verbindung steht noch.
    rights.jonas = ["jonas"];
    readers.report("anna", "tab", { ...MAIL, state: "reply" });
    await settled();
    expect(heard.jonas).toHaveLength(1);
  });

  it("schweigt, wenn eine Meldung nur aufgefrischt wird", async () => {
    const { clock, heard, readers, settled } = setUp();
    readers.report("anna", "tab", { ...MAIL, state: "open" });
    clock.now += TTL_MS / 2;
    readers.report("anna", "tab", { ...MAIL, state: "open" });
    clock.now += TTL_MS / 2 + 1;
    readers.sweep();
    await settled();
    expect(heard.jonas).toHaveLength(1);
  });

  it("vergisst, wer sich nicht mehr meldet (Schlafmodus, abgestürzter Browser)", async () => {
    const { clock, heard, readers, settled } = setUp();
    readers.report("anna", "tab", { ...MAIL, state: "reply" });
    clock.now += TTL_MS + 1;
    expect(readers.of(["info"]).info?.readers).toEqual([]);
    readers.sweep();
    await settled();
    expect(heard.jonas!.at(-1)?.readers).toEqual([]);
  });

  it("zählt mehrere Tabs als eine Person, mit dem stärkeren Stand", async () => {
    const { heard, readers, settled } = setUp();
    readers.report("anna", "a", { ...MAIL, state: "reply" });
    readers.report("anna", "b", { ...MAIL, state: "open" });
    readers.report("anna", "b", null);
    await settled();
    // Der zweite Tab ändert nichts, was andere sehen.
    expect(heard.jonas).toHaveLength(1);
    expect(readers.of(["info"]).info?.readers).toEqual([
      { emailId: "m1", threadId: "t1", memberId: "anna", state: "reply" },
    ]);
  });

  it("hält je Person nur begrenzt viele Tabs", () => {
    const { readers } = setUp();
    for (const n of Array.from({ length: 100 }, (_, index) => index)) {
      readers.report("anna", `tab${n}`, { ...MAIL, emailId: `m${n}`, state: "open" });
    }
    expect(readers.of(["info"]).info?.readers.length).toBeLessThanOrEqual(20);
  });
});

describe("/api/mail-readers", () => {
  const routes = (accounts: SessionAccount[] | null, groups = ["info"]) => {
    const { readers, heard, settled } = setUp();
    const app = createMailReaderRoutes({
      readers,
      accountsOf: async () => accounts,
      isGroup: async (_request, id) => groups.includes(id),
    });
    const send = (body: unknown) =>
      app.request("/", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    return { app, send, readers, heard, settled };
  };
  const own = { id: "anna", isPersonal: true, isReadOnly: false };
  const info = { id: "info", isPersonal: false, isReadOnly: false };
  const report = { tab: "a", mail: { ...MAIL, state: "open" } };

  it("nimmt Meldungen nur für gemeinsame Postfächer, die die Person öffnen darf", async () => {
    const allowed = routes([own, info]);
    expect((await allowed.send(report)).status).toBe(200);
    expect(allowed.readers.of(["info"]).info?.readers).toHaveLength(1);

    const stranger = routes([own]);
    expect((await stranger.send(report)).status).toBe(404);
    expect(stranger.readers.of(["info"]).info?.readers).toEqual([]);

    const nobody = routes(null);
    expect((await nobody.send(report)).status).toBe(401);
  });

  it("nimmt keine für das eigene und kein freigegebenes persönliches Postfach (Vertretung)", async () => {
    const boss = { id: "boss", isPersonal: false, isReadOnly: true };
    const { send, readers } = routes([own, boss]);
    const mail = { ...MAIL, state: "open" };
    expect((await send({ tab: "a", mail: { ...mail, accountId: "boss" } })).status).toBe(404);
    expect((await send({ tab: "a", mail: { ...mail, accountId: "anna" } })).status).toBe(404);
    expect(readers.of(["boss", "anna"]).boss?.readers).toEqual([]);
  });

  it("beendet die Meldung, sobald die Person das Postfach nicht mehr öffnen darf", async () => {
    const accounts = [own, info];
    const { send, readers } = routes(accounts);
    await send(report);
    accounts.pop();
    await send(report);
    expect(readers.of(["info"]).info?.readers).toEqual([]);
  });

  it("nennt den Stand nur für die Postfächer der Person", async () => {
    const { app, readers } = routes([own, info]);
    readers.report("jonas", "x", { ...MAIL, state: "reply" });
    readers.report("jonas", "y", { ...MAIL, accountId: "rechnung", state: "open" });
    const body = (await (await app.request("/")).json()) as { accounts: Record<string, unknown> };
    expect(Object.keys(body.accounts)).toEqual(["anna", "info"]);
    expect(body.accounts.info).toMatchObject({ readers: [{ memberId: "jonas", state: "reply" }] });
  });

  it("weist unvollständige Meldungen ab", async () => {
    const { send } = routes([own, info]);
    expect((await send({ mail: null })).status).toBe(400);
    expect((await send({ tab: "a", mail: { accountId: "info" } })).status).toBe(400);
  });
});
