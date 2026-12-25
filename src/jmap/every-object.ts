/**
 * Alle Objekte einer Art, auch über 500. Mit `ids: null` gibt Stalwart bei seinen
 * Verwaltungsobjekten höchstens `maxGetResults` zurück und sagt nicht, dass welche fehlen
 * (registry_object_get in crates/jmap/src/registry/get.rs von stalwartlabs/stalwart v1.3.2); mehr
 * `ids` lehnt es überall ab (unwrap_ids in crates/jmap-proto/src/method/get.rs). `…/query` geht
 * Seite um Seite; dieselbe Anfrage holt die Objekte der Seite, bis 500 braucht es also nur eine.
 *
 * Beide Grenzen sind einstellbar (`x:Jmap`), darum zählt hier nur `total`: Eine kürzere Seite nennt
 * Stalwart bei den Verwaltungsobjekten nicht (extract_parameters in crates/jmap/src/registry/query.rs).
 */
import { pagesInTurn } from "../../server/in-turn";
import type { Invocation } from "./client";

/** Objekte je Seite: Stalwarts Vorgabe für `maxGetResults` (structs_impl.rs). */
const PER_PAGE = 500;

type Page = { ids?: string[]; total?: number };
/** Wo eine Seite beginnt, wie groß sie sein darf und wie viele es auf der vorigen insgesamt waren. */
type Cursor = { position: number; limit: number; total: number };

const isTooLarge = (error: unknown) =>
  error instanceof Error && "type" in error && error.type === "requestTooLarge";

export const everyObject = async <T extends { id: string }>(
  request: (methodCalls: Invocation[]) => Promise<Invocation[]>,
  type: string,
  args: { query?: Record<string, unknown>; get?: Record<string, unknown> } = {},
): Promise<T[]> => {
  const query = `${type}/query`;
  const load = async ({ position, limit, total: before }: Cursor) => {
    const [found, got] = await request([
      [query, { ...args.query, position, limit, calculateTotal: true }, "q"],
      [`${type}/get`, { ...args.get, "#ids": { resultOf: "q", name: query, path: "/ids" } }, "g"],
    ]);
    const { ids = [], total = ids.length } = found![1] as Page;
    // Inzwischen fielen welche weg, und die übrigen rückten vor: um so viele zurück.
    if (total < before && position > 0)
      return {
        page: [],
        next: { position: Math.max(0, position - (before - total)), limit, total },
      };
    const end = position + ids.length;
    return {
      page: (got![1].list ?? []) as T[],
      next: ids.length && end < total ? { position: end, limit, total } : undefined,
    };
  };
  const pages = await pagesInTurn<Cursor, T[]>(
    (cursor) =>
      load(cursor).catch((error: unknown) => {
        if (!isTooLarge(error) || cursor.limit === 1) throw error;
        return { page: [], next: { ...cursor, limit: Math.floor(cursor.limit / 2) } };
      }),
    { position: 0, limit: PER_PAGE, total: 0 },
  );
  // Wer beim Zurückgehen oder Vorrücken auf zwei Seiten stand, zählt einmal.
  return [...new Map(pages.flat().map((item) => [item.id, item])).values()];
};
