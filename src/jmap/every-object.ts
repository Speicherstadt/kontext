/**
 * Alle Objekte einer Art, auch über 500. Mit `ids: null` gibt Stalwart bei seinen
 * Verwaltungsobjekten höchstens `maxObjectsInGet` zurück und sagt nicht, dass welche fehlen
 * (registry_object_get in crates/jmap/src/registry/get.rs von stalwartlabs/stalwart v1.3.2); mehr
 * `ids` lehnt es überall ab (unwrap_ids in crates/jmap-proto/src/method/get.rs). `…/query` geht
 * Seite um Seite; dieselbe Anfrage holt die Objekte der Seite, bis 500 braucht es also nur eine.
 */
import { pagesInTurn } from "../../server/in-turn";
import type { Invocation } from "./client";

/** Objekte je Seite: Stalwarts Vorgabe für `maxObjectsInGet` (structs_impl.rs). */
const PER_PAGE = 500;

/** `limit` steht nur in der Antwort, wenn Stalwart weniger gibt als gefragt (RFC 8620 §5.5). */
type Page = { ids?: string[]; limit?: number };

export const everyObject = async <T>(
  request: (methodCalls: Invocation[]) => Promise<Invocation[]>,
  type: string,
  args: { query?: Record<string, unknown>; get?: Record<string, unknown> } = {},
): Promise<T[]> => {
  const query = `${type}/query`;
  const pages = await pagesInTurn(async (position: number) => {
    const [found, got] = await request([
      [query, { ...args.query, position, limit: PER_PAGE }, "q"],
      [`${type}/get`, { ...args.get, "#ids": { resultOf: "q", name: query, path: "/ids" } }, "g"],
    ]);
    const { ids = [], limit = PER_PAGE } = found![1] as Page;
    const page = (got![1].list ?? []) as T[];
    return { page, next: ids.length && ids.length >= limit ? position + ids.length : undefined };
  }, 0);
  return pages.flat();
};
