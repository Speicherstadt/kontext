/**
 * Ziehen zum Aktualisieren (#783): wann ein Finger die Liste nach unten zieht statt eine Zeile zu
 * wischen, wie weit sie ihm folgt und ab wann das Loslassen neu lädt. Ohne Zustand.
 */
import { DECIDE_PX } from "./swipe";

/** So weit steht die Liste tiefer, während sie lädt; ab hier lädt das Loslassen neu. */
export const HOLD_PX = 56;
/** Tiefer folgt sie dem Finger nicht. */
const MAX_PX = 96;
/** Der Widerstand: Die Liste bewegt sich halb so weit wie der Finger. */
const RESISTANCE = 0.5;

/** So weit rutscht ein Finger auch beim Tippen, ohne zu ziehen. */
const TAP_PX = 6;

/** `open`, solange der Finger noch zu wenig bewegt ist, um es zu sagen. */
export const pullIntent = (dx: number, dy: number): "pull" | "other" | "open" => {
  if (Math.hypot(dx, dy) < DECIDE_PX) return "open";
  return dy > 0 && dy > Math.abs(dx) ? "pull" : "other";
};

/**
 * Ab wann der Browser nicht mehr selbst scrollen darf. Früher hielte iOS auch einen Tipp oder ein
 * Scrollen an, das mit einem kleinen Ruck nach unten beginnt; erst bei `DECIDE_PX` lüde Safari die
 * Seite schon selbst neu.
 */
export const holdsBrowser = (dx: number, dy: number): boolean => dy > TAP_PX && dy > Math.abs(dx);

/** Wie weit die Liste dem Finger folgt; sie beginnt bei 0, wo sich das Ziehen entscheidet. */
export const pullOffset = (dy: number): number =>
  Math.min(MAX_PX, Math.max(0, (dy - DECIDE_PX) * RESISTANCE));

export const refreshesAt = (offset: number): boolean => offset >= HOLD_PX;
