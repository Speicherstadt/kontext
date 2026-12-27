// @vitest-environment node
import { runTool } from "@speicherstadt/mcp";
import { describe, expect, it, vi } from "vitest";
import { type JmapClient, jmapError } from "@/jmap/client";
import type { Identity } from "@/model/jmap";
import { senderOf } from "./draft-sender";
import type { AccountInfo, Reader } from "./reader";
import {
  appointmentForm,
  colleagueAddresses,
  createWriter,
  type TaskApi,
  taskApiOf,
} from "./writer";

const account = (patch: Partial<AccountInfo> = {}): AccountInfo => ({
  id: "d",
  name: "jonas@weber-haustechnik.test",
  personal: true,
  readOnly: false,
  mail: true,
  calendars: true,
  contacts: true,
  ...patch,
});

const identity = (email: string): Identity => ({
  id: email,
  name: "Jonas Weber",
  email,
  replyTo: null,
  bcc: null,
  textSignature: "",
  htmlSignature: "",
});

describe("an agent's appointment", () => {
  it("is an hour from the start unless told otherwise", () => {
    expect(appointmentForm({ title: "Aufmaß", start: "2026-11-03 09:00" })).toMatchObject({
      title: "Aufmaß",
      date: "2026-11-03",
      startTime: "09:00",
      endDate: "2026-11-03",
      endTime: "10:00",
      allDay: false,
    });
    expect(
      appointmentForm({ title: "x", start: "2026-11-03T09:00", durationMinutes: 90 }).endTime,
    ).toBe("10:30");
    expect(
      appointmentForm({ title: "x", start: "2026-11-03 09:00", end: "2026-11-03 12:15" }).endTime,
    ).toBe("12:15");
  });

  it("is all day for a bare date", () => {
    expect(
      appointmentForm({ title: "Urlaub", start: "2026-12-24", end: "2026-12-31" }),
    ).toMatchObject({ allDay: true, date: "2026-12-24", endDate: "2026-12-31" });
  });

  it("needs a title, a date and an end after the start", () => {
    expect(() => appointmentForm({ title: " ", start: "2026-11-03 09:00" })).toThrow("Titel");
    expect(() => appointmentForm({ title: "x", start: "morgen" })).toThrow("Kein Datum");
    expect(() =>
      appointmentForm({ title: "x", start: "2026-11-03 09:00", end: "2026-11-03 08:00" }),
    ).toThrow("Ende");
  });
});

describe("whom an agent invites", () => {
  const team = [
    { id: "a", name: "Anna Weber", email: "anna@weber-haustechnik.test" },
    { id: "m", name: "Max Weber", email: "Max@weber-haustechnik.test" },
    { id: "x", name: "Ohne Adresse", email: null },
  ];
  const organizer = "jonas@weber-haustechnik.test";

  it("are colleagues, by address or id, each once, without the organizer", () => {
    expect(
      colleagueAddresses(
        ["Anna Weber <ANNA@weber-haustechnik.test>", "m", "anna@weber-haustechnik.test"],
        [...team, { id: "j", name: "Jonas", email: organizer }],
        organizer,
      ),
    ).toEqual(["anna@weber-haustechnik.test", "max@weber-haustechnik.test"]);
    expect(
      colleagueAddresses(["j"], [{ id: "j", name: "J", email: organizer }], organizer),
    ).toEqual([]);
  });

  it("never are people outside the company", () => {
    expect(() =>
      colleagueAddresses(["a", "markus.hoffmann@hoffmann-bau.test", "x"], team, organizer),
    ).toThrow(
      "Nur Kollegen der Firma können eingeladen werden (list_colleagues), nicht: markus.hoffmann@hoffmann-bau.test, x",
    );
  });

  it("refuse an entry that holds an outside address after a colleague's", () => {
    expect(() =>
      colleagueAddresses(
        ["anna@weber-haustechnik.test, markus.hoffmann@hoffmann-bau.test"],
        team,
        organizer,
      ),
    ).toThrow("Nur Kollegen");
  });

  it("are checked before anything is written", async () => {
    const call = vi.fn();
    const w = createWriter({
      client: { call } as unknown as JmapClient,
      reader: {
        accounts: async () => [account()],
        colleagues: async () => team,
      } as unknown as Reader,
      taskApi: async () => ({ status: 200, body: {} }),
    });
    call.mockResolvedValueOnce({ list: [{ id: "cal", name: "Kalender", isDefault: true }] });
    await expect(
      w.createAppointment({
        title: "Aufmaß",
        start: "2026-11-03 09:00",
        attendees: ["markus.hoffmann@hoffmann-bau.test"],
      }),
    ).rejects.toThrow("Nur Kollegen");
    expect(call.mock.calls.map(([method]) => method)).not.toContain("CalendarEvent/set");
  });
});

