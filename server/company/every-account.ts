/** Alle Konten eines Stalwart oder die zum Filter, auch über 500 (src/jmap/every-object.ts). */
import { everyObject } from "../../src/jmap/every-object";
import type { Invocation } from "./management";

type Request = (methodCalls: Invocation[]) => Promise<Invocation[]>;

/** Nach ihrer ID: Ein währenddessen angelegtes Konto verschiebt keine Seite. */
const BY_ID = [{ property: "id", isAscending: true }];

export const everyAccount = <T extends { id: string }>(
  request: Request,
  { filter, properties }: { filter?: Record<string, unknown>; properties?: string[] } = {},
): Promise<T[]> =>
  everyObject<T>(request, "x:Account", {
    query: { sort: BY_ID, ...(filter && { filter }) },
    get: properties && { properties },
  });
