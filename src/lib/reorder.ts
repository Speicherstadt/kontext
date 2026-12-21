/** Einträge einer Liste umsortieren: einen Platz weiter (Menü) oder neben einen anderen (Ziehen). */
import type { Mailbox } from "@/model/jmap";

export type Side = "before" | "after";

/** `id` direkt vor oder hinter `target`; die Übrigen behalten ihre Reihenfolge. */
export const placeBeside = (ids: string[], id: string, target: string, side: Side): string[] =>
  id === target
    ? ids
    : ids
        .filter((other) => other !== id)
        .flatMap((other) =>
          other !== target ? [other] : side === "before" ? [id, other] : [other, id],
        );

/** `id` einen Platz nach oben (-1) oder unten (1); undefined, wenn dort kein Platz mehr ist. */
export const step = (ids: string[], id: string, by: -1 | 1): string[] | undefined => {
  const neighbour = ids[ids.indexOf(id) + by];
  return ids.includes(id) && neighbour !== undefined
    ? placeBeside(ids, id, neighbour, by === -1 ? "before" : "after")
    : undefined;
};

/** Ob beide Listen dieselben Einträge in derselben Reihenfolge haben. */
export const sameOrder = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((id, index) => id === b[index]);

/**
 * Die neuen `sortOrder` (RFC 8621 §2) für Geschwister in dieser Reihenfolge, nur wo sie sich
 * ändern. Stalwart gibt jedem Ordner 0, deshalb bekommen beim ersten Mal alle eine Nummer.
 */
export const sortOrders = (ordered: Mailbox[]): Record<string, number> =>
  Object.fromEntries(
    ordered.flatMap((mailbox, index) =>
      mailbox.sortOrder === index + 1 ? [] : [[mailbox.id, index + 1]],
    ),
  );

/**
 * `sortOrder` für einen Ordner, der neu zu diesen Geschwistern kommt: ans Ende, wenn sie von Hand
 * sortiert sind; sonst wie sie, dann ordnet ihn der Name ein.
 */
export const joiningSortOrder = (siblings: Pick<Mailbox, "sortOrder">[]): number => {
  const orders = siblings.map((mailbox) => mailbox.sortOrder);
  if (orders.length === 0) return 0;
  const last = Math.max(...orders);
  return Math.min(...orders) === last ? last : last + 1;
};
