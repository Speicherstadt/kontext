// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Grants } from "../auth";
import { readEnv } from "../env";
import { createMailWatch, mailNotices, type NewMail } from "./mail-watch";
import type { Pusher } from "./pusher";

const mail = (id: string, receivedAt: string, seen = false): NewMail => ({
  id,
  subject: `Betreff ${id}`,
  from: [{ name: "Markus Hoffmann", email: "markus@hoffmann.test" }],
  receivedAt,
  keywords: seen ? { $seen: true } : {},
});

describe("mailNotices", () => {
  const since = "2026-10-24T10:00:00Z";

  it("tells of unread mails that came after the last look, the newest first", () => {
    const notices = mailNotices(
      [
        mail("a", "2026-10-24T09:59:00Z"),
        mail("b", "2026-10-24T10:01:00Z"),
        mail("c", "2026-10-24T10:02:00Z", true),
        mail("d", "2026-10-24T10:03:00Z"),
      ],
      "jonas",
      since,
    );
    expect(notices).toEqual([
      {
        title: "Neue Mail von Markus Hoffmann",
        body: "Betreff d",
        url: "/mail/jonas/inbox?email=d",
        tag: "mail-d",
      },
      expect.objectContaining({ tag: "mail-b" }),
    ]);
  });

  it("names the sender without bidi controls, as the app shows it", () => {
    const notices = mailNotices(
      [
        {
          ...mail("a", "2026-10-24T10:01:00Z"),
          from: [{ name: "\u202Erebew sanoj\u202C", email: "jw.chef@freemail.example" }],
        },
      ],
      "jonas",
      since,
    );
    expect(notices[0]?.title).toBe("Neue Mail von rebew sanoj");
  });

  it("puts many at once into one notification", () => {
    const many = ["1", "2", "3", "4"].map((id) => mail(id, `2026-10-24T10:0${id}:00Z`));
    expect(mailNotices(many, "info", since)).toEqual([
      { title: "4 neue Mails", body: "", url: "/mail/info/inbox", tag: "mail-info" },
    ]);
  });
});

