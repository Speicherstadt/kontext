import { createServer } from "node:net";
import { describe, expect, it } from "vitest";
import { calendarUrl, fetchCalendar, MAX_BYTES } from "./fetch-calendar";

const ICS = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n";
const publicDns = async (host: string) =>
  host === "intern.example" ? ["10.0.0.5"] : ["93.184.216.34"];

/** A fake web: per URL a response. */
const web = (pages: Record<string, () => Response>) => {
  const asked: string[] = [];
  const fetch = (async (input: URL | string) => {
    asked.push(String(input));
    const page = pages[String(input)];
    return page ? page() : new Response("nicht da", { status: 404 });
  }) as typeof globalThis.fetch;
  return { fetch, asked };
};

describe("calendarUrl", () => {
  it("reads webcal as https and refuses what is no web address", () => {
    expect(calendarUrl(" webcal://feiertage.example/de.ics ")?.href).toBe(
      "https://feiertage.example/de.ics",
    );
    expect(calendarUrl("file:///etc/passwd")).toBeNull();
    expect(calendarUrl("kein link")).toBeNull();
  });
});

describe("fetchCalendar", () => {
  it("fetches an iCal file from the internet", async () => {
    const { fetch } = web({ "https://kal.example/a.ics": () => new Response(ICS) });
    expect(
      await fetchCalendar("webcal://kal.example/a.ics", { fetch, resolve: publicDns }),
    ).toEqual({
      ok: true,
      text: ICS,
    });
  });

  it("refuses http, addresses inside and a redirect to inside", async () => {
    const { fetch, asked } = web({
      "https://kal.example/weg.ics": () =>
        new Response(null, { status: 302, headers: { location: "https://intern.example/x.ics" } }),
    });
    const deps = { fetch, resolve: publicDns };
    expect((await fetchCalendar("http://kal.example/a.ics", deps)).ok).toBe(false);
    expect((await fetchCalendar("https://intern.example/a.ics", deps)).ok).toBe(false);
    expect((await fetchCalendar("https://user:pw@kal.example/a.ics", deps)).ok).toBe(false);
    expect(await fetchCalendar("https://kal.example/weg.ics", deps)).toMatchObject({ ok: false });
    expect(asked).toEqual(["https://kal.example/weg.ics"]);
  });

  it("follows a redirect on the internet", async () => {
    const { fetch } = web({
      "https://kal.example/alt.ics": () =>
        new Response(null, { status: 301, headers: { location: "/neu.ics" } }),
      "https://kal.example/neu.ics": () => new Response(ICS),
    });
    expect(
      (await fetchCalendar("https://kal.example/alt.ics", { fetch, resolve: publicDns })).ok,
    ).toBe(true);
  });

  it("refuses what is no calendar, too large or not there", async () => {
    const { fetch } = web({
      "https://kal.example/html": () => new Response("<html></html>"),
      "https://kal.example/gross.ics": () => new Response(`${ICS}${"x".repeat(MAX_BYTES)}`),
    });
    const deps = { fetch, resolve: publicDns };
    expect(await fetchCalendar("https://kal.example/html", deps)).toEqual({
      ok: false,
      error: "Unter dieser Adresse liegt kein Kalender (iCal).",
    });
    expect(await fetchCalendar("https://kal.example/gross.ics", deps)).toEqual({
      ok: false,
      error: "Der Kalender ist größer als 5 MB.",
    });
    expect(await fetchCalendar("https://kal.example/fehlt.ics", deps)).toEqual({
      ok: false,
      error: "Der Kalender antwortet mit 404.",
    });
  });

  it("answers with an error, not a throw, for a broken redirect or a body that breaks off", async () => {
    const { fetch } = web({
      "https://kal.example/kaputt.ics": () =>
        new Response(null, { status: 302, headers: { location: "https://[kaputt/x.ics" } }),
      "https://kal.example/abbruch.ics": () =>
        new Response(
          new ReadableStream({
            start: (controller) => {
              controller.enqueue(new TextEncoder().encode("BEGIN:VCALENDAR\r\n"));
              controller.error(new Error("The operation timed out."));
            },
          }),
        ),
    });
    const deps = { fetch, resolve: publicDns };
    await expect(fetchCalendar("https://kal.example/kaputt.ics", deps)).resolves.toMatchObject({
      ok: false,
    });
    await expect(fetchCalendar("https://kal.example/abbruch.ics", deps)).resolves.toMatchObject({
      ok: false,
    });
  });

  it("connects to the address it checked, not to the name again (DNS rebinding)", async () => {
    // The name was public when checked; when connecting it points inside (here: localhost).
    let connections = 0;
    const inside = createServer((socket) => {
      connections++;
      socket.destroy();
    });
    await new Promise<void>((done) => inside.listen(0, "127.0.0.1", done));
    const { port } = inside.address() as { port: number };
    try {
      // Not awaited to its end: the checked (public) address may not answer in a test.
      await Promise.race([
        fetchCalendar(`https://localhost:${port}/a.ics`, {
          resolve: async () => ["93.184.216.34"],
        }),
        new Promise((done) => setTimeout(done, 500)),
      ]);
    } finally {
      inside.close();
    }
    expect(connections).toBe(0);
  });
});