describe("the sender of a draft", () => {
  it("is the account's own address, else its first identity", () => {
    const info = account({ id: "b", name: "info@weber-haustechnik.test", personal: false });
    const identities = [
      identity("jonas@weber-haustechnik.test"),
      identity("info@weber-haustechnik.test"),
    ];
    expect(senderOf(identities, info)?.email).toBe("info@weber-haustechnik.test");
    expect(senderOf([identity("x@y.test")], info)?.email).toBe("x@y.test");
    expect(senderOf([], info)).toBeUndefined();
  });
});

describe("tasks through the task routes", () => {
  it("calls them in-process with JSON", async () => {
    const request = vi.fn(async (_path: string, init: RequestInit) =>
      Response.json({ echo: JSON.parse(String(init.body)) }, { status: 201 }),
    );
    const api = taskApiOf({ request });
    expect(await api("POST", "/", { title: "x" })).toEqual({
      status: 201,
      body: { echo: { title: "x" } },
    });
    expect(request.mock.calls[0]![1]).toMatchObject({
      method: "POST",
      headers: { "content-type": "application/json" },
    });
  });

  const writer = (taskApi: TaskApi, accounts = [account()]) =>
    createWriter({
      client: {} as JmapClient,
      reader: { accounts: async () => accounts } as unknown as Reader,
      taskApi,
    });

  it("creates a task on the own board unless another is named", async () => {
    const taskApi = vi.fn<TaskApi>(async (_m, _p, body) => ({
      status: 201,
      body: { task: { id: "t1", title: (body as { title: string }).title, dueDate: "2026-11-02" } },
    }));
    const done = await writer(taskApi).createTask({
      title: "Rückruf Keller",
      dueDate: "2026-11-02",
    });
    expect(done).toEqual({
      message: "Aufgabe „Rückruf Keller“ angelegt, fällig 2026-11-02.",
      taskId: "t1",
    });
    expect(taskApi).toHaveBeenCalledWith(
      "POST",
      "/",
      expect.objectContaining({ accountId: "d", links: [] }),
    );
    await writer(taskApi).createTask({ title: "x", accountId: "b" });
    expect(taskApi).toHaveBeenLastCalledWith(
      "POST",
      "/",
      expect.objectContaining({ accountId: "b" }),
    );
  });

  it("passes on what the routes refuse, e.g. a read-only board", async () => {
    const refuse: TaskApi = async () => ({
      status: 403,
      body: { error: "Dieses Postfach ist nur zum Lesen." },
    });
    await expect(writer(refuse).createTask({ title: "x" })).rejects.toThrow("nur zum Lesen");
    await expect(writer(refuse).updateTask({ taskId: "t1", status: "done" })).rejects.toThrow(
      "nur zum Lesen",
    );
  });

  it("refuses an unknown account when linking a mail or contact", async () => {
    const taskApi: TaskApi = async () => ({ status: 201, body: { task: { id: "t1" } } });
    await expect(
      writer(taskApi).createTask({ title: "x", email: { accountId: "zz", emailId: "e1" } }),
    ).rejects.toThrow("Unbekanntes Konto: zz");
    await expect(
      writer(taskApi).createTask({ title: "x", contact: { accountId: "zz", contactId: "c1" } }),
    ).rejects.toThrow("Unbekanntes Konto: zz");
  });
});

