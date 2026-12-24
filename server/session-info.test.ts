// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { readOnlyInbox, requestOf, sampleSessionInfo, writableInbox } from "./sample-session";

afterEach(() => vi.unstubAllGlobals());

describe("the accounts of a sign-in", () => {
  it("tells a member of info@ from who only reads it, and leaves out a colleague's own account", async () => {
    const { accountsOf } = sampleSessionInfo({
      // Anna shared her address book with Jonas: her account is in his session, without folders.
      jonas: { info: { member: true }, anna: { folders: [] } },
      max: { info: { folders: [readOnlyInbox, { role: "archive" }] } },
    });
    expect(await accountsOf(requestOf("jonas"))).toEqual([
      { id: "jonas", name: "jonas@w.test", isPersonal: true, isReadOnly: false },
      { id: "info", name: "info@w.test", isPersonal: false, isReadOnly: false },
    ]);
    expect(await accountsOf(requestOf("max"))).toEqual([
      { id: "max", name: "max@w.test", isPersonal: true, isReadOnly: false },
      {
        id: "info",
        name: "info@w.test",
        isPersonal: false,
        isReadOnly: true,
        hidesScheduled: true,
      },
    ]);
  });

  it("may change a mailbox handed over to them", async () => {
    const { accountsOf } = sampleSessionInfo({ sandra: { lea: { folders: [writableInbox] } } });
    expect((await accountsOf(requestOf("sandra")))?.[1]).toEqual({
      id: "lea",
      name: "lea@w.test",
      isPersonal: false,
      isReadOnly: false,
      hidesScheduled: true,
    });
  });
});

describe("a share taken back", () => {
  it("counts at once when the app has fetched its JMAP session again", async () => {
    const people: Parameters<typeof sampleSessionInfo>[0] = {
      max: { sandra: { folders: [readOnlyInbox] } },
      jonas: { sandra: { folders: [readOnlyInbox] } },
    };
    const { accountsOf, forget } = sampleSessionInfo(people);
    const idsOf = async (who: string) => (await accountsOf(requestOf(who)))?.map(({ id }) => id);
    expect(await idsOf("max")).toEqual(["max", "sandra"]);
    expect(await idsOf("jonas")).toEqual(["jonas", "sandra"]);
    people.max = {};
    people.jonas = {};
    await forget(requestOf("max"));
    expect(await idsOf("max")).toEqual(["max"]);
    // Nur die eigene Anmeldung; die anderen folgen nach der halben Minute.
    expect(await idsOf("jonas")).toEqual(["jonas", "sandra"]);
  });
});

describe("a share taken back while the accounts are being asked for", () => {
  it("does not leave the old accounts behind", async () => {
    const people: Parameters<typeof sampleSessionInfo>[0] = {
      max: { sandra: { folders: [readOnlyInbox] } },
    };
    const { accountsOf, forget } = sampleSessionInfo(people);
    const answered = globalThis.fetch;
    const gate = Promise.withResolvers<void>();
    const asked = Promise.withResolvers<void>();
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      // The rights are answered; only the name is still to come.
      if (String(init?.body).includes("Identity/get")) {
        asked.resolve();
        await gate.promise;
      }
      return answered(url, init);
    });
    const early = accountsOf(requestOf("max"));
    await asked.promise;
    people.max = {};
    await forget(requestOf("max"));
    gate.resolve();
    await early;
    expect((await accountsOf(requestOf("max")))?.map(({ id }) => id)).toEqual(["max"]);
  });
});

describe("the addresses a person sends as", () => {
  it("are those of the mailboxes they may write to, not of one they only read", async () => {
    const { sendersOf } = sampleSessionInfo({
      jonas: { info: { member: true } },
      max: { info: { folders: [readOnlyInbox] } },
    });
    expect((await sendersOf(requestOf("jonas")))?.map(({ email }) => email)).toEqual([
      "jonas@w.test",
      "info@w.test",
    ]);
    expect((await sendersOf(requestOf("max")))?.map(({ email }) => email)).toEqual(["max@w.test"]);
  });
});
