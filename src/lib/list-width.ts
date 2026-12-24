/** Die gezogene Breite der Mailliste: Grenzen, Lesen des gespeicherten Werts und die Tasten. */

export const LIST_MIN = 320;
export const LIST_MAX = 640;
const STEP = 16;

export const clampListWidth = (width: number): number =>
  Math.round(Math.min(LIST_MAX, Math.max(LIST_MIN, width)));

/** `null`: nichts gezogen, es gilt die Standardbreite. */
export const readListWidth = (raw: string | null): number | null => {
  const width = Number(raw ?? Number.NaN);
  return Number.isFinite(width) && width > 0 ? clampListWidth(width) : null;
};

/** Die Breite nach einer Taste am Griff; `undefined`, wenn die Taste dort nichts tut. */
export const listWidthForKey = (key: string, width: number): number | undefined =>
  ({
    ArrowLeft: clampListWidth(width - STEP),
    ArrowRight: clampListWidth(width + STEP),
    Home: LIST_MIN,
    End: LIST_MAX,
  })[key];
