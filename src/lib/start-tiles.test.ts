import { describe, expect, it } from "vitest";
import {
  expectedTiles,
  NO_TILE_CHOICE,
  parseTileChoice,
  parseTileRows,
  reorderTiles,
  START_TILES,
  shownTiles,
  showTile,
  sortedTiles,
} from "./start-tiles";

const ALL = [...START_TILES];

describe("Kacheln der Startseite", () => {
  it("zeigt ohne eigene Wahl alle in der üblichen Reihenfolge, nur soweit es sie gibt", () => {
    expect(shownTiles(NO_TILE_CHOICE, ALL)).toEqual(ALL);
    expect(
      shownTiles(
        NO_TILE_CHOICE,
        ALL.filter((id) => id !== "calls"),
      ),
    ).toEqual(["events", "mails", "tasks", "assigned", "chat"]);
  });

  it("blendet aus und wieder ein, ohne den Platz zu verlieren", () => {
    const hidden = showTile(NO_TILE_CHOICE, "tasks", false);
    expect(shownTiles(hidden, ALL)).toEqual(["events", "mails", "assigned", "calls", "chat"]);
    expect(sortedTiles(hidden, ALL)).toEqual(ALL);
    expect(shownTiles(showTile(hidden, "tasks", true), ALL)).toEqual(ALL);
  });

  it("hängt eine später neue Kachel hinten an und zeigt sie", () => {
    const choice = { order: ["chat", "mails"], hidden: ["mails"] };
    expect(shownTiles(choice, ALL)).toEqual(["chat", "events", "tasks", "assigned", "calls"]);
  });

  it("übergeht unbekannte Kacheln und behält sie beim Umsortieren und Ausblenden", () => {
    const choice = { order: ["news", "mails", "events"], hidden: ["news", "chat"] };
    expect(sortedTiles(choice, ["events", "mails", "chat"])).toEqual(["mails", "events", "chat"]);
    const next = showTile(reorderTiles(choice, ["chat", "events", "mails"]), "chat", true);
    expect(next.order[0]).toBe("news");
    expect(next.hidden).toEqual(["news"]);
    expect(shownTiles(next, ["events", "mails", "chat"])).toEqual(["chat", "events", "mails"]);
  });

  it("behält den Platz der Anrufe, solange es keine Telefonie gibt", () => {
    const choice = { order: ["calls", "mails", "events"], hidden: [] };
    const next = reorderTiles(choice, ["events", "mails", "tasks", "assigned", "chat"]);
    expect(sortedTiles(next, ALL)[0]).toBe("calls");
  });

  it.each([null, "[]", '{"order":3}', '{"order":[1],"hidden":[null]}', "7", "null"])(
    "liest aus %s keine Wahl",
    (raw) => {
      expect(shownTiles(parseTileChoice(raw), ALL)).toEqual(ALL);
    },
  );
});

describe("Größe der Kacheln beim Laden", () => {
  it("hält so viele Zeilen frei wie zuletzt, in der gewählten Reihenfolge", () => {
    const rows = parseTileRows('{"events":0,"mails":3,"calls":2}');
    const choice = { order: ["calls", "mails"], hidden: ["chat"] };
    expect(expectedTiles(choice, rows)).toEqual([
      { id: "calls", rows: 2 },
      { id: "mails", rows: 3 },
      { id: "events", rows: 0 },
      { id: "tasks", rows: 2 },
    ]);
  });

  it("verspricht beim ersten Mal weder Telefon noch gemeinsame Postfächer", () => {
    expect(expectedTiles(NO_TILE_CHOICE, {}).map(({ id }) => id)).toEqual([
      "events",
      "mails",
      "tasks",
      "chat",
    ]);
  });

  it.each([null, "7", "kaputt", "[]", '{"mails":"5"}', '{"mails":-1}', '{"mails":99}'])(
    "liest aus %s nichts",
    (raw) => {
      expect(parseTileRows(raw)).toEqual({});
    },
  );

  it("übergeht Kacheln, die es nicht mehr gibt", () => {
    expect(parseTileRows('{"news":3,"chat":1}')).toEqual({ chat: 1 });
  });
});
