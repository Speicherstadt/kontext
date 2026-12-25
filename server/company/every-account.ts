/**
 * Alle Konten eines Stalwart, auch über 500: `x:Account/get` mit `ids: null` gibt höchstens
 * `maxObjectsInGet` zurück und sagt nicht, dass welche fehlen (registry_object_get in
 * crates/jmap/src/registry/get.rs von stalwartlabs/stalwart v1.3.2). `x:Account/query` geht Seite
 * um Seite; je Seite holt dieselbe Anfrage die Konten dazu, eine kleine Firma braucht also eine.
 */
import { pagesInTurn } from "../in-turn";
import type { Invocation } from "./management";

type Request = (methodCalls: Invocation[]) => Promise<Invocation[]>;

/** Konten je Seite: Stalwarts Vorgabe für `maxObjectsInGet` (structs_impl.rs). */
const PER_PAGE = 500;

const QUERY = "x:Account/query";

/** `limit` steht nur in der Antwort, wenn Stalwart weniger gibt als gefragt (RFC 8620 §5.5). */
type Page = { ids?: string[]; limit?: number };

/** Die Konten zum Filter, nach ihrer ID: Ein währenddessen angelegtes verschiebt keine Seite. */
export const everyAccount = async <T>(
  request: Request,
  { filter, properties }: { filter?: Record<string, unknown>; properties?: string[] } = {},
): Promise<T[]> => {
  const pages = await pagesInTurn(async (position: number) => {
    const [query, get] = await request([
      [
        QUERY,
        {
          ...(filter && { filter }),
          sort: [{ property: "id", isAscending: true }],
          position,
          limit: PER_PAGE,
        },
        "q",
      ],
      [
        "x:Account/get",
        {
          "#ids": { resultOf: "q", name: QUERY, path: "/ids" },
          ...(properties && { properties }),
        },
        "g",
      ],
    ]);
    const { ids = [], limit = PER_PAGE } = query![1] as Page;
    const page = (get![1].list ?? []) as T[];
    return { page, next: ids.length && ids.length >= limit ? position + ids.length : undefined };
  }, 0);
  return pages.flat();
};
