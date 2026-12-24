// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RESURFACED } from "../../server/snooze/snooze";
import { createDemoServer } from "./server";
import { createStore, type StoredEmail } from "./store";

const ORIGIN = "https://demo.test";
const NOW = Date.parse("2026-10-24T10:00:00Z");
const HOUR = 3_600_000;
const JSON_HEADERS = { "content-type": "application/json" };

// The server looks at held and due mails every second; the clock is set by hand.
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

type Answer = [string, { created: Record<string, { id: string }> }, string];
type Snoozes = { snoozes: { emailId: string; until: string; noReply?: boolean }[] };

const demo = () => {
  const store = createStore();
  const handle = createDemoServer(store, ORIGIN);
  /** A request as this person; null: nobody is signed in. */
  const as = async (person: string | null, path: string, init: RequestInit = {}) => {
    store.user = person;
    const response = (await handle(new Request(`${ORIGIN}${path}`, init)))!;
    return { status: response.status, body: (await response.json()) as unknown };
  };
  const send = (person: string | null, method: string, path: string, body: unknown) =>
    as(person, path, { method, headers: JSON_HEADERS, body: JSON.stringify(body) });
  const jmap = async (person: string, methodCalls: unknown[]) =>
    ((await send(person, "POST", "/jmap/", { methodCalls })).body as { methodResponses: Answer[] })
      .methodResponses;
  const snoozesOf = async (person: string, accountId: string) =>
    (await as(person, `/api/snoozes?accountId=${accountId}`)).body as Snoozes;
  const mail = (accountId: string, subject: string) =>
    [...store.emails.values()].find((e) => e.accountId === accountId && e.subject === subject)!;
  const folderOf = (email: StoredEmail) =>
    Object.keys(email.mailboxIds).map((id) => store.mailboxes.get(id)?.role ?? id);
  /** The clock runs on; the server's one-second beat looks at what is due. */
  const wait = async (hours: number) => {
    vi.setSystemTime(Date.now() + hours * HOUR);
    await vi.advanceTimersByTimeAsync(1000);
  };
  const untilIn = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
  return { store, handle, as, send, jmap, snoozesOf, mail, folderOf, wait, untilIn };
};

/** What the app does to put a mail away: the folder if missing, the time, then the move. */
const putAway = async (d: ReturnType<typeof demo>, person: string, subject: string, hours = 4) => {
  const email = d.mail(person, subject);
  const [, created] = (
    await d.jmap(person, [
      [
        "Mailbox/set",
        { accountId: person, create: { s: { name: "Wiedervorlage", role: "snoozed" } } },
        "c",
      ],
    ])
  )[0]!;
  const snoozedId = created.created.s!.id;
  const until = d.untilIn(hours);
  const put = await d.send(person, "PUT", "/api/snoozes", {
    accountId: person,
    emailIds: [email.id],
    until,
  });
  expect(put.status).toBe(200);
  await d.jmap(person, [
    [
      "Email/set",
      {
        accountId: person,
        update: {
          [email.id]: { [`mailboxIds/${person}-inbox`]: null, [`mailboxIds/${snoozedId}`]: true },
        },
      },
      "m",
    ],
  ]);
  return { email, snoozedId, until };
};

