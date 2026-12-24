import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoServer } from "@/demo/server";
import { createStore } from "@/demo/store";
import { type JmapClient, jmapError } from "@/jmap/client";
import { stopSending } from "@/jmap/scheduled";
import { copySent } from "@/jmap/sent-copy";
import { fileScheduled } from "./queries";

const ORIGIN = "https://demo.test";
const HOUR = 3_600_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-12-24T10:00:00Z"));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Die App gegen den Demo-Server: seine Routen für /api/scheduled sind die des echten Servers. */
const setup = () => {
  const store = { ...createStore(), user: "jonas" };
  const handle = createDemoServer(store, ORIGIN);
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) =>
    handle(new Request(`${ORIGIN}${path}`, init)),
  );
  const request = async (methodCalls: unknown[]) => {
    const body = JSON.stringify({ methodCalls });
    const response = await fetch("/jmap/", { method: "POST", body });
    return ((await response.json()) as { methodResponses: [string, never][] }).methodResponses;
  };
  const client = {
    request,
    call: async (name: string, args: unknown) => (await request([[name, args, "0"]]))[0]![1],
  } as unknown as JmapClient;
  const queryClient = new QueryClient();
  const sendAt = new Date(Date.now() + HOUR).toISOString();

  /** Eine Mail von `accountId` an Anna, wie der Composer sie plant: gehalten, unter „Gesendet“. */
  const plan = async (accountId: string) => {
    const email = { mailboxIds: { [`${accountId}-sent`]: true }, keywords: { $seen: true } };
    const to = [{ email: "anna@weber-haustechnik.test" }];
    const answers = await request([
      [
        "Email/set",
        { accountId, create: { d: { ...email, to, subject: "Später", bodyValues: {} } } },
        "0",
      ],
      [
        "EmailSubmission/set",
        {
          accountId,
          create: {
            s: {
              emailId: "#d",
              envelope: { mailFrom: { parameters: { HOLDUNTIL: sendAt } } },
            },
          },
        },
        "1",
      ],
    ]);
    const emailId = (answers[0]![1] as { created: { d: { id: string } } }).created.d.id;
    return { accountId, emailId, sendAt };
  };
  const rolesOf = (emailId: string) =>
    Object.keys(store.emails.get(emailId)!.mailboxIds).map((id) => store.mailboxes.get(id)?.role);
  const annaGot = () =>
    [...store.emails.values()].some((e) => e.accountId === "anna" && e.subject === "Später");
  const pass = async (ms: number) => {
    vi.setSystemTime(Date.now() + ms);
    await vi.advanceTimersByTimeAsync(2_000);
  };
  return { store, client, queryClient, plan, rolesOf, annaGot, pass };
};

describe("Später senden", () => {
  it("legt die Mail nach Geplant und nach dem Versand nach Gesendet", async () => {
    const { client, queryClient, plan, rolesOf, annaGot, pass } = setup();
    const mail = await plan("info");
    await fileScheduled(client, queryClient, mail);
    expect(rolesOf(mail.emailId)).toEqual(["scheduled"]);
    await pass(HOUR / 2);
    expect(rolesOf(mail.emailId)).toEqual(["scheduled"]);
    expect(annaGot()).toBe(false);
    await pass(HOUR);
    expect(annaGot()).toBe(true);
    expect(rolesOf(mail.emailId)).toEqual(["sent"]);
  });

  it("nimmt für die zweite Mail denselben Ordner", async () => {
    const { store, client, queryClient, plan } = setup();
    for (const mail of [await plan("info"), await plan("info")])
      await fileScheduled(client, queryClient, mail);
    const folders = [...store.mailboxes.values()].filter(({ role }) => role === "scheduled");
    expect(folders.map(({ accountId, name }) => [accountId, name])).toEqual([["info", "Geplant"]]);
  });

  it("lässt die Mail unter Gesendet, wenn sich die Zeit nicht merken lässt", async () => {
    const { client, queryClient, plan, rolesOf } = setup();
    const mail = await plan("info");
    const past = new Date(Date.now() - HOUR).toISOString();
    await expect(fileScheduled(client, queryClient, { ...mail, sendAt: past })).rejects.toThrow();
    expect(rolesOf(mail.emailId)).toEqual(["sent"]);
  });

  it("stoppt beim Löschen den Versand; ist sie schon raus, bleibt nichts zu stoppen", async () => {
    const { client, plan, annaGot, pass, store } = setup();
    const { emailId } = await plan("info");
    await stopSending(client, "info", [emailId]);
    await pass(2 * HOUR);
    expect(annaGot()).toBe(false);
    expect([...store.submissions.values()].map(({ undoStatus }) => undoStatus)).toContain(
      "canceled",
    );
    await stopSending(client, "info", [emailId]);
  });

  it("löscht die eigene Kopie nicht, als wäre damit der Versand gestoppt", async () => {
    const { client, plan } = setup();
    const { emailId } = await plan("info");
    const copy = { fromAccountId: "info", emailId, accountId: "jonas", sentId: "jonas-sent" };
    const copyId = await copySent(client, copy);
    await expect(stopSending(client, "jonas", [copyId])).rejects.toThrow("Kopie");
  });

  it("sagt einer Vertretung, warum sie die Mail nicht löschen kann", async () => {
    const { client, plan } = setup();
    const { emailId } = await plan("info");
    const call = client.call.bind(client) as (...args: unknown[]) => Promise<unknown>;
    const deputy = {
      call: async (...args: unknown[]) => {
        if (args[0] === "EmailSubmission/query")
          throw jmapError("The accountId given …", "accountNotSupportedByMethod");
        return call(...args);
      },
    } as unknown as JmapClient;
    await expect(stopSending(deputy, "info", [emailId])).rejects.toThrow("senden darf");
  });
});
