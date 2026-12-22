// @vitest-environment node
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import type { Db } from "../db";
import * as schema from "../db/schema";
import { createChatFiles } from "./files";
import { createMessageStore } from "./messages";
import { createChatStore } from "./store";

type Rows = Record<string, unknown>[];

/** Gerade so viel Drizzle, wie das Lesen braucht: je Tabelle ihre Zeilen, ohne Bedingungen. */
const fakeDb = (rowsOf: (table: unknown, fields?: object) => Rows, log: string[] = []) => {
  const query = (rows: Rows) => {
    const chain: Record<string, unknown> = {
      // biome-ignore lint/suspicious/noThenProperty: Eine Abfrage von Drizzle ist selbst awaitbar.
      then: (done: (rows: Rows) => unknown) => Promise.resolve(rows).then(done),
    };
    for (const step of ["where", "orderBy", "limit", "groupBy"]) chain[step] = () => chain;
    return chain;
  };
  const select = (fields?: object) => ({ from: (table: unknown) => query(rowsOf(table, fields)) });
  return {
    select,
    selectDistinct: select,
    delete: () => ({ where: async () => void log.push("Zeilen") }),
  } as unknown as Db;
};

const at = new Date("2026-10-30T08:00:00Z");
const message = (id: string) => ({
  id,
  channelId: "team",
  parentId: null,
  alsoInChannel: false,
  authorId: "anna",
  text: id,
  format: null,
  mentions: "[]",
  createdAt: at,
  editedAt: null,
  deletedAt: null,
  call: null,
});
const file = (id: string, messageId: string) => ({
  id,
  messageId,
  name: id,
  type: "image/png",
  size: 1,
  hasThumb: false,
});
const card = (label: string, messageId: string) => ({ messageId, kind: "mail", label });
const reaction = (messageId: string, emoji: string, memberId: string) => ({
  messageId,
  emoji,
  memberId,
});

describe("the chat's rows in SQLite", () => {
  it("gives each message its own files, cards and reactions, in their order", async () => {
    const tables = new Map<unknown, Rows>([
      [schema.chatMessages, [message("m1"), message("m2"), message("m3")]],
      [schema.chatFiles, [file("f1", "m1"), file("f2", "m2"), file("f3", "m1")]],
      [schema.chatCards, [card("c1", "m2"), card("c2", "m1"), card("c3", "m2")]],
      [
        schema.chatReactions,
        [
          reaction("m1", "👍", "jonas"),
          reaction("m2", "👍", "lea"),
          reaction("m1", "🎉", "lea"),
          reaction("m1", "👍", "lea"),
        ],
      ],
    ]);
    // Antworten zählt eine Abfrage mit eigenen Feldern; hier gibt es keine.
    const db = fakeDb((table, fields) => (fields ? [] : (tables.get(table) ?? [])));
    const store = createMessageStore(db, createChatFiles(db, tmpdir()));
    const page = await store.page("team", null, 50);
    expect(
      page.map(({ id, files, cards, reactions }) => ({
        id,
        files: files.map((entry) => entry.id),
        cards: cards.map((entry) => entry.label),
        reactions,
      })),
    ).toEqual([
      {
        id: "m1",
        files: ["f1", "f3"],
        cards: ["c2"],
        reactions: [
          { emoji: "👍", members: ["jonas", "lea"] },
          { emoji: "🎉", members: ["lea"] },
        ],
      },
      {
        id: "m2",
        files: ["f2"],
        cards: ["c1", "c3"],
        reactions: [{ emoji: "👍", members: ["lea"] }],
      },
      { id: "m3", files: [], cards: [], reactions: [] },
    ]);
  });

  it("gives a channel its members, in their order", async () => {
    const channel = { id: "c1", kind: "group", name: "Halle 2", createdAt: at };
    const members = ["jonas", "lea", "max"].map((memberId) => ({ channelId: "c1", memberId }));
    const db = fakeDb((table) => (table === schema.chatChannels ? [channel] : members));
    const store = createChatStore(db, { last: async () => new Map() });
    expect((await store.get("c1"))?.members).toEqual(["jonas", "lea", "max"]);
  });

  it("takes old messages out 500 at a time, the files of each piece before its rows", async () => {
    const log: string[] = [];
    // Antworten und erste Nachrichten sind je eine Abfrage: zusammen 1002.
    const db = fakeDb(() => Array.from({ length: 501 }, (_, i) => ({ id: `m${i}` })), log);
    const files = {
      ...createChatFiles(db, tmpdir()),
      removeOfMessages: async (ids: string[]) => void log.push(`Dateien ${ids.length}`),
    };
    expect(await createMessageStore(db, files).prune(at)).toBe(1002);
    expect(log).toEqual(["Dateien 500", "Zeilen", "Dateien 500", "Zeilen", "Dateien 2", "Zeilen"]);
  });
});
