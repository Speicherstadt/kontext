/**
 * Geplante Mails, wenn etwas dazwischenkommt: Was gelöscht wurde, geht nicht raus, und was nie
 * rausging, liegt nicht unter „Gesendet“. App und Demo-Server zusammen, mit dem Takt des Servers.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoServer } from "@/demo/server";
import { createStore } from "@/demo/store";
import type { JmapClient } from "@/jmap/client";
import { stopSending } from "@/jmap/scheduled";
import { copySent } from "@/jmap/sent-copy";
import { unsend } from "@/jmap/submissions";
import { useMailActions } from "@/mail-core/actions";
import { useSnoozeActions } from "../snooze/queries";
import { fileScheduled } from "./queries";

const app = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/auth/auth", () => ({ useClient: () => app.client }));
vi.mock("@/directory/queries", () => ({ useMe: () => "jonas" }));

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

type Call = (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;

const setup = () => {
  const store = { ...createStore(), user: "jonas" };
  const handle = createDemoServer(store, ORIGIN);
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) =>
    handle(new Request(`${ORIGIN}${path}`, init)),
  );
  const request = async (methodCalls: unknown[]) => {
    const response = await fetch("/jmap/", {
      method: "POST",
      body: JSON.stringify({ methodCalls }),
    });
    return ((await response.json()) as { methodResponses: [string, never][] }).methodResponses;
  };
  const server: Call = async (name, args) => (await request([[name, args, "0"]]))[0]![1];
  const client = { request, call: server };
  app.client = client;
  const jmap = client as unknown as JmapClient;
  const queryClient = new QueryClient();
  const file = (mail: { accountId: string; emailId: string; sendAt: string }) =>
    fileScheduled(jmap, queryClient, mail);
  /** Plant eine Mail an Anna, wie der Composer es tut. */
  const plan = async (accountId: string, inMs = HOUR) => {
    const sendAt = new Date(Date.now() + inMs).toISOString();
    const email = {
      mailboxIds: { [`${accountId}-sent`]: true },
      keywords: { $seen: true },
      to: [{ email: "anna@weber-haustechnik.test" }],
      subject: "Später",
      bodyValues: {},
    };
    const envelope = { mailFrom: { parameters: { HOLDUNTIL: sendAt } } };
    const answers = await request([
      ["Email/set", { accountId, create: { d: email } }, "0"],
      ["EmailSubmission/set", { accountId, create: { s: { emailId: "#d", envelope } } }, "1"],
    ]);
    const emailId = (answers[0]![1] as { created: { d: { id: string } } }).created.d.id;
    await file({ accountId, emailId, sendAt });
    return { accountId, emailId, sendAt };
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return {
    store,
    client,
    jmap,
    queryClient,
    file,
    plan,
    snoozing: () => renderHook(useSnoozeActions, { wrapper }).result.current,
    actions: () => renderHook(useMailActions, { wrapper }).result.current,
    folder: (accountId: string) =>
      [...store.mailboxes.values()].find(
        (box) => box.accountId === accountId && box.role === "scheduled",
      )!.id,
    rolesOf: (emailId: string) =>
      Object.keys(store.emails.get(emailId)?.mailboxIds ?? {}).map(
        (id) => store.mailboxes.get(id)?.role,
      ),
    annaGot: () =>
      [...store.emails.values()].some((e) => e.accountId === "anna" && e.subject === "Später"),
    /** Der Tab geht zu, sobald ein Versand gestoppt ist: Danach kommt keine Anfrage mehr an. */
    closeAfterStop: () => {
      const tab = { isOpen: true };
      vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
        if (!tab.isOpen) throw new Error("Tab zu");
        tab.isOpen = !String(init?.body).includes('"undoStatus":"canceled"');
        return handle(new Request(`${ORIGIN}${path}`, init));
      });
    },
    pass: async (ms: number) => {
      vi.setSystemTime(Date.now() + ms);
      await vi.advanceTimersByTimeAsync(2_000);
    },
  };
};

