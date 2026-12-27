/**
 * Bausteine, die einen Wert aus JSON in der Form lesen, die sein Typ verspricht: Was nicht passt,
 * gilt als nicht angegeben, was passt, bleibt derselbe Wert. Für Termine (event-fields.ts) und
 * Kontakte (contact-fields.ts). Rein.
 */
import { lookup } from "./lookup";

type Entries = Record<string, unknown>;

export type Shape = {
  /** Der Wert, soweit er passt; undefined, wenn nicht. */
  read: (value: unknown) => unknown;
  /** Die Form unter einem Schlüssel; undefined, wo es darunter nichts gibt. */
  under: (key: string) => Shape | undefined;
};

export const isEntries = (value: unknown): value is Entries =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const single = (fits: (value: unknown) => boolean): Shape => ({
  read: (value) => (fits(value) ? value : undefined),
  under: () => undefined,
});

export const text = single((value) => typeof value === "string");
export const flag = single((value) => typeof value === "boolean");
export const count = single((value) => typeof value === "number");
const anything: Shape = { read: (value) => value, under: () => anything };

export const orNull = (shape: Shape): Shape => ({
  ...shape,
  read: (value) => (value === null ? null : shape.read(value)),
});

/** Liest jeden Eintrag; dasselbe Objekt, wenn alles passt. */
export const readEntries = (
  object: Entries,
  read: (key: string, value: unknown) => unknown,
): Entries => {
  const entries = Object.entries(object);
  const fitting = entries.map(([key, value]) => [key, read(key, value)] as const);
  return fitting.every(([, value], index) => value === entries[index]![1])
    ? object
    : Object.fromEntries(fitting.filter(([, value]) => value !== undefined));
};

/** Ein Objekt mit diesen Feldern; ohne eines der nötigen passt es nicht. */
export const object = (fields: Record<string, Shape>, needed: string[] = []): Shape => {
  const under = (key: string) => lookup(fields, key) ?? anything;
  return {
    under,
    read: (value) => {
      if (!isEntries(value)) return undefined;
      const fitting = readEntries(value, (key, inner) => under(key).read(inner));
      return needed.every((key) => fitting[key] !== undefined) ? fitting : undefined;
    },
  };
};

/** Eine Zuordnung unter frei gewählten Schlüsseln. */
export const map = (item: Shape, isKey: (key: string) => boolean = () => true): Shape => {
  const under = (key: string) => (isKey(key) ? item : undefined);
  return {
    under,
    read: (value) =>
      isEntries(value) ? readEntries(value, (key, inner) => under(key)?.read(inner)) : undefined,
  };
};

/** Eine Liste ohne die Einträge, die nicht passen; bleibt keiner, gilt sie als nicht angegeben. */
export const list = (item: Shape): Shape => ({
  under: () => undefined,
  read: (value) => {
    if (!Array.isArray(value)) return undefined;
    const fitting = value.map(item.read);
    if (fitting.every((entry, index) => entry === value[index])) return value;
    const kept = fitting.filter((entry) => entry !== undefined);
    return kept.length ? kept : undefined;
  },
});
