import { describe, expect, it } from "vitest";
import {
  NO_TILE_CHOICE,
  parseTileChoice,
  reorderTiles,
  START_TILES,
  shownTiles,
  showTile,
  sortedTiles,
  tileColumns,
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

  it("verteilt auf Spalten: die ersten nebeneinander, leere Spalten gibt es nicht", () => {
    expect(tileColumns(["a", "b", "c", "d", "e"], 3)).toEqual([["a", "d"], ["b", "e"], ["c"]]);
    expect(tileColumns(["a", "b"], 3)).toEqual([["a"], ["b"]]);
    expect(tileColumns(["a", "b"], 1)).toEqual([["a", "b"]]);
  });
});
