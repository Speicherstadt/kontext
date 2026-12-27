/**
 * Der Weg, den ein Zeiger in einer Änderung nennt (PatchObject, RFC 8984 §1.4.9): "locations/x/name"
 * ohne führenden Schrägstrich, "~1" für "/" und "~0" für "~" (RFC 6901 §4). Rein.
 */
export const pathOf = (pointer: string): string[] =>
  pointer.split("/").map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"));
