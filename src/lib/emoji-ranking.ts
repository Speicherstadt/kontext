/**
 * Welche Emojis einer Person zuerst angeboten werden: die, die sie oft und zuletzt benutzt hat
 * („Frecency“). Jede Benutzung zählt 1 und verliert je Halbwertszeit die Hälfte, wie die
 * Adressleiste von Firefox ihre Seiten ordnet (firefox-source-docs.mozilla.org, urlbar/ranking).
 * Woher die Benutzungen kommen, ist hier egal. Rein: Die Zeit kommt als Parameter.
 */

export type EmojiUse = { emoji: string; at: Date };
export type EmojiRanking = {
  /** Die Schnellreihe, immer so lang wie die Vorgabe. */
  quick: string[];
  /** Nur selbst benutzte, für „Häufig benutzt“ in der Auswahl aller Emojis. */
  frequent: string[];
};

/** Die Schnellreihe, solange jemand nichts anderes benutzt; sie füllt sie auch auf. */
export const QUICK_REACTIONS = ["👍", "❤️", "😂", "🎉", "👀", "✅", "🙏"];
/** Zwei Reihen der Auswahl (emoji-picker.tsx). */
const FREQUENT = 16;

const DAY_MS = 86_400_000;
/**
 * Hört jemand mit einem Emoji auf und benutzt ein anderes gleich oft, zieht das neue nach genau
 * einer Halbwertszeit vorbei: hier nach einer Woche. Firefox nimmt 30 Tage.
 */
const HALF_LIFE_MS = 7 * DAY_MS;

const startOfDay = (now: Date) => new Date(Math.floor(now.getTime() / DAY_MS) * DAY_MS);

/**
 * Ab wann Benutzungen zählen: acht Wochen vor dem Tagesbeginn (UTC), Älteres wiegt weniger als
 * 1/200. Vom Tagesbeginn an, damit mitten am Tag keine herausfällt und die Reihe umsortiert.
 */
export const rankingSince = (now: Date): Date =>
  new Date(startOfDay(now).getTime() - 8 * HALF_LIFE_MS);

/**
 * Die Emojis nach Punkten, das höchste zuerst. Eins aus `defaults` hat mindestens einen Punkt, so
 * viel wie eine Benutzung eben: Erst was öfter als einmal benutzt wurde, zieht daran vorbei, und
 * lässt die Benutzung nach, steht wieder die Vorgabe da.
 */
export const rankEmojis = (
  uses: EmojiUse[],
  now: Date,
  defaults: readonly string[] = [],
): string[] => {
  const scores = uses.reduce(
    (sums, { emoji, at }) => {
      const age = Math.max(0, now.getTime() - at.getTime());
      return sums.set(emoji, (sums.get(emoji) ?? 0) + 2 ** (-age / HALF_LIFE_MS));
    },
    new Map(defaults.map((emoji) => [emoji, 0])),
  );
  const points = (emoji: string, score: number) =>
    defaults.includes(emoji) ? Math.max(1, score) : score;
  // Bei Gleichstand bleibt die Reihenfolge der Vorgabe (sort ist stabil).
  return [...scores]
    .sort(([a, scoreA], [b, scoreB]) => points(b, scoreB) - points(a, scoreA))
    .map(([emoji]) => emoji);
};

/**
 * Die Schnellreihe. Alle Plätze bis auf den letzten stehen für den Tag (UTC) fest, damit eine
 * Reaktion die Reihe nicht umsortiert und die Hand ihre Emojis wiederfindet. Der letzte gehört dem
 * zuletzt (binnen einer Woche) benutzten Emoji, das sonst fehlt: Neues ist sofort da.
 */
export const quickEmojis = (
  uses: EmojiUse[],
  now: Date,
  defaults: readonly string[] = QUICK_REACTIONS,
): string[] => {
  const today = startOfDay(now);
  const ranked = rankEmojis(
    uses.filter(({ at }) => at < today),
    today,
    defaults,
  );
  const fixed = ranked.slice(0, defaults.length - 1);
  const latest = uses
    .filter(
      ({ emoji, at }) => !fixed.includes(emoji) && now.getTime() - at.getTime() < HALF_LIFE_MS,
    )
    .reduce<EmojiUse | null>((last, use) => (last && last.at >= use.at ? last : use), null);
  return [...fixed, latest?.emoji ?? ranked[fixed.length]!];
};

export const emojiRanking = (uses: EmojiUse[], now: Date): EmojiRanking => ({
  quick: quickEmojis(uses, now),
  frequent: rankEmojis(uses, now).slice(0, FREQUENT),
});