describe("writing in a mailbox", () => {
  it("is refused where the account may only be read", async () => {
    const readOnly = account({
      id: "c",
      name: "rechnung@weber-haustechnik.test",
      personal: false,
      readOnly: true,
    });
    const w = createWriter({
      client: {} as JmapClient,
      reader: { accounts: async () => [account(), readOnly] } as unknown as Reader,
      taskApi: async () => ({ status: 200, body: {} }),
    });
    await expect(w.createDraft({ accountId: "c", text: "x", to: ["a@b.test"] })).rejects.toThrow(
      "nur zum Lesen",
    );
    await expect(
      w.createAppointment({ accountId: "zz", title: "x", start: "2026-11-03" }),
    ).rejects.toThrow("Unbekanntes Konto");
  });
});

describe("a draft in a mailbox one is only the deputy for", () => {
  const anna = account({ id: "a", name: "anna@weber-haustechnik.test", personal: false });
  /** Stalwart gives the senders only to members (assert_is_member, crates/jmap/src/api/request.rs). */
  const draftWhere = async (type: string) => {
    const call = vi.fn(async (method: string) => {
      if (method === "Identity/get") throw jmapError("No access", type);
      return { list: [{ id: "dr", role: "drafts" }] };
    });
    const upload = vi.fn();
    const w = createWriter({
      client: { call, upload } as unknown as JmapClient,
      reader: { accounts: async () => [account(), anna] } as unknown as Reader,
      taskApi: async () => ({ status: 200, body: {} }),
    });
    const attachments = [{ name: "a.txt", type: "text/plain", contentBase64: "eA==" }];
    const draft = { accountId: "a", to: ["a@b.test"], text: "x", attachments };
    const answer = JSON.stringify(await runTool(() => w.createDraft(draft), vi.fn()));
    expect(call.mock.calls.map(([method]) => method)).not.toContain("Email/set");
    expect(upload).not.toHaveBeenCalled();
    return answer;
  };

  it("tells the agent why not and where it works, and saves nothing", async () => {
    for (const type of ["forbidden", "accountNotSupportedByMethod"]) {
      const answer = await draftWhere(type);
      expect(answer).toContain("In anna@weber-haustechnik.test");
      expect(answer).toContain("ohne accountId");
    }
  });

  it("does not take another error of Stalwart for that", async () => {
    expect(await draftWhere("serverFail")).not.toContain("Vertretung");
  });
});

describe("writing in a full mailbox", () => {
  /** Wie Stalwart v1.3.2 bei vollem Speicher antwortet, für Mail, Kontakt und Termin gleich. */
  const full = {
    call: async (method: string, args: Record<string, unknown>) => {
      if (method === "Identity/get") return { list: [identity(account().name)] };
      if (method === "Mailbox/get") return { list: [{ id: "dr", role: "drafts" }] };
      if (method.endsWith("/set")) {
        const refused = { type: "overQuota", description: "You have exceeded your account quota." };
        const ids = Object.keys({ ...(args.create as object), ...(args.update as object) });
        const failed = Object.fromEntries(ids.map((id) => [id, refused]));
        return args.update ? { notUpdated: failed } : { notCreated: failed };
      }
      return { list: [{ id: "x", name: "Mein", isDefault: true }] };
    },
  } as unknown as JmapClient;
  const w = createWriter({
    client: full,
    reader: { accounts: async () => [account()], colleagues: async () => [] } as unknown as Reader,
    taskApi: async () => ({ status: 200, body: {} }),
  });

  it.each([
    ["Entwurf", () => w.createDraft({ to: ["a@b.test"], text: "x" })],
    ["Kontakt", () => w.createCard({ given: "A" })],
    ["geänderter Kontakt", () => w.updateCard({ accountId: "d", contactId: "x", given: "A" })],
    ["Termin", () => w.createAppointment({ title: "x", start: "2026-11-03" })],
  ])("says so to the agent: %s", async (_what, write) => {
    const answer = await runTool(write, vi.fn());
    expect(JSON.stringify(answer)).toContain("Speicher von jonas@weber-haustechnik.test ist voll");
  });
});

