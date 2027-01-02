/**
 * Welche Kacheln die Startseite zeigt und in welcher Reihenfolge, je Gerät gewählt wie die
 * Tab-Leiste. Gespeichert sind nur die Abweichungen: eine Kachel, die eine spätere Version
 * mitbringt, erscheint hinten, und was diese Version nicht kennt, behält seinen Platz. Rein.
 */
import { z } from "@/lib/zod";
import { mergeOrder } from "./reorder";

/** In der Reihenfolge, die ohne eigene Wahl gilt. */
export const START_TILES = ["events", "mails", "tasks", "assigned", "calls", "chat"] as const;
export type StartTile = (typeof START_TILES)[number];

/** So viele Einträge zeigt eine Kachel. */
export const TILE_ROWS = 5;

/** Die gewählte Reihenfolge und die ausgeblendeten Kacheln. */
export type TileChoice = { order: string[]; hidden: string[] };

export const NO_TILE_CHOICE: TileChoice = { order: [], hidden: [] };

const schema = z.object({ order: z.array(z.string()), hidden: z.array(z.string()) });

export const parseTileChoice = (raw: string | null): TileChoice => {
  try {
    return schema.catch(NO_TILE_CHOICE).parse(JSON.parse(raw ?? "null"));
  } catch {
    return NO_TILE_CHOICE;
  }
};

const isTile = (id: string): id is StartTile => (START_TILES as readonly string[]).includes(id);

/** Alle Kacheln, die es hier gibt (`available`), auch die ausgeblendeten, in ihrer Reihenfolge. */
export const sortedTiles = (
  { order }: TileChoice,
  available: readonly StartTile[],
): StartTile[] => [
  ...new Set([...order.filter(isTile), ...START_TILES].filter((id) => available.includes(id))),
];

export const shownTiles = (choice: TileChoice, available: readonly StartTile[]): StartTile[] =>
  sortedTiles(choice, available).filter((id) => !choice.hidden.includes(id));

export const showTile = (choice: TileChoice, id: StartTile, shown: boolean): TileChoice => {
  const others = choice.hidden.filter((other) => other !== id);
  return { ...choice, hidden: shown ? others : [...others, id] };
};

/** Die neue Reihenfolge der Kacheln, die es hier gibt; was gerade fehlt, behält seinen Platz. */
export const reorderTiles = (choice: TileChoice, order: readonly StartTile[]): TileChoice => ({
  ...choice,
  order: mergeOrder(choice.order, [...order]),
});

/**
 * Wie viele Zeilen jede Kachel zuletzt hatte. Beim nächsten Laden hält sie so viel Platz frei, und
 * was darunter steht, bleibt stehen. Eine Kachel, die es hier nicht gab, fehlt.
 */
export type TileRows = Partial<Record<StartTile, number>>;

/** Beim ersten Mal, wenn es noch nichts zu merken gab: Ungelesene Mails sind dann meist viele. */
const FIRST_ROWS: Record<StartTile, number> = {
  events: 1,
  mails: TILE_ROWS,
  tasks: 2,
  assigned: 2,
  calls: 2,
  chat: 2,
};

const rowsSchema = z.record(z.string(), z.number().int().min(0).max(TILE_ROWS));

export const parseTileRows = (raw: string | null): TileRows => {
  try {
    const known = Object.entries(rowsSchema.catch({}).parse(JSON.parse(raw ?? "null")));
    return Object.fromEntries(known.filter(([id]) => isTile(id)));
  } catch {
    return {};
  }
};

export const expectedRows = (rows: TileRows, id: StartTile): number => rows[id] ?? FIRST_ROWS[id];

/** Kacheln, die es nur mit gemeinsamem Postfach oder Telefon gibt. */
const NOT_EVERYWHERE: readonly StartTile[] = ["assigned", "calls"];

/** Was die Seite voraussichtlich zeigt, bevor irgendetwas geladen ist. */
export const expectedTiles = (
  choice: TileChoice,
  rows: TileRows,
): { id: StartTile; rows: number }[] =>
  shownTiles(
    choice,
    START_TILES.filter((id) => rows[id] !== undefined || !NOT_EVERYWHERE.includes(id)),
  ).map((id) => ({ id, rows: expectedRows(rows, id) }));