/** Stalwart hat sie verschickt, der Takt von Kontext war noch nicht da. */
const alreadySent = ({ store }: ReturnType<typeof setup>, emailId: string) => {
  for (const [id, submission] of store.submissions)
    if (submission.emailId === emailId)
      store.submissions.set(id, { ...submission, undoStatus: "final" });
};

/** Eine Mail aus info@ mit der Kopie im eigenen Postfach („Gesendete Mails aufbewahren: beide“). */
const planWithCopy = async (s: ReturnType<typeof setup>) => {
  const mail = await s.plan("info");
  const source = { fromAccountId: "info", emailId: mail.emailId, accountId: "jonas" };
  const copyId = await copySent(s.jmap, { ...source, sentId: "jonas-sent" });
  await s.file({ accountId: "jonas", emailId: copyId, sendAt: mail.sendAt });
  return { ...mail, copyId };
};

describe("geplante Mails gehen nicht verloren", () => {
  it("löscht sie ganz, auch wenn der Tab gleich nach dem Stoppen zugeht", async () => {
    const s = setup();
    const mail = await s.plan("info");
    s.closeAfterStop();
    await s
      .actions()
      .remove("info", [mail.emailId], s.folder("info"))
      .catch(() => undefined);
    expect(s.rolesOf(mail.emailId)).toEqual(["trash"]);
  });

  it("macht sie mit „Nicht senden“ zum Entwurf, auch wenn der Tab gleich danach zugeht", async () => {
    const s = setup();
    const { emailId } = await s.plan("info");
    const [submission] = [...s.store.submissions.values()].filter((sub) => sub.emailId === emailId);
    s.closeAfterStop();
    const held = { submissionId: submission!.id, emailId };
    await unsend(s.jmap, "info", held, "info-drafts").catch(() => undefined);
    expect(s.rolesOf(emailId)).toEqual(["drafts"]);
    expect(s.store.emails.get(emailId)!.keywords.$draft).toBe(true);
  });

  it("löscht auch eine, deren Versand schon gestoppt war", async () => {
    const s = setup();
    const { emailId } = await s.plan("info");
    await stopSending(s.jmap, "info", [emailId]);
    await s.actions().remove("info", [emailId], s.folder("info"));
    expect(s.rolesOf(emailId)).toEqual(["trash"]);
  });

  it("lässt mit „Nicht senden“ liegen, was schon raus ist", async () => {
    const s = setup();
    const { emailId } = await s.plan("info");
    const [submission] = [...s.store.submissions.values()].filter((sub) => sub.emailId === emailId);
    alreadySent(s, emailId);
    const held = { submissionId: submission!.id, emailId };
    await expect(unsend(s.jmap, "info", held, "info-drafts")).rejects.toThrow("cannotUnsend");
    expect(s.rolesOf(emailId)).toEqual(["scheduled"]);
  });

  it("nie gesendet, liegt sie nicht unter Gesendet, auch wenn sie nur gestoppt wurde", async () => {
    const s = setup();
    const mail = await s.plan("info");
    // Ein anderes Programm stoppt den Versand, ohne die Mail zu verschieben.
    await stopSending(s.jmap, "info", [mail.emailId]);
    await s.pass(2 * HOUR);
    expect(s.annaGot()).toBe(false);
    expect(s.rolesOf(mail.emailId)).toEqual(["drafts"]);
    expect(s.store.emails.get(mail.emailId)!.keywords.$draft).toBe(true);
  });

  it("löscht von zweien die gestoppte und lässt die, die schon raus ist", async () => {
    const s = setup();
    const [stopped, out] = [await s.plan("info"), await s.plan("info")];
    alreadySent(s, out.emailId);
    const removed = s.actions().remove("info", [stopped.emailId, out.emailId], s.folder("info"));
    await expect(removed).rejects.toThrow("Zu spät");
    expect(s.rolesOf(stopped.emailId)).toEqual(["trash"]);
    await s.pass(2 * HOUR);
    expect(s.rolesOf(out.emailId)).toEqual(["sent"]);
  });

  it("stoppt den Versand auch, wenn die Mail aus einem anderen Ordner geöffnet wurde", async () => {
    const s = setup();
    const mail = await s.plan("info");
    await s.actions().remove("info", [mail.emailId], "info-inbox");
    expect(s.rolesOf(mail.emailId)).toEqual(["trash"]);
    await s.pass(2 * HOUR);
    expect(s.annaGot()).toBe(false);
  });

  it("archiviert sie auch von dort nicht", async () => {
    const s = setup();
    const mail = await s.plan("info");
    await expect(s.actions().archive("info", [mail.emailId], "info-inbox")).rejects.toThrow(
      "geplant",
    );
    expect(s.rolesOf(mail.emailId)).toEqual(["scheduled"]);
  });

  it("legt sie auch von dort nicht auf Wiedervorlage", async () => {
    const s = setup();
    const mail = await s.plan("info");
    const until = new Date(Date.now() + HOUR);
    const snoozed = s.snoozing().snooze("info", [mail.emailId], "info-inbox", until);
    await expect(snoozed).rejects.toThrow("geplant");
    expect(s.rolesOf(mail.emailId)).toEqual(["scheduled"]);
  });

  it("stoppt den Versand, wenn die App den neuen Ordner noch nicht kennt", async () => {
    const s = setup();
    const before = [...s.store.mailboxes.values()].filter((box) => box.accountId === "info");
    const mail = await s.plan("info");
    s.queryClient.setQueryData(["info", "mailboxes"], before);
    await s.actions().remove("info", [mail.emailId], s.folder("info"));
    await s.pass(2 * HOUR);
    expect(s.annaGot()).toBe(false);
  });

  it("nimmt beim Löschen die eigene Kopie mit", async () => {
    const s = setup();
    const { emailId, copyId } = await planWithCopy(s);
    await s.actions().remove("info", [emailId], s.folder("info"));
    expect(s.store.emails.has(copyId)).toBe(false);
  });

  it("räumt die Kopie zur Sendezeit weg, wenn jemand anders den Versand gestoppt hat", async () => {
    const s = setup();
    const { emailId, copyId } = await planWithCopy(s);
    await stopSending(s.jmap, "info", [emailId]);
    await s.pass(2 * HOUR);
    expect(s.rolesOf(copyId)).toEqual(["trash"]);
  });

  it("bringt mit der verschickten Mail auch die Kopie nach Gesendet", async () => {
    const s = setup();
    const { emailId, copyId } = await planWithCopy(s);
    await s.pass(2 * HOUR);
    expect([s.rolesOf(emailId), s.rolesOf(copyId)]).toEqual([["sent"], ["sent"]]);
  });

  it("macht aus einer schon verschickten Mail keinen Entwurf", async () => {
    const s = setup();
    const mail = await s.plan("info");
    alreadySent(s, mail.emailId);
    const removed = s.actions().remove("info", [mail.emailId], s.folder("info"));
    await expect(removed).rejects.toThrow("Zu spät");
    expect(s.rolesOf(mail.emailId)).toEqual(["scheduled"]);
  });

  it("holt sie ab, auch wenn die Sendezeit während des Ablegens vorbeigeht", async () => {
    const s = setup();
    const call = s.client.call;
    s.client.call = async (name, args) => {
      if (name === "Email/set" && args.update) {
        s.client.call = call;
        await s.pass(5_000);
      }
      return call(name, args);
    };
    const mail = await s.plan("info", 3_000);
    expect(s.rolesOf(mail.emailId)).toEqual(["scheduled"]);
    await s.pass(60_000);
    expect(s.rolesOf(mail.emailId)).toEqual(["sent"]);
  });

  it("weicht aus, wenn es schon einen eigenen Ordner „Geplant“ gibt", async () => {
    const s = setup();
    const sent = s.store.mailboxes.get("info-sent")!;
    s.store.mailboxes.set("own", { ...sent, id: "own", role: null, name: "geplant" });
    const mail = await s.plan("info");
    expect(s.rolesOf(mail.emailId)).toEqual(["scheduled"]);
    expect(s.store.mailboxes.get(s.folder("info"))!.name).toBe("Geplant (Kontext)");
  });
});
