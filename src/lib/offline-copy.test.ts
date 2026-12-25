import { describe, expect, it } from "vitest";
import {
  type Change,
  type CopyIndex,
  changeOf,
  isExpired,
  LIMITS,
  type Meta,
  planSave,
} from "./offline-copy";

const NOW = Date.UTC(2026, 11, 25, 12);
const DAY = 86_400_000;

const SESSION = { username: "jonas@x.test", accounts: { me: {}, info: {} } };
const mail = (id: string, own: object = {}) => ({
  id,
  threadId: `t-${id}`,
  mailboxIds: { in: true },
  preview: "Hallo",
  bodyValues: { "1": { value: "Hallo Jonas" } },
  ...own,
});

const change = (key: unknown[], data: unknown, at = NOW): Change => {
  const made = changeOf(key, data, at);
  if (!made) throw new Error(`nicht erlaubt: ${JSON.stringify(key)}`);
  return made;
};

/** Was jede Kopie braucht: die Sitzung und die Ordner der beiden Konten. */
const basics = (): Change[] => [
  change(["session"], SESSION),
  change(
    ["me", "mailboxes"],
    [
      { id: "in", role: "inbox" },
      { id: "archive", role: "archive" },
    ],
  ),
  change(["info", "mailboxes"], [{ id: "info-in", role: "inbox" }]),
];

const EMPTY: CopyIndex = { version: 1, session: "s1", at: NOW, entries: [] };
const save = (changes: Change[], index = EMPTY, now = NOW) => planSave(index, changes, now);
const keysOf = (index: { entries: Meta[] }) => index.entries.map(({ key }) => JSON.stringify(key));
const LIST = [false, [{ property: "receivedAt", isAscending: false }]];

describe("changeOf: nur, was ausdrücklich erlaubt ist", () => {
  it.each([
    ["Chat", ["chat", "channels"]],
    ["eine entschlüsselte Mail (PGP)", ["me", "decrypted", "m1", "ABCD", 1]],
    ["eine entschlüsselte Mail (S/MIME)", ["me", "smime", "m1", "ABCD"]],
    ["der rohe Text einer Mail", ["me", "raw", "m1"]],
    ["ein Anhang", ["me", "blob", "b1", "application/pdf"]],
    ["eine Vorschau", ["me", "thumbnail", "b1", "image/png", "image"]],
    ["der Assistent", ["assistant"]],
    ["ein Code für „Vertraulich senden“", ["secure", "x", "content"]],
    ["eine Suche", ["me", "emails", { search: { text: "Lohn" } }, ...LIST]],
    ["nur Ungelesene", ["me", "emails", { mailboxId: "in", unreadOnly: true }, ...LIST]],
    ["Zugewiesene", ["me", "emails", { mailboxId: "in", assignment: { view: "mine" } }, ...LIST]],
    ["Mails mit einer Person", ["me", "emails", "with", "a@x.test"]],
    ["Termine eines beliebigen Zeitraums", ["me", "events", "c1", "2026-01-01", "2026-12-31"]],
    ["die Regeln", ["me", "filters"]],
    ["die Firmenverwaltung", ["company", "all"]],
  ])("%s bleibt draußen", (_name, key) => {
    expect(changeOf(key, { x: 1 }, NOW)).toBeNull();
  });

  it("nimmt von einer Liste nur die erste Seite und verspricht keine weitere", () => {
    const pages = [
      { emails: [{ id: "m1" }], total: 90, position: 0 },
      { emails: [{ id: "m2" }], total: 90, position: 1 },
    ];
    const key = ["me", "emails", { mailboxId: "in", unreadOnly: undefined }, ...LIST];
    const { value } = change(key, { pages, pageParams: [0, 1] });
    expect(JSON.parse(value!)).toEqual({
      pages: [{ emails: [{ id: "m1" }], total: 1, position: 0 }],
      pageParams: [0],
    });
  });

  it("lässt die Bilder der Kontakte weg", () => {
    const card = { id: "c", name: { full: "A" }, media: { p: { kind: "photo", uri: "data:x" } } };
    expect(JSON.parse(change(["me", "contacts", "b"], [card]).value!)).toEqual([
      { id: "c", name: { full: "A" } },
    ]);
  });

  it.each([
    ["PGP/MIME", mail("m1", { "header:Content-Type": "multipart/encrypted; protocol=x" })],
    ["S/MIME", mail("m1", { "header:Content-Type": "application/pkcs7-mime" })],
    [
      "PGP im Text",
      mail("m1", {
        bodyValues: { "1": { value: "-----BEGIN PGP MESSAGE-----\nx\n-----END PGP MESSAGE-----" } },
      }),
    ],
    ["eine gelöschte", null],
    ["eine zu große", mail("m1", { preview: "x".repeat(LIMITS.mailSize + 1) })],
  ])("hält keine Mail: %s, und nimmt eine frühere Fassung weg", (_name, data) => {
    expect(change(["me", "email", "m1"], data).value).toBeNull();
  });
});