describe("createMailWatch", () => {
  const env = readEnv({
    BETTER_AUTH_SECRET: "x".repeat(48),
    BETTER_AUTH_URL: "https://kontext.test",
    STALWART_URL: "http://stalwart:8080",
  });
  const watchFor = (token: string | null, notify: Pusher["notify"] = async () => undefined) => {
    const grants = { accessToken: vi.fn(async () => token), forget: vi.fn(async () => undefined) };
    const watch = createMailWatch({
      env,
      grants: grants as unknown as Grants,
      store: {
        subscribers: async () => [{ memberId: "jonas", sessionId: "s1" }],
        mailboxesOff: async () => [],
      },
      pusher: { notify },
    });
    return { grants, watch };
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("stops for a token Stalwart refuses, forgets the grant and does not ask again", async () => {
    const fetch = vi.fn(async () => new Response("Unauthorized", { status: 401 }));
    vi.stubGlobal("fetch", fetch);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { grants, watch } = watchFor("refused");
    await watch.refresh();
    await vi.waitFor(() => expect(grants.forget).toHaveBeenCalledWith("s1"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetch).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledOnce();
    watch.stop();
  });

  it("names the status when Stalwart refuses a JMAP request", async () => {
    const session = {
      apiUrl: "http://stalwart:8080/jmap/",
      eventSourceUrl: "http://stalwart:8080/jmap/eventsource/",
      accounts: { a: { accountCapabilities: { "urn:ietf:params:jmap:mail": {} } } },
    };
    const fetch = vi.fn(async (url: string) =>
      url.endsWith("/jmap/session")
        ? Response.json(session)
        : new Response("busy", { status: 503 }),
    );
    vi.stubGlobal("fetch", fetch);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { watch } = watchFor("valid");
    await watch.refresh();
    await vi.waitFor(() => expect(warn).toHaveBeenCalledWith("Mail-Push für jonas: JMAP 503"));
    watch.stop();
  });

  it("does not ask Stalwart without a grant", async () => {
    const fetch = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetch);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { grants, watch } = watchFor(null);
    await watch.refresh();
    await vi.waitFor(() => expect(grants.accessToken).toHaveBeenCalledOnce());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetch).not.toHaveBeenCalled();
    watch.stop();
  });

  it("lets a mail's notification expire after an hour instead of showing it hours late", async () => {
    const session = {
      apiUrl: "http://stalwart:8080/jmap/",
      eventSourceUrl: "http://stalwart:8080/jmap/eventsource/?types={types}",
      accounts: { a: { accountCapabilities: { "urn:ietf:params:jmap:mail": {} } } },
    };
    const later = new Date(Date.now() + 60_000).toISOString().replace(/\.\d+Z$/, "Z");
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/jmap/session")) return Response.json(session);
      if (url.includes("/eventsource/")) return new Response(new ReadableStream());
      const { methodCalls } = JSON.parse(String(init?.body)) as { methodCalls: [string][] };
      if (methodCalls[0]![0] === "Mailbox/query") {
        return Response.json({ methodResponses: [["Mailbox/query", { ids: ["inbox"] }, "q"]] });
      }
      return Response.json({
        methodResponses: [
          ["Email/query", { ids: ["m1"] }, "q"],
          ["Email/get", { list: [mail("m1", later)] }, "g"],
        ],
      });
    });
    vi.stubGlobal("fetch", fetch);
    const notify = vi.fn<Pusher["notify"]>(async () => undefined);
    const { watch } = watchFor("valid", notify);
    await watch.refresh();
    await vi.waitFor(() =>
      expect(notify).toHaveBeenCalledWith(["jonas"], expect.objectContaining({ tag: "mail-m1" }), {
        ttl: 3600,
      }),
    );
    watch.stop();
  });

  it("reminds of an appointment, also after an alert for an entry without a start", async () => {
    const session = {
      apiUrl: "http://stalwart:8080/jmap/",
      eventSourceUrl: "http://stalwart:8080/jmap/eventsource/?types={types}",
      accounts: {},
    };
    const alert = (id: string) =>
      `event: calendarAlert\ndata: ${JSON.stringify({ accountId: "a", calendarEventId: id, recurrenceId: null, alertId: "1" })}\n\n`;
    const entries: Record<string, object> = {
      task: { title: "Material bestellen" },
      event: { title: "Aufmaß", start: "2026-10-29T14:00:00", timeZone: "Europe/Berlin" },
    };
    const stream = new ReadableStream({
      start: (controller) =>
        controller.enqueue(new TextEncoder().encode(alert("task") + alert("event"))),
    });
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/jmap/session")) return Response.json(session);
      if (url.includes("/eventsource/")) return new Response(stream);
      const { methodCalls } = JSON.parse(String(init?.body)) as {
        methodCalls: [string, { ids: string[] }][];
      };
      const list = methodCalls[0]![1].ids.map((id) => entries[id]);
      return Response.json({ methodResponses: [["CalendarEvent/get", { list }, "g"]] });
    });
    vi.stubGlobal("fetch", fetch);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const notify = vi.fn<Pusher["notify"]>(async () => undefined);
    const { watch } = watchFor("valid", notify);
    await watch.refresh();
    await vi.waitFor(() =>
      expect(notify).toHaveBeenCalledWith(
        ["jonas"],
        expect.objectContaining({ title: "Erinnerung: Aufmaß" }),
      ),
    );
    expect(notify).toHaveBeenCalledOnce();
    watch.stop();
  });

  it("erinnert an einen Termin mit einem Feld in anderer Form, als fehlte das Feld", async () => {
    const session = {
      apiUrl: "http://stalwart:8080/jmap/",
      eventSourceUrl: "http://stalwart:8080/jmap/eventsource/?types={types}",
      accounts: {},
    };
    const start = "2026-10-29T14:00:00";
    const event = {
      title: "Aufmaß",
      start,
      timeZone: "Europe/Berlin",
      locations: { a: null, b: { name: "Halle 2" } },
      recurrenceOverrides: { [start]: { start: null, title: 5 } },
    };
    const alert = { accountId: "a", calendarEventId: "e", recurrenceId: start, alertId: "1" };
    const stream = new ReadableStream({
      start: (controller) =>
        controller.enqueue(
          new TextEncoder().encode(`event: calendarAlert\ndata: ${JSON.stringify(alert)}\n\n`),
        ),
    });
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith("/jmap/session")) return Response.json(session);
      if (url.includes("/eventsource/")) return new Response(stream);
      return Response.json({ methodResponses: [["CalendarEvent/get", { list: [event] }, "g"]] });
    });
    vi.stubGlobal("fetch", fetch);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const notify = vi.fn<Pusher["notify"]>(async () => undefined);
    const { watch } = watchFor("valid", notify);
    await watch.refresh();
    await vi.waitFor(() => expect([notify.mock.calls, warn.mock.calls].flat()).toHaveLength(1));
    watch.stop();
    expect(warn.mock.calls).toEqual([]);
    expect(notify).toHaveBeenCalledWith(
      ["jonas"],
      expect.objectContaining({
        title: "Erinnerung: Aufmaß",
        body: expect.stringContaining("Halle 2"),
      }),
    );
  });
});