describe("Wiedervorlage in the demo", () => {
  it("lists what is put away, and takes it out again", async () => {
    const d = demo();
    const email = d.mail("anna", "Urlaubsplanung Januar");
    const until = d.untilIn(24);
    const put = await d.send("anna", "PUT", "/api/snoozes", {
      accountId: "anna",
      emailIds: [email.id],
      until,
    });
    expect(put.status).toBe(200);
    expect((await d.snoozesOf("anna", "anna")).snoozes).toMatchObject([
      { emailId: email.id, until },
    ]);

    const removed = await d.send("anna", "POST", "/api/snoozes/remove", {
      accountId: "anna",
      emailIds: [email.id],
    });
    expect(removed.status).toBe(200);
    expect((await d.snoozesOf("anna", "anna")).snoozes).toEqual([]);
  });

  it("puts a mail into the folder as the app does", async () => {
    const d = demo();
    const { email, snoozedId } = await putAway(d, "anna", "Urlaubsplanung Januar");
    expect(Object.keys(email.mailboxIds)).not.toContain(snoozedId);
    expect(Object.keys(d.mail("anna", "Urlaubsplanung Januar").mailboxIds)).toEqual([snoozedId]);
    expect(d.folderOf(d.mail("anna", "Urlaubsplanung Januar"))).toEqual(["snoozed"]);
  });

  it("brings the mail back to the inbox when it is due: unread, marked, and forgotten", async () => {
    const d = demo();
    const { email } = await putAway(d, "anna", "Urlaubsplanung Januar", 4);
    // Read before, so “unread” is the Wiedervorlage's doing.
    d.store.emails.get(email.id)!.keywords = { $seen: true };

    await d.wait(3);
    expect(d.folderOf(d.mail("anna", "Urlaubsplanung Januar"))).toEqual(["snoozed"]);

    await d.wait(2);
    const back = d.mail("anna", "Urlaubsplanung Januar");
    expect(d.folderOf(back)).toEqual(["inbox"]);
    expect(back.keywords).toEqual({ [RESURFACED]: true });
    expect((await d.snoozesOf("anna", "anna")).snoozes).toEqual([]);
  });

  it("tells the open app that the mail came back", async () => {
    const d = demo();
    await putAway(d, "anna", "Urlaubsplanung Januar", 1);
    // The app's push stream (RFC 8620 §7.3), opened after the mail was put away.
    d.store.user = "anna";
    const stream = await d.handle(new Request(`${ORIGIN}/jmap/eventsource/?types=*`));
    const reader = stream!.body!.getReader();
    const first = reader.read();
    await d.wait(2);
    expect(new TextDecoder().decode((await first).value)).toContain("StateChange");
    await reader.cancel();
  });

  it("does not bring back a mail someone moved on in the meantime", async () => {
    const d = demo();
    const { email, snoozedId } = await putAway(d, "anna", "Urlaubsplanung Januar", 4);
    await d.jmap("anna", [
      [
        "Email/set",
        {
          accountId: "anna",
          update: {
            [email.id]: { [`mailboxIds/${snoozedId}`]: null, "mailboxIds/anna-Archiv": true },
          },
        },
        "m",
      ],
    ]);
    await d.wait(5);
    expect(Object.keys(d.mail("anna", "Urlaubsplanung Januar").mailboxIds)).toEqual([
      "anna-Archiv",
    ]);
    expect(d.mail("anna", "Urlaubsplanung Januar").keywords[RESURFACED]).toBeUndefined();
    expect((await d.snoozesOf("anna", "anna")).snoozes).toEqual([]);
  });

  it("refuses a time in the past, another person's mailbox, and nobody signed in", async () => {
    const d = demo();
    const email = d.mail("anna", "Urlaubsplanung Januar");
    const body = (accountId: string, until: string) => ({ accountId, emailIds: [email.id], until });
    const past = await d.send("anna", "PUT", "/api/snoozes", body("anna", d.untilIn(-1)));
    expect(past.status).toBe(400);
    const foreign = await d.send("jonas", "PUT", "/api/snoozes", body("anna", d.untilIn(1)));
    expect(foreign.status).toBe(403);
    const signedOut = await d.send(null, "PUT", "/api/snoozes", body("anna", d.untilIn(1)));
    expect(signedOut.status).toBe(401);
    expect((await d.as(null, "/api/snoozes?accountId=anna")).status).toBe(401);
  });

  it("starts with a mail put away at Jonas's and in info@, to come back later", async () => {
    const d = demo();
    const jonas = (await d.snoozesOf("jonas", "jonas")).snoozes;
    const info = (await d.snoozesOf("jonas", "info")).snoozes;
    expect(jonas).toHaveLength(1);
    expect(info).toHaveLength(1);
    for (const { until } of [...jonas, ...info]) expect(Date.parse(until)).toBeGreaterThan(NOW);
    // Both wait in their folder (role "snoozed"), not in the inbox.
    expect(d.folderOf(d.store.emails.get(jonas[0]!.emailId)!)).toEqual(["snoozed"]);
    expect(d.folderOf(d.store.emails.get(info[0]!.emailId)!)).toEqual(["snoozed"]);
    // Colleagues see info@'s as well.
    expect((await d.snoozesOf("sandra", "info")).snoozes).toEqual(info);
  });

  it("holds a due mail while nobody who sees its mailbox is signed in", async () => {
    const d = demo();
    const [seeded] = (await d.snoozesOf("jonas", "info")).snoozes;
    vi.setSystemTime(Date.parse(seeded!.until) + HOUR);

    d.store.user = null;
    await vi.advanceTimersByTimeAsync(2000);
    // Max is no member of info@.
    d.store.user = "max";
    await vi.advanceTimersByTimeAsync(2000);
    expect(d.folderOf(d.store.emails.get(seeded!.emailId)!)).toEqual(["snoozed"]);
    expect((await d.snoozesOf("sandra", "info")).snoozes).toHaveLength(1);

    d.store.user = "sandra";
    await vi.advanceTimersByTimeAsync(2000);
    expect(d.folderOf(d.store.emails.get(seeded!.emailId)!)).toEqual(["inbox"]);
    expect((await d.snoozesOf("sandra", "info")).snoozes).toEqual([]);
  });

  it("does not stop at a mail that cannot come back", async () => {
    const d = demo();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const [jonas] = (await d.snoozesOf("jonas", "jonas")).snoozes;
    const [info] = (await d.snoozesOf("jonas", "info")).snoozes;
    // info@ has no inbox any more: waking its mail fails, as it would on a server without one.
    // It is the first one due; Jonas's own comes after it.
    expect(Date.parse(info!.until)).toBeLessThan(Date.parse(jonas!.until));
    d.store.mailboxes.delete("info-inbox");
    vi.setSystemTime(Date.parse(jonas!.until) + HOUR);
    await vi.advanceTimersByTimeAsync(1000);
    expect(warn).toHaveBeenCalled();
    expect(d.folderOf(d.store.emails.get(jonas!.emailId)!)).toEqual(["inbox"]);
    expect((await d.snoozesOf("jonas", "info")).snoozes.map((s) => s.emailId)).toEqual([
      info!.emailId,
    ]);
    warn.mockRestore();
  });

  describe("“Erinnern, wenn keine Antwort kommt”", () => {
    const sentMail = async (d: ReturnType<typeof demo>) => {
      const email = d.mail("anna", "Urlaubsplanung Januar");
      d.store.emails.set(email.id, {
        ...email,
        mailboxIds: { "anna-sent": true },
        keywords: { $seen: true },
        from: [{ name: "Anna Weber", email: "anna@weber-haustechnik.test" }],
      });
      const put = await d.send("anna", "PUT", "/api/snoozes", {
        accountId: "anna",
        emailIds: [email.id],
        until: d.untilIn(2),
        noReply: true,
      });
      expect(put.status).toBe(200);
      return email;
    };

    it("brings an unanswered sent mail to the inbox as well", async () => {
      const d = demo();
      const email = await sentMail(d);
      await d.wait(3);
      const back = d.store.emails.get(email.id)!;
      expect(d.folderOf(back).sort()).toEqual(["inbox", "sent"]);
      expect(back.keywords).toEqual({ [RESURFACED]: true });
      expect((await d.snoozesOf("anna", "anna")).snoozes).toEqual([]);
    });

    it("leaves an answered one in Sent", async () => {
      const d = demo();
      const email = await sentMail(d);
      d.store.emails.set("answer", {
        ...email,
        id: "answer",
        messageId: ["answer@kunde.test"],
        mailboxIds: { "anna-inbox": true },
        keywords: {},
        from: [{ name: "Kunde", email: "kunde@example.test" }],
        inReplyTo: email.messageId,
        references: email.messageId,
      });
      await d.wait(3);
      expect(d.folderOf(d.store.emails.get(email.id)!)).toEqual(["sent"]);
      expect((await d.snoozesOf("anna", "anna")).snoozes).toEqual([]);
    });
  });
});
