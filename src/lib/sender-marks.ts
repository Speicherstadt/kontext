/**
 * Welche Marken neben einem Absender stehen und wie viel Platz sie in der Liste bekommen. Rein; was
 * sie sagen, steht in features/mail/sender-marks.tsx.
 */
export type SenderMarkKind = "warning" | "external" | "firstContact";

/**
 * Welche in einer Zeile der Liste nur ihr Symbol zeigen. „Extern“ immer: Es trägt fast jede Mail.
 * Neutrale ab der zweiten Marke mit Text; die Warnung behält ihren. So passt es auch in die
 * schmalste Liste, und keine Marke wird abgeschnitten.
 */
export const symbolsInList = (kinds: readonly SenderMarkKind[]): Set<SenderMarkKind> => {
  const worded = kinds.filter((kind) => kind !== "external");
  return new Set(
    kinds.filter((kind) => kind === "external" || (kind !== "warning" && worded.length > 1)),
  );
};
