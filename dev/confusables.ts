/**
 * Schreibt src/lib/confusables.ts aus der Datei confusables.txt von Unicode (UTS #39 §4): je
 * Prototyp die Zeichen, die ihm zum Verwechseln ähnlich sehen. Behalten werden nur Prototypen aus
 * ASCII-Buchstaben und -Ziffern (was in einer Domain steht) und nur Zeichen, die klein geschrieben
 * gleich bleiben (die Prüfung schreibt vorher klein); die Prototypen werden klein geschrieben.
 *
 *   bun dev/confusables.ts && bun run format
 */
const VERSION = "18.0.0";
const SOURCE = `https://www.unicode.org/Public/${VERSION}/security/confusables.txt`;
const TARGET = new URL("../src/lib/confusables.ts", import.meta.url);

const fromHex = (codes: string): string =>
  String.fromCodePoint(
    ...codes
      .trim()
      .split(/\s+/)
      .map((code) => Number.parseInt(code, 16)),
  );

/** Each line "0435 ;\t0065 ;\tMA\t# …": source, prototype, type (only MA is left since Unicode 6.3). */
const parseLines = (text: string): [string, string][] =>
  text.split("\n").flatMap((line) => {
    const [source, prototype] = line.split("#")[0]!.split(";");
    return source?.trim() && prototype ? [[fromHex(source), fromHex(prototype)]] : [];
  });

export const parseConfusables = (text: string): Map<string, string> => {
  const pairs = parseLines(text);
  // Klein geschrieben wird der Prototyp „M“ zu „m“, und das sieht selbst aus wie „rn“: Damit „ꓟ“
  // (Prototyp „M“) und „m“ dasselbe Skeleton haben, auch dessen Prototyp nehmen.
  const prototypeOf = new Map(pairs);
  const byPrototype = new Map<string, string>();
  for (const [char, target] of pairs) {
    if (!/^[A-Za-z0-9]+$/.test(target) || char.toLowerCase() !== char) continue;
    const key = [...target.toLowerCase()]
      .map((letter) => (prototypeOf.get(letter) ?? letter).toLowerCase())
      .join("");
    byPrototype.set(key, (byPrototype.get(key) ?? "") + char);
  }
  return byPrototype;
};

const render = (text: string, byPrototype: Map<string, string>): string => {
  const date = text.match(/^# Date: (.+)$/m)?.[1] ?? "?";
  const entries = [...byPrototype]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([prototype, chars]) => `  ${JSON.stringify(prototype)}: ${JSON.stringify(chars)},`);
  return `/**
 * Erzeugt von dev/confusables.ts, nicht von Hand ändern. Quelle: ${SOURCE}
 * (Version ${VERSION}, ${date}), © Unicode, Inc., https://www.unicode.org/terms_of_use.html
 *
 * Je Prototyp aus ASCII-Buchstaben und -Ziffern die Zeichen, die ihm zum Verwechseln ähnlich sehen
 * (UTS #39 §4); nur Zeichen, die klein geschrieben gleich bleiben.
 */
export const CONFUSABLES: Record<string, string> = {
${entries.join("\n")}
};
`;
};

if (import.meta.main) {
  const response = await fetch(SOURCE);
  if (!response.ok) throw new Error(`${SOURCE}: ${response.status}`);
  const text = await response.text();
  await Bun.write(TARGET, render(text, parseConfusables(text)));
  console.log(`${TARGET.pathname} geschrieben`);
}
