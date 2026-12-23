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

/** Größeres lehnt Stalwart ab (crates/jmap/src/mailbox/set.rs); andere Programme können es setzen. */
const MAX_SORT_ORDER = 2 ** 31 - 1;

/**
 * `sortOrder` für einen Ordner, der neu zu diesen Geschwistern kommt: ans Ende, wenn sie von Hand
 * sortiert sind. Sonst haben alle 0, wie Stalwart sie anlegt, und der Name ordnet ihn ein.
 */
export const joiningSortOrder = (siblings: Pick<Mailbox, "sortOrder">[]): number => {
  const last = Math.max(0, ...siblings.map((mailbox) => mailbox.sortOrder));
  return last === 0 ? 0 : Math.min(last + 1, MAX_SORT_ORDER);
};

/**
 * Die gespeicherte Reihenfolge mit den sichtbaren Einträgen neu geordnet. Was gerade fehlt, etwa ein
 * Postfach, das nicht antwortet, behält seinen Platz.
 */
export const mergeOrder = (stored: string[], visible: string[]): string[] => {
  const known = stored.filter((id) => visible.includes(id));
  const kept = stored.map((id) => (known.includes(id) ? visible[known.indexOf(id)]! : id));
  return [...kept, ...visible.slice(known.length)];
};
