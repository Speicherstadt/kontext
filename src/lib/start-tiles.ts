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
 * Die Kacheln reihum auf die Spalten, höchstens `columns`: Jede Spalte ist so hoch wie ihr Inhalt,
 * es bleiben keine Löcher, und eine Kachel wechselt ihren Platz nicht, wenn eine andere wächst.
 */
export const tileColumns = <T>(tiles: readonly T[], columns: number): T[][] =>
  Array.from({ length: Math.min(columns, tiles.length) }, (_, column) =>
    tiles.filter((_, index) => index % columns === column),
  );