describe("planSave", () => {
  it("behält Posteingang, geöffnete Mails, Termine und Kontakte", () => {
    const { index, put } = save([
      ...basics(),
      change(["me", "emails", { mailboxId: "in" }, ...LIST], { pages: [{ emails: [] }] }),
      change(["me", "email", "m1"], mail("m1")),
      change(["me", "thread", "t-m1"], [mail("m1")]),
      change(["me", "calendars"], [{ id: "c1" }]),
      change(["me", "events", "c1", "device", "2026-12-24", "2027-01-08"], []),
      change(["me", "addressBooks"], [{ id: "b1" }]),
      change(["me", "contacts", "b1"], []),
    ]);
    expect(index.entries).toHaveLength(10);
    expect(put).toHaveLength(10);
  });

  it("nimmt nur Listen von Posteingängen", () => {
    const list = (box: string) =>
      change(["me", "emails", { mailboxId: box }, ...LIST], { pages: [{ emails: [] }] });
    const { index } = save([...basics(), list("in"), list("archive")]);
    expect(keysOf(index).filter((key) => key.includes("emails"))).toHaveLength(1);
  });

  it("ersetzt die Termine desselben Kalenders am nächsten Tag", () => {
    const events = (from: string) =>
      change(["me", "events", "c1", "device", from, "2027-01-08"], []);
    const first = save([
      ...basics(),
      change(["me", "calendars"], [{ id: "c1" }]),
      events("2026-12-24"),
    ]);
    const next = save([events("2026-12-25")], first.index);
    expect(keysOf(next.index).filter((key) => key.includes("events"))).toEqual([
      '["me","events","c1","device","2026-12-25","2027-01-08"]',
    ]);
  });

  const filled = () =>
    save([
      ...basics(),
      change(["info", "email", "m9"], mail("m9", { mailboxIds: { "info-in": true } })),
      change(["me", "email", "m1"], mail("m1", { mailboxIds: { archive: true } })),
      change(["me", "thread", "t-m1"], [mail("m1")]),
      change(["info", "calendars"], [{ id: "c1" }, { id: "c2" }]),
      change(["info", "events", "c1", "device", "2026-12-24", "2027-01-08"], []),
      change(["info", "addressBooks"], [{ id: "b1" }]),
      change(["info", "contacts", "b1"], []),
    ]).index;

  it("ein Konto, das nicht mehr geteilt ist, geht ganz", () => {
    const { index, drop } = save(
      [change(["session"], { ...SESSION, accounts: { me: {} } })],
      filled(),
    );
    expect(index.entries.filter(({ account }) => account === "info")).toEqual([]);
    expect(drop).toHaveLength(6);
  });

  it.each([
    ["Ordner", ["info", "mailboxes"], ["info", "email", "m9"]],
    ["Kalender", ["info", "calendars"], ["info", "events", "c1"]],
    ["Adressbuch", ["info", "addressBooks"], ["info", "contacts", "b1"]],
  ])("ein nicht mehr geteilter %s nimmt seinen Inhalt mit", (_name, list, gone) => {
    const start = JSON.stringify(gone).slice(0, -1);
    expect(keysOf(filled()).some((key) => key.startsWith(start))).toBe(true);
    const { index } = save([change(list, [{ id: "other", role: "inbox" }])], filled());
    expect(keysOf(index).some((key) => key.startsWith(start))).toBe(false);
  });

  it("auch die Zeilen einer Unterhaltung aus einem Ordner, der nicht mehr geteilt ist", () => {
    const boxes = (...ids: string[]) =>
      change(
        ["info", "mailboxes"],
        ids.map((id) => ({ id })),
      );
    const other = mail("m2", { mailboxIds: { private: true }, preview: "Kündigung" });
    const before = save([
      ...basics(),
      boxes("open", "private"),
      change(["info", "email", "m1"], mail("m1", { mailboxIds: { open: true } })),
      change(["info", "thread", "t-m1"], [mail("m1", { mailboxIds: { open: true } }), other]),
    ]).index;
    expect(keysOf(before)).toContain('["info","thread","t-m1"]');
    const { index } = save([boxes("open")], before);
    expect(keysOf(index)).toContain('["info","email","m1"]');
    expect(keysOf(index)).not.toContain('["info","thread","t-m1"]');
  });

  it("ein Kalender, in dem man nichts mehr lesen darf, zählt als weg", () => {
    const list = [{ id: "c1", myRights: { mayReadItems: false } }];
    const { index } = save([change(["info", "calendars"], list)], filled());
    expect(keysOf(index).some((key) => key.includes("events"))).toBe(false);
  });

  it("vergisst Mails, die länger niemand geöffnet hat, samt ihrer Unterhaltung", () => {
    const { index } = save([], filled(), NOW + LIMITS.days * DAY + 1);
    expect(index.entries.filter(({ kind }) => kind === "mail" || kind === "thread")).toEqual([]);
  });

  it("hält höchstens so viele Mails, die zuletzt geöffneten", () => {
    const mails = Array.from({ length: LIMITS.mails + 5 }, (_, i) =>
      change(["me", "email", `m${i}`], mail(`m${i}`), NOW - i),
    );
    const { index } = save([...basics(), ...mails]);
    const kept = index.entries.filter(({ kind }) => kind === "mail");
    expect(kept).toHaveLength(LIMITS.mails);
    expect(kept.some(({ key }) => key[2] === `m${LIMITS.mails}`)).toBe(false);
  });

  it("hält zusammen nicht mehr als die Obergrenze", () => {
    const big = "x".repeat(LIMITS.mailSize - 500);
    const count = Math.ceil(LIMITS.totalSize / LIMITS.mailSize) + 3;
    const mails = Array.from({ length: count }, (_, i) =>
      change(["me", "email", `m${i}`], mail(`m${i}`, { preview: big }), NOW - i),
    );
    const { index } = save([...basics(), ...mails]);
    expect(index.entries.reduce((sum, { size }) => sum + size, 0)).toBeLessThanOrEqual(
      LIMITS.totalSize,
    );
    expect(keysOf(index)).toContain('["me","email","m0"]');
  });

  it("merkt sich, wann der Server zuletzt geantwortet hat", () => {
    expect(save([change(["me", "mailboxes"], [], NOW + 5)]).index.at).toBe(NOW + 5);
    expect(save([change(["me", "mailboxes"], [], NOW - 5)]).index.at).toBe(NOW);
  });
});

describe("isExpired", () => {
  it.each([
    ["gerade eben", 0, false],
    ["am letzten Tag", LIMITS.days * DAY, false],
    ["danach", LIMITS.days * DAY + 1, true],
    ["mit einer Uhr, die stark zurückgestellt ist", -2 * DAY, true],
  ])("%s", (_name, age, expected) => {
    expect(isExpired(EMPTY, NOW + age)).toBe(expected);
  });
});
