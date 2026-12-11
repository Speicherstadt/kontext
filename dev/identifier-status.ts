/**
 * Schreibt src/lib/identifier-status.ts aus der Datei IdentifierStatus.txt von Unicode (UTS #39
 * §3.1): die Zeichen mit Identifier_Status=Allowed, das Profil, über dem Chromium den Restriction
 * Level „Highly Restrictive“ prüft (recommended + inclusion, `SetAllowedUnicodeSet` in
 * components/url_formatter/spoof_checks/idn_spoof_checker.cc). Ohne die Zeichen, die Chromium dort
 * wieder herausnimmt (`REMOVED`).
 *
 *   bun dev/identifier-status.ts [IdentifierStatus.txt] && bun run format
 *
 * Ohne Datei wird sie von unicode.org geladen.
 */
const VERSION = "18.0.0";
const SOURCE = `https://www.unicode.org/Public/${VERSION}/security/IdentifierStatus.txt`;
const TARGET = new URL("../src/lib/identifier-status.ts", import.meta.url);

/**
 * Was Chromium aus dem Allowed-Set nimmt, je mit seinem Grund dort: U+0338 (wie ein Schrägstrich),
 * U+058A, U+2010 (wie ein Bindestrich), U+2019, U+2027 (wie U+30FB), U+30A0, U+02BB, U+02BC (wie
 * Anführungszeichen), U+02EC, U+0138 (Kra), unter macOS leer dargestellt U+0620 und U+0F8C–U+0F8F,
 * und die selten genutzten Blöcke Pinyin in Latin Extended-B, Cyrillic Extended-C, Latin Extended
 * Additional bis U+1E9B, Greek Extended, Cyrillic Extended-B und Latin Extended-D.
 */
const REMOVED: [number, number][] = [
  [0x338, 0x338],
  [0x58a, 0x58a],
  [0x2010, 0x2010],
  [0x2019, 0x2019],
  [0x2027, 0x2027],
  [0x30a0, 0x30a0],
  [0x2bb, 0x2bc],
  [0x2ec, 0x2ec],
  [0x138, 0x138],
  [0x620, 0x620],
  [0xf8c, 0xf8f],
  [0x1cd, 0x1dc],
  [0x1c80, 0x1c8f],
  [0x1e00, 0x1e9b],
  [0x1f00, 0x1fff],
  [0xa640, 0xa69f],
  [0xa720, 0xa7ff],
];

/**
 * Die Code Points von `first` bis einschließlich `last`; leer, wenn `last` davor liegt oder eine
 * Grenze NaN ist.
 */
const codePoints = (first: number, last: number): number[] =>
  Array.from({ length: Math.max(last - first + 1, 0) }, (_, offset) => first + offset);

/** Each line "00C0..00D6    ; Allowed    # …": a code point or a range. */
export const parseAllowed = (text: string): Set<number> => {
  const allowed = new Set<number>();
  for (const line of text.split("\n")) {
    const [range, status] = line
      .split("#")[0]!
      .split(";")
      .map((part) => part.trim());
    if (!range || status !== "Allowed") continue;
    const [first, last = first] = range.split("..").map((code) => Number.parseInt(code, 16));
    for (const code of codePoints(first!, last!)) allowed.add(code);
  }
  for (const [first, last] of REMOVED)
    for (const code of codePoints(first, last)) allowed.delete(code);
  return allowed;
};

/** The code points as ranges for a character class, "\u{2d}-\u{2e}" or "\u{5f}". */
const toRanges = (allowed: Set<number>): string[] => {
  const ranges: [number, number][] = [];
  for (const code of [...allowed].sort((a, b) => a - b)) {
    const last = ranges.at(-1);
    if (last && last[1] === code - 1) last[1] = code;
    else ranges.push([code, code]);
  }
  const hex = (code: number) => `\\u{${code.toString(16)}}`;
  return ranges.map(([first, last]) =>
    first === last ? hex(first) : `${hex(first)}-${hex(last)}`,
  );
};

/** The ranges in lines that fit the line width of 100, written escaped, indented and quoted. */
const toLines = (ranges: string[]): string[] =>
  ranges.reduce<string[]>((lines, range) => {
    const last = lines.at(-1);
    if (last !== undefined && JSON.stringify(last + range).length <= 94)
      lines[lines.length - 1] = last + range;
    else lines.push(range);
    return lines;
  }, []);

const render = (text: string): string => {
  const date = text.match(/^# Date: (.+)$/m)?.[1] ?? "?";
  const lines = toLines(toRanges(parseAllowed(text))).map((line) => `    ${JSON.stringify(line)},`);
  return `/**
 * Erzeugt von dev/identifier-status.ts, nicht von Hand ändern. Quelle: ${SOURCE}
 * (Version ${VERSION}, ${date}), © Unicode, Inc., https://www.unicode.org/terms_of_use.html
 *
 * Ein Label nur aus Zeichen mit Identifier_Status=Allowed (UTS #39 §3.1), ohne die, die Chromium
 * herausnimmt (idn_spoof_checker.cc, \`SetAllowedUnicodeSet\`).
 */
export const ALLOWED_IN_IDENTIFIERS = new RegExp(
  \`^[\${[
${lines.join("\n")}
  ].join("")}]*$\`,
  "u",
);
`;
};

if (import.meta.main) {
  const file = process.argv[2];
  const text = file
    ? await Bun.file(file).text()
    : await fetch(SOURCE).then((response) => {
        if (!response.ok) throw new Error(`${SOURCE}: ${response.status}`);
        return response.text();
      });
  await Bun.write(TARGET, render(text));
  console.log(`${TARGET.pathname} geschrieben`);
}