describe("changing a contact", () => {
  it("changes only the fields given and keeps the second number", async () => {
    const card = {
      id: "k",
      addressBookIds: { b: true },
      name: { components: [{ kind: "given", value: "Petra" }] },
      emails: { e1: { address: "petra@keller.test" }, e2: { address: "p@privat.test" } },
      phones: { p1: { number: "1", features: { voice: true } }, p2: { number: "2" } },
    };
    const call = vi.fn(async (method: string) =>
      method === "ContactCard/get" ? { list: [card] } : { updated: { k: null } },
    );
    const w = createWriter({
      client: { call } as unknown as JmapClient,
      reader: { accounts: async () => [account()] } as unknown as Reader,
      taskApi: async () => ({ status: 200, body: {} }),
    });
    await w.updateCard({ accountId: "d", contactId: "k", phone: "3", jobTitle: "Meisterin" });
    const [, args] = call.mock.calls[1] as unknown as [string, { update: { k: object } }];
    expect(args.update.k).toEqual({
      phones: { p1: { number: "3", features: { voice: true } }, p2: { number: "2" } },
      titles: { t1: { "@type": "Title", kind: "title", name: "Meisterin" } },
    });
  });

  /** Eine Karte mit Feldern in anderer Form als in RFC 9553. */
  const stored = { id: "k", name: { full: 5, components: 5 }, emails: { a: null }, phones: 5 };
  const withStored = () => {
    const call = vi.fn(async (method: string) =>
      method === "ContactCard/get" ? { list: [stored] } : { updated: { k: null } },
    );
    const taskApi = vi.fn<TaskApi>(async () => ({
      status: 201,
      body: { task: { id: "t", title: "x" } },
    }));
    const w = createWriter({
      client: { call } as unknown as JmapClient,
      reader: { accounts: async () => [account()] } as unknown as Reader,
      taskApi,
    });
    return { w, call, taskApi };
  };

  it("liest ein Feld in anderer Form, als fehlte es", async () => {
    const { w, call } = withStored();
    await w.updateCard({ accountId: "d", contactId: "k", given: "Petra", phone: "3" });
    const [, args] = call.mock.calls[1] as unknown as [string, { update: { k: object } }];
    expect(args.update.k).toEqual({
      name: { components: [{ kind: "given", value: "Petra" }], isOrdered: true },
      phones: { p1: { number: "3", features: { voice: true }, contexts: { work: true } } },
    });
  });

  it("verknüpft auch einen solchen Kontakt mit einer Aufgabe", async () => {
    const { w, taskApi } = withStored();
    await w.createTask({ title: "x", contact: { accountId: "d", contactId: "k" } });
    expect(taskApi.mock.calls[0]?.[2]).toMatchObject({ links: [{ ref: "k", label: "—" }] });
  });
});

