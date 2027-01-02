/**
 * Welche Marken neben einem Absender stehen und wie viel Platz sie in der Liste bekommen. Rein; was
 * sie sagen, steht in features/mail/sender-marks.tsx.
 */
export type SenderMarkKind = "warning" | "external" | "earlierSpam" | "firstContact";

/**
 * Welche in einer Zeile der Liste nur ihr Symbol zeigen. „Extern“ immer: Es trägt fast jede Mail.
 * Von den übrigen behält die erste ihren Text; so passen sie auch in die schmalste Liste,
 * ohne abgeschnitten zu werden; was dahinter steht (Abzeichen, Vorschau), weicht dort. Die Warnung steht immer vorn.
 */
export const symbolsInList = (kinds: readonly SenderMarkKind[]): Set<SenderMarkKind> => {
  const worded = kinds.find((kind) => kind !== "external");
  return new Set(kinds.filter((kind) => kind !== worded));
};
