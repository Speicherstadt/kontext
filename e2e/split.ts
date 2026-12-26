/**
 * Deals the test files out to the lanes of the CI by how long they took (e2e/durations.json,
 * `bun dev/e2e-durations.ts`), so all of them end at about the same time. Playwright's own --shard
 * goes by the alphabet: its parts took between 12 and 27 minutes. Every job works out the same from
 * the same numbers.
 */
export type Durations = Readonly<Record<string, number>>;

/** Seconds for a file that has not been measured yet. */
export const UNMEASURED = 20;

const seconds = (durations: Durations, file: string) => durations[file] ?? UNMEASURED;

/** The files of each lane: the longest first, each into the lane that has the least to do so far. */
export const dealOut = (files: readonly string[], lanes: number, durations: Durations) => {
  const dealt = Array.from({ length: lanes }, () => ({ files: [] as string[], seconds: 0 }));
  const longestFirst = [...files].sort(
    (a, b) => seconds(durations, b) - seconds(durations, a) || a.localeCompare(b),
  );
  for (const file of longestFirst) {
    const least = dealt.reduce((best, lane) => (lane.seconds < best.seconds ? lane : best));
    least.files.push(file);
    least.seconds += seconds(durations, file);
  }
  return dealt;
};

/** "2/6" with two lanes each: the third and fourth of twelve. */
export const lanesOfPart = (part: string, lanesPerPart: number) => {
  const [, number, of] = /^(\d+)\/(\d+)$/.exec(part)?.map(Number) ?? [];
  if (!number || !of || number > of) throw new Error(`--part ${part}: k/n with 1 ≤ k ≤ n`);
  const first = (number - 1) * lanesPerPart;
  return {
    total: of * lanesPerPart,
    indexes: Array.from({ length: lanesPerPart }, (_, index) => first + index),
  };
};