describe("fetchCalendar at its limits", () => {
  const redirect = (to: string) => () =>
    new Response(null, { status: 302, headers: { location: to } });
  /** Ein Körper, der in Stücken ankommt, und ob der Leser ihn aufgegeben hat. */
  const pieces = (sizes: number[]) => {
    const state = { cancelled: false, pulled: 0 };
    const body = new ReadableStream<Uint8Array>({
      pull: (controller) => {
        const size = sizes[state.pulled];
        if (size === undefined) return controller.close();
        const first = state.pulled === 0 ? new TextEncoder().encode("BEGIN:VCALENDAR") : [];
        const piece = new Uint8Array(size).fill(32);
        piece.set(first);
        state.pulled += 1;
        controller.enqueue(piece);
      },
      cancel: () => {
        state.cancelled = true;
      },
    });
    return { body, state };
  };

  it("follows three redirects and not a fourth", async () => {
    const { fetch, asked } = web({
      "https://kal.example/0": redirect("/1"),
      "https://kal.example/1": redirect("https://kal.example/2"),
      "https://kal.example/2": redirect("/3"),
      "https://kal.example/3": redirect("/4"),
      "https://kal.example/4": () => new Response(ICS),
    });
    const deps = { fetch, resolve: publicDns };
    expect(await fetchCalendar("https://kal.example/1", deps)).toEqual({ ok: true, text: ICS });
    expect(await fetchCalendar("https://kal.example/0", deps)).toEqual({
      ok: false,
      error: "Zu viele Weiterleitungen.",
    });
    expect(asked.slice(4)).toEqual([
      "https://kal.example/0",
      "https://kal.example/1",
      "https://kal.example/2",
      "https://kal.example/3",
    ]);
  });

  it("checks every redirect's target before it connects there", async () => {
    const { fetch, asked } = web({
      "https://kal.example/a": redirect("https://kal.example/b"),
      "https://kal.example/b": redirect("http://kal.example/c"),
      "https://kal.example/d": redirect("https://user:pw@kal.example/e"),
    });
    const deps = { fetch, resolve: publicDns };
    const refused = {
      ok: false,
      error: "Diese Adresse ruft Kontext nicht ab: nur https im Internet.",
    };
    expect(await fetchCalendar("https://kal.example/a", deps)).toEqual(refused);
    expect(await fetchCalendar("https://kal.example/d", deps)).toEqual(refused);
    expect(asked).toEqual([
      "https://kal.example/a",
      "https://kal.example/b",
      "https://kal.example/d",
    ]);
  });

  it("takes a redirect without a target as the answer it is, and a failed connection as none", async () => {
    const { fetch } = web({
      "https://kal.example/ohne": () => new Response(null, { status: 302 }),
      "https://kal.example/tot": () => {
        throw new Error("ECONNREFUSED");
      },
    });
    const deps = { fetch, resolve: publicDns };
    expect(await fetchCalendar("https://kal.example/ohne", deps)).toEqual({
      ok: false,
      error: "Der Kalender antwortet mit 302.",
    });
    expect(await fetchCalendar("https://kal.example/tot", deps)).toEqual({
      ok: false,
      error: "Der Kalender ist nicht erreichbar.",
    });
  });

  it("reads exactly 5 MB in pieces, and gives up at one byte more", async () => {
    const full = pieces([MAX_BYTES - 1000, 999, 1]);
    const over = pieces([MAX_BYTES - 1000, 999, 1, 1, 1000]);
    const { fetch } = web({
      "https://kal.example/voll.ics": () => new Response(full.body),
      "https://kal.example/mehr.ics": () => new Response(over.body),
    });
    const deps = { fetch, resolve: publicDns };
    const fetched = await fetchCalendar("https://kal.example/voll.ics", deps);
    expect(fetched.ok && fetched.text.length).toBe(MAX_BYTES);
    expect(await fetchCalendar("https://kal.example/mehr.ics", deps)).toEqual({
      ok: false,
      error: "Der Kalender ist größer als 5 MB.",
    });
    expect(over.state.cancelled).toBe(true);
    expect(full.state.cancelled).toBe(false);
  });

  it("reads a body that comes in very many small pieces", async () => {
    const many = pieces(Array.from({ length: 30_000 }, () => 16));
    const { fetch } = web({ "https://kal.example/klein.ics": () => new Response(many.body) });
    const fetched = await fetchCalendar("https://kal.example/klein.ics", {
      fetch,
      resolve: publicDns,
    });
    expect(fetched.ok && fetched.text.length).toBe(480_000);
  });

  it("is done right after the last piece: no call per piece waits for the end", async () => {
    const last = Promise.withResolvers<void>();
    const sent = { pieces: 0 };
    const reader = {
      read: async () => {
        if (sent.pieces < 5000) {
          sent.pieces += 1;
          return { done: false, value: new TextEncoder().encode("BEGIN:VCALENDAR\r\n") };
        }
        last.resolve();
        return { done: true, value: undefined };
      },
      cancel: async () => {},
    };
    const response = {
      ok: true,
      status: 200,
      headers: new Headers(),
      body: { getReader: () => reader },
    };
    const fetch = (async () => response) as unknown as typeof globalThis.fetch;
    const done = { yes: false };
    const run = fetchCalendar("https://kal.example/kette.ics", { fetch, resolve: publicDns }).then(
      (fetched) => {
        done.yes = true;
        return fetched;
      },
    );
    await last.promise;
    // Eine Kette wartender Aufrufe bräuchte nach dem letzten Stück mehrere Schritte je Stück.
    for (const _ of Array.from({ length: 50 })) await Promise.resolve();
    expect(done.yes).toBe(true);
    expect((await run).ok).toBe(true);
  });
});
