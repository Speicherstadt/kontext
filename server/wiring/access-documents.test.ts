// @vitest-environment node
/** Wer unter „Zugänge“ einen anderen Browser abmeldet, wird auch in Dokumente abgemeldet. */
import type { SQL } from "drizzle-orm";
import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionRow } from "../access/devices";
import type { Db } from "../db";
import type { Person } from "../documents/schreibzeug";
import type { SignIn } from "./sign-in";

// Die Tabellen ohne bun:sqlite, das es im Node von Vitest nicht gibt.
vi.mock("../db", async () => ({
  schema: { ...(await import("../db/schema")), ...(await import("../db/oauth-schema")) },
}));

const { schema } = await import("../db");
const { mountSignIn } = await import("./sign-in");

const anna = { id: "u1", email: "anna@weber.test", name: "Anna" };
const max = { id: "u2", email: "max@weber.test", name: "Max" };
const ALL = "/api/access/sessions";
const PHONE = `${ALL}/phone`;

const browser = (id: string): SessionRow => ({
  id,
  userAgent: null,
  ipAddress: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  expiresAt: new Date("2099-01-01T00:00:00Z"),
  grantUpdatedAt: null,
});

/** Die Personen, die eine Abfrage nach der Kennung meint; eine andere Abfrage findet hier niemanden. */
const peopleOf = (condition: SQL) => {
  const { sql, params } = new SQLiteSyncDialect().sqlToQuery(condition);
  return sql === '"user"."id" = ?' ? [max, anna].filter(({ id }) => id === params[0]) : [];
};

type Options = {
  /** Annas Sitzungen in der Übersicht; die Anfrage kommt von „laptop“. */
  listed?: string[];
  /** Die davon, die es beim Beenden noch gibt. */
  left?: string[];
  documents?: (() => Promise<void>) | null;
};

const setup = ({
  listed = ["laptop", "phone", "caldav"],
  left = ["phone"],
  documents = async () => {},
}: Options = {}) => {
  const done: string[] = [];
  const rowsOf = (table: unknown, condition: SQL): unknown[] => {
    if (table === schema.user) return peopleOf(condition);
    if (table === schema.session) return left.map((id) => ({ id }));
    if (table === schema.appPassword) return [{ id: "caldav" }];
    return [];
  };
  const db = {
    select: () => ({
      from: (table: unknown) => ({
        where: async (condition: SQL) => rowsOf(table, condition),
        leftJoin: () => ({ where: async () => listed.map(browser) }),
      }),
    }),
    delete: () => ({
      where: async () => {
        done.push("Sitzungen gelöscht");
      },
    }),
  } as unknown as Db;
  const app = new Hono();
  mountSignIn(app, {
    db,
    grants: {
      end: async (id: string) => {
        done.push(`Token ${id}`);
      },
    },
    documents: documents && {
      endSessions: ({ id, email, name }: Person) => {
        done.push(`Dokumente ${id} ${email} ${name}`);
        return documents();
      },
    },
    auth: {
      api: { getSession: async () => ({ session: { id: "laptop" }, user: anna }) },
      options: { baseURL: "http://kontext.test" },
      handler: async () => Response.json({}),
    },
  } as unknown as SignIn);
  const end = async (path: string) => {
    const response = await app.request(path, { method: "DELETE" });
    return { status: response.status, body: await response.json() };
  };
  return { done, end };
};

const IN_DOCUMENTS = "Dokumente u1 anna@weber.test Anna";

describe("Einen anderen Browser abmelden", () => {
  const warn = vi.spyOn(console, "warn");
  beforeEach(() => {
    warn.mockReset().mockImplementation(() => {});
  });
  afterEach(() => {
    expect(warn).not.toHaveBeenCalled();
  });

  it("meldet danach auch in Dokumente ab", async () => {
    const { done, end } = setup();
    expect(await end(PHONE)).toEqual({ status: 200, body: { ok: true } });
    expect(done).toEqual(["Token phone", "Sitzungen gelöscht", IN_DOCUMENTS]);
  });

  it("meldet in Dokumente einmal ab, wenn alle anderen enden", async () => {
    const both = ["phone", "tablet"];
    const { done, end } = setup({ listed: ["laptop", ...both], left: both });
    expect(await end(ALL)).toEqual({ status: 200, body: { ended: 2 } });
    expect(done).toEqual(["Token phone", "Token tablet", "Sitzungen gelöscht", IN_DOCUMENTS]);
  });

  it.each([
    ["es keinen anderen gibt", ["laptop", "caldav"], 0],
    ["die anderen inzwischen schon beendet sind", ["laptop", "phone"], 1],
  ])("meldet mit „alle anderen“ auch in Dokumente ab, wenn %s", async (_, listed, ended) => {
    const { done, end } = setup({ listed, left: [] });
    expect(await end(ALL)).toEqual({ status: 200, body: { ended } });
    expect(done).toEqual([IN_DOCUMENTS]);
  });

  it("beendet ohne andere und ohne Dokumente nichts", async () => {
    const { done, end } = setup({ listed: ["laptop"], left: [], documents: null });
    expect(await end(ALL)).toEqual({ status: 200, body: { ended: 0 } });
    expect(done).toEqual([]);
  });

  it.each([PHONE, ALL])("wartet nicht auf Dokumente (%s)", async (path) => {
    const { done, end } = setup({ documents: () => new Promise(() => {}) });
    expect((await end(path)).status).toBe(200);
    expect(done).toContain(IN_DOCUMENTS);
  });

  it.each([PHONE, ALL])("gelingt ohne Dokumente (%s)", async (path) => {
    const { done, end } = setup({ documents: null });
    expect((await end(path)).status).toBe(200);
    expect(done).toEqual(["Token phone", "Sitzungen gelöscht"]);
  });

  it.each([
    ["die Sitzung fremd oder unbekannt ist", `${ALL}/other`, 404, {}],
    ["ein App-Passwort sie hält", `${ALL}/caldav`, 404, {}],
    ["es die eigene ist", `${ALL}/laptop`, 400, {}],
    ["sie inzwischen schon beendet ist", PHONE, 200, { left: [] }],
  ])("fragt Dokumente nicht, wenn %s", async (_, path, status, options) => {
    const { done, end } = setup(options);
    expect((await end(path)).status).toBe(status);
    expect(done).toEqual([]);
  });
});

it.each([PHONE, ALL])("ein Fehler von Dokumente steht nur im Log (%s)", async (path) => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { done, end } = setup({
    documents: async () => {
      throw new Error("nicht erreichbar");
    },
  });
  expect((await end(path)).status).toBe(200);
  expect(done).toEqual(["Token phone", "Sitzungen gelöscht", IN_DOCUMENTS]);
  await vi.waitFor(() =>
    expect(warn.mock.calls).toEqual([
      ["Dokumente: Abmelden von anna@weber.test: nicht erreichbar"],
    ]),
  );
  warn.mockRestore();
});