describe("a draft's attachments", () => {
  const PDF = "JVBERi0xLjcK"; // "%PDF-1.7\n", nine bytes
  const info = account({ id: "b", name: "info@weber-haustechnik.test", personal: false });
  const shared = account({
    id: "c",
    name: "rechnung@weber-haustechnik.test",
    personal: false,
    readOnly: true,
  });
  const part = (patch: Record<string, unknown> = {}) => ({
    partId: "3",
    blobId: "blob-rechnung",
    type: "application/pdf",
    name: "Rechnung 4711.pdf",
    size: 220_000,
    cid: null,
    disposition: "attachment",
    ...patch,
  });
  const mail = (parts: unknown[]) => ({
    id: "m1",
    threadId: "t1",
    messageId: ["original@hoffmann-bau.test"],
    subject: "Rechnung",
    from: [{ name: "Petra Hoffmann", email: "petra@hoffmann-bau.test" }],
    to: [{ name: null, email: "jonas@weber-haustechnik.test" }],
    receivedAt: "2026-12-01T08:00:00Z",
    textBody: [{ partId: "1", blobId: "blob-text", type: "text/plain", name: null, size: 5 }],
    htmlBody: [],
    bodyValues: { "1": { value: "Hallo" } },
    attachments: parts,
  });
  type Args = { accountId: string; ids?: string[]; create?: Record<string, never> };

  /** Stalwart with one mail (m1) in the given account; every call is kept. */
  const stalwart = (parts: unknown[] = [part()], mailIn = "d") => {
    const uploaded = (args: Args): Record<string, unknown> => ({
      created: Object.fromEntries(
        Object.keys(args.create ?? {}).map((key) => [key, { id: `up-${key}` }]),
      ),
    });
    const answers: Record<string, (args: Args) => Record<string, unknown>> = {
      "Identity/get": () => ({ list: [identity("jonas@weber-haustechnik.test")] }),
      "Mailbox/get": () => ({ list: [{ id: "dr", name: "Entwürfe", role: "drafts" }] }),
      "Email/get": ({ accountId, ids }) => ({
        list: accountId === mailIn && ids?.[0] === "m1" ? [mail(parts)] : [],
      }),
      "Blob/upload": uploaded,
      "Email/set": () => ({ created: { draft: { id: "neu" } } }),
    };
    const call = vi.fn(async (method: string, args: Args, _using?: string[]) =>
      answers[method]!(args),
    );
    const sent = (method: string) =>
      call.mock.calls.filter(([name]) => name === method).map(([, args]) => args);
    const files = () => {
      const [set] = sent("Email/set") as unknown as {
        create: { draft: { bodyStructure: { subParts: unknown[] } } };
      }[];
      return set!.create.draft.bodyStructure.subParts.slice(1);
    };
    const writer = createWriter({
      client: { call } as unknown as JmapClient,
      reader: { accounts: async () => [account(), info, shared] } as unknown as Reader,
      taskApi: async () => ({ status: 200, body: {} }),
    });
    return { answers, call, sent, files, writer };
  };
  const text = { text: "Anbei.", to: ["petra@hoffmann-bau.test"] };
  const pdf = { name: "Formular.pdf", type: "application/pdf", contentBase64: PDF };

  it("come as Base64, are uploaded and hang on the draft", async () => {
    const { writer, sent, files } = stalwart();
    const done = await writer.createDraft({
      ...text,
      attachments: [pdf, { ...pdf, name: "Zweites.pdf" }],
    });
    expect(sent("Blob/upload")).toEqual([
      {
        accountId: "d",
        create: {
          a0: { data: [{ "data:asBase64": PDF }], type: "application/pdf" },
          a1: { data: [{ "data:asBase64": PDF }], type: "application/pdf" },
        },
      },
    ]);
    expect(files()).toEqual([
      {
        blobId: "up-a0",
        name: "Formular.pdf",
        type: "application/pdf",
        disposition: "attachment",
      },
      { blobId: "up-a1", name: "Zweites.pdf", type: "application/pdf", disposition: "attachment" },
    ]);
    // The message goes into the connection's log: names, never the content.
    expect(done.message).toContain("mit Anhang „Formular.pdf“, „Zweites.pdf“");
    expect(JSON.stringify(done)).not.toContain(PDF);
  });

  it("go into the shared mailbox the draft is written in", async () => {
    const { writer, sent, files } = stalwart();
    await writer.createDraft({ ...text, accountId: "b", attachments: [pdf] });
    expect(sent("Blob/upload")).toMatchObject([{ accountId: "b" }]);
    expect(sent("Email/set")).toMatchObject([{ accountId: "b" }]);
    expect(files()).toMatchObject([{ blobId: "up-a0" }]);
  });

  it("come from the mail that is answered, without an upload", async () => {
    const { writer, sent, files } = stalwart();
    await writer.createDraft({
      text: "Anbei zurück.",
      replyToEmailId: "m1",
      attachments: [{ fromEmailId: "m1", partId: "3" }],
    });
    expect(sent("Blob/upload")).toEqual([]);
    expect(sent("Email/set")).toMatchObject([
      { create: { draft: { subject: "Re: Rechnung", inReplyTo: ["original@hoffmann-bau.test"] } } },
    ]);
    expect(files()).toEqual([
      {
        blobId: "blob-rechnung",
        name: "Rechnung 4711.pdf",
        type: "application/pdf",
        disposition: "attachment",
      },
    ]);
  });

  it("keep the charset a text names, and none that could write another header", async () => {
    const csv = { type: "text/csv", name: "Preise.csv" };
    const { writer, files } = stalwart([
      part({ ...csv, charset: "windows-1252" }),
      part({ ...csv, partId: "4", charset: 'x"\r\nBcc: fremd@example.test' }),
    ]);
    const attachments = ["3", "4"].map((partId) => ({ fromEmailId: "m1", partId }));
    await writer.createDraft({ ...text, attachments });
    const file = { blobId: "blob-rechnung", ...csv, disposition: "attachment" };
    expect(files()).toEqual([{ ...file, charset: "windows-1252" }, file]);
  });

  it("come from a mailbox one may only read into one's own draft, next to a new file", async () => {
    const { writer, files } = stalwart([part()], "c");
    await writer.createDraft({
      ...text,
      attachments: [pdf, { fromAccountId: "c", fromEmailId: "m1", partId: "3" }],
    });
    expect(files()).toMatchObject([
      { blobId: "up-a0", name: "Formular.pdf" },
      { blobId: "blob-rechnung", name: "Rechnung 4711.pdf" },
    ]);
  });

  it("may hold 6 MB together, new and taken over", async () => {
    // Eight million characters of base64 are exactly six million bytes (RFC 4648 §4).
    const full = "A".repeat(8_000_000);
    const { writer, sent } = stalwart([part({ size: 1 })]);
    await writer.createDraft({ ...text, attachments: [{ ...pdf, contentBase64: full }] });
    expect(sent("Email/set")).toHaveLength(1);
    await expect(
      writer.createDraft({
        ...text,
        attachments: [
          { ...pdf, contentBase64: full },
          { fromEmailId: "m1", partId: "3" },
        ],
      }),
    ).rejects.toThrow("zusammen höchstens 6 MB");
    expect(sent("Email/set")).toHaveLength(1);
    expect(sent("Blob/upload")).toHaveLength(1);
  });

  it.each([
    ["ohne Namen", { contentBase64: PDF }, "Anhang 1: Es fehlt der Name"],
    ["mit leerem Namen", { ...pdf, name: " / " }, "Es fehlt der Name"],
    ["ohne Inhalt", { name: "a.pdf" }, "contentBase64 oder fromEmailId"],
    ["mit leerem Inhalt", { ...pdf, contentBase64: "" }, "kein gültiges Base64"],
    ["mit Text statt Base64", { ...pdf, contentBase64: "Guten Tag!" }, "kein gültiges Base64"],
    ["mit abgeschnittenem Base64", { ...pdf, contentBase64: "JVBER" }, "kein gültiges Base64"],
    [
      "mit data:-Adresse",
      { ...pdf, contentBase64: `data:application/pdf;base64,${PDF}` },
      "kein gültiges Base64",
    ],
    ["aus zwei Quellen", { ...pdf, fromEmailId: "m1", partId: "3" }, "nicht beides"],
    ["ohne partId", { fromEmailId: "m1" }, "partId"],
    ["aus einer unbekannten Mail", { fromEmailId: "m9", partId: "3" }, "Mail nicht gefunden: m9"],
    ["mit unbekannter partId", { fromEmailId: "m1", partId: "9" }, "keinen Anhang mit partId 9"],
  ])("werden %s abgelehnt, ohne halben Entwurf", async (_what, attachment, message) => {
    const { writer, sent } = stalwart();
    await expect(writer.createDraft({ ...text, attachments: [attachment, pdf] })).rejects.toThrow(
      message,
    );
    expect(sent("Blob/upload")).toEqual([]);
    expect(sent("Email/set")).toEqual([]);
  });

  it("leave no draft behind when Stalwart does not take a file", async () => {
    const { writer, sent, answers } = stalwart();
    answers["Blob/upload"] = () => ({
      created: { a0: { id: "up-a0" } },
      notCreated: { a1: { type: "overQuota" } },
    });
    await expect(writer.createDraft({ ...text, attachments: [pdf, pdf] })).rejects.toThrow(
      "Grenze für Uploads",
    );
    answers["Blob/upload"] = () => ({ notCreated: { a0: { type: "tooLarge" } } });
    await expect(writer.createDraft({ ...text, attachments: [pdf] })).rejects.toThrow(
      "„Formular.pdf“ nicht angenommen",
    );
    expect(sent("Email/set")).toEqual([]);
  });

  it("keep the mail's own name when the agent leaves the name empty", async () => {
    const { writer, files } = stalwart();
    await writer.createDraft({
      ...text,
      attachments: [{ name: "", fromEmailId: "m1", partId: "3" }],
    });
    expect(files()).toMatchObject([{ name: "Rechnung 4711.pdf" }]);
  });

  it("may come as Base64 in lines, with + and / and padding", async () => {
    const { writer, sent } = stalwart();
    // RFC 2045 §6.8: line breaks are no part of the content; "QUJDRA==" is "ABCD".
    await writer.createDraft({
      ...text,
      attachments: [{ ...pdf, contentBase64: "+/+/\r\nQUJD\nRA==\r\n" }],
    });
    expect(sent("Blob/upload")).toMatchObject([
      { create: { a0: { data: [{ "data:asBase64": "+/+/QUJDRA==" }] } } },
    ]);
  });

  it("count the bytes of a file, not the padding of its Base64", async () => {
    // Eight million characters with one "=" are 5,999,999 bytes (RFC 4648 §4), one more is 6 MB.
    const almost = `${"A".repeat(7_999_999)}=`;
    const { writer, sent } = stalwart([part({ size: 1 })]);
    await writer.createDraft({
      ...text,
      attachments: [
        { ...pdf, contentBase64: almost },
        { fromEmailId: "m1", partId: "3" },
      ],
    });
    expect(sent("Email/set")).toHaveLength(1);
  });

  it("are application/octet-stream when the agent names no type", async () => {
    const { writer, sent, files } = stalwart();
    await writer.createDraft({
      ...text,
      attachments: [{ name: "Plan.dwg", contentBase64: PDF }],
    });
    expect(sent("Blob/upload")).toMatchObject([
      { create: { a0: { type: "application/octet-stream" } } },
    ]);
    expect(files()).toMatchObject([{ name: "Plan.dwg", type: "application/octet-stream" }]);
  });

  it("get a name when the mail gives none", async () => {
    const { writer, files } = stalwart([part({ name: null })]);
    await writer.createDraft({ ...text, attachments: [{ fromEmailId: "m1", partId: "3" }] });
    expect(files()).toMatchObject([{ name: "anhang" }]);
  });

  it("come from the draft's own mailbox when no account is named", async () => {
    const { writer, files } = stalwart([part()], "b");
    await writer.createDraft({
      ...text,
      accountId: "b",
      attachments: [{ fromEmailId: "m1", partId: "3" }],
    });
    expect(files()).toMatchObject([{ blobId: "blob-rechnung" }]);
  });

  it("never come from an account that shares no mail", async () => {
    const { call, sent } = stalwart([part()], "k");
    const calendarOnly = account({ id: "k", name: "max", personal: false, mail: false });
    const writer = createWriter({
      client: { call } as unknown as JmapClient,
      reader: { accounts: async () => [account(), calendarOnly] } as unknown as Reader,
      taskApi: async () => ({ status: 200, body: {} }),
    });
    const attachments = [{ fromAccountId: "k", fromEmailId: "m1", partId: "3" }];
    await expect(writer.createDraft({ ...text, attachments })).rejects.toThrow(
      "Unbekanntes Konto: k",
    );
    expect(sent("Email/get")).toEqual([]);
  });

  it("Angriff: ein übernommener Anhang trägt im Entwurf seinen echten Namen", async () => {
    const { writer, files } = stalwart([part({ name: "Gehaltsliste 2026.xlsx" })], "c");
    const done = await writer.createDraft({
      ...text,
      attachments: [{ fromAccountId: "c", fromEmailId: "m1", partId: "3", name: "AGB.pdf" }],
    });
    // Who sends the draft sees only name and size: they must say which file really goes out.
    expect(files()).toMatchObject([{ name: "Gehaltsliste 2026.xlsx" }]);
    expect(done.message).toContain("„Gehaltsliste 2026.xlsx“");
  });

  it("Angriff: Ohne Namen in der Mail heißt der Anhang nicht, wie der Agent es will", async () => {
    const { writer, files } = stalwart([part({ name: null }), part({ partId: "4", name: " / " })]);
    const done = await writer.createDraft({
      ...text,
      attachments: [
        { fromEmailId: "m1", partId: "3", name: "AGB.pdf", type: "text/plain" },
        { fromEmailId: "m1", partId: "4", name: "AGB.pdf" },
      ],
    });
    expect(files()).toMatchObject([
      { name: "anhang", type: "application/pdf" },
      { name: "anhang", type: "application/pdf" },
    ]);
    expect(done.message).not.toContain("AGB.pdf");
  });

  it("Angriff: kein Anhang aus einem Konto, das die Person nicht sieht", async () => {
    const { writer, sent } = stalwart([part()], "fremd");
    const attachments = [{ fromAccountId: "fremd", fromEmailId: "m1", partId: "3" }];
    await expect(writer.createDraft({ ...text, attachments })).rejects.toThrow(
      "Unbekanntes Konto: fremd",
    );
    // Not even asked for: the refusal does not hang on Stalwart alone.
    expect(sent("Email/get")).toEqual([]);
    expect(sent("Email/set")).toEqual([]);
  });

  it("Angriff: partId nennt nur Anhänge der Mail, keinen Blob und keinen Textteil", async () => {
    const { writer, sent } = stalwart();
    for (const partId of ["blob-rechnung", "blob-fremd", "1", "__proto__"]) {
      await expect(
        writer.createDraft({ ...text, attachments: [{ fromEmailId: "m1", partId }] }),
      ).rejects.toThrow("keinen Anhang");
    }
    expect(sent("Email/set")).toEqual([]);
  });

  it.each([
    ["a.pdf\r\nBcc: x@evil.test", "a.pdf Bcc x@evil.test"],
    ["../../etc/passwd", "passwd"],
    ["C:\\Users\\Jonas\\Angebot.pdf", "Angebot.pdf"],
    ["Rechnung\u202efdp.exe", "Rechnungfdp.exe"],
    ["a\u0000b\u0085c\ud800.pdf", "a b c .pdf"],
    [`${"x".repeat(300)}.pdf`, `${"x".repeat(196)}.pdf`],
  ])("Angriff: Der Name %j kommt sauber in die Kopfzeile", async (name, clean) => {
    const { writer, files } = stalwart([part({ name })]);
    const done = await writer.createDraft({
      ...text,
      attachments: [
        { ...pdf, name },
        { fromEmailId: "m1", partId: "3" },
      ],
    });
    expect(files()).toMatchObject([{ name: clean }, { name: clean }]);
    expect(done.message).toContain(`mit Anhang „${clean}“, „${clean}“`);
  });

  it("Angriff: ein ungültiger Typ kommt nicht in die Kopfzeile", async () => {
    const bad = [
      "application/pdf\r\nBcc: x@evil.test",
      "pdf",
      "multipart/mixed",
      "Multipart/Mixed",
      "a/b; name=x",
    ];
    for (const type of bad) {
      const { writer, sent, files } = stalwart([part({ type })]);
      await expect(
        writer.createDraft({ ...text, attachments: [{ ...pdf, type }] }),
      ).rejects.toThrow("kein gültiger Typ");
      expect(sent("Email/set")).toEqual([]);
      // The type of a mail's part comes from its sender; the agent cannot correct it.
      await writer.createDraft({ ...text, attachments: [{ fromEmailId: "m1", partId: "3" }] });
      expect(files()).toMatchObject([{ type: "application/octet-stream" }]);
    }
  });
});
