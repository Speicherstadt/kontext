/**
 * Schreibt src/lib/public-suffix.ts aus der Public Suffix List (ICANN- und privater Teil,
 * https://publicsuffix.org/list/): alle öffentlichen Endungen in ASCII-Form (Punycode), damit
 * Kontext ohne DNS und ohne neue Abhängigkeit erkennen kann, welche Domain die registrierte
 * Organisation ist (`bounce.firma.de` = `news.firma.de`, aber `evil.waw.pl` ≠ `firma.waw.pl`,
 * `evil.duckdns.org` ≠ `bank.duckdns.org`).
 *
 *   bun dev/public-suffix.ts && bun run format
 */
const SOURCE = "https://publicsuffix.org/list/public_suffix_list.dat";
const TARGET = new URL("../src/lib/public-suffix.ts", import.meta.url);

/** Wandelt eine Regel in Kleinbuchstaben und ASCII (Punycode) um; erhält führende „!“ / „*.“. */
const toAsciiRule = (rule: string): string => {
  const prefix = rule.startsWith("!") ? "!" : rule.startsWith("*.") ? "*." : "";
  const host = rule.slice(prefix.length);
  const ascii = /^[\x20-\x7f]+$/.test(host)
    ? host.toLowerCase()
    : new URL(`http://${host}`).hostname;
  return `${prefix}${ascii}`;
};

type ParsedPsl = {
  version: string;
  commit: string;
  icann: string[];
  privateExact: string[];
  wildcards: string[];
  exceptions: string[];
};

/** Die Regeln eines Teils: das erste Wort jeder Zeile, die kein Kommentar ist. */
const rulesOf = (section: string): string[] =>
  section
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("//"))
    .map((line) => toAsciiRule(line.split(/\s+/)[0]!));

const isExact = (rule: string): boolean => !rule.startsWith("!") && !rule.startsWith("*.");

const sorted = (rules: string[]): string[] => [...new Set(rules)].sort();

export const parsePsl = (text: string): ParsedPsl => {
  const version = text.match(/^\/\/\s*VERSION:\s*(.+)$/m)?.[1]?.trim() ?? "?";
  const commit = text.match(/^\/\/\s*COMMIT:\s*(.+)$/m)?.[1]?.trim() ?? "?";
  const [icannPart = "", privatePart = ""] = text.split("===BEGIN PRIVATE DOMAINS===");
  const icann = rulesOf(icannPart);
  const privateRules = rulesOf(privatePart);
  const all = [...icann, ...privateRules];
  return {
    version,
    commit,
    icann: sorted(icann.filter(isExact)),
    privateExact: sorted(privateRules.filter(isExact)),
    wildcards: sorted(all.filter((rule) => rule.startsWith("*.")).map((rule) => rule.slice(2))),
    exceptions: sorted(all.filter((rule) => rule.startsWith("!")).map((rule) => rule.slice(1))),
  };
};

/** Packt eine Liste in wenige Zeilen (unter 400 Zeilen); i18n-ignore, da Domain-Labels wie „mit“ kein UI-Text sind. */
const pack = (items: string[], perLine = 60): string =>
  Array.from(
    { length: Math.ceil(items.length / perLine) },
    (_, i) =>
      `${JSON.stringify(items.slice(i * perLine, (i + 1) * perLine).join("|"))}, // i18n-ignore`,
  ).join("\n  ");

const render = ({ version, commit, icann, privateExact, wildcards, exceptions }: ParsedPsl) => `/**
 * Erzeugt von dev/public-suffix.ts, nicht von Hand ändern.
 * Quelle: ${SOURCE} (Version ${version}, Commit ${commit}), MPL-2.0.
 *
 * Enthält ICANN- und privaten Teil der Public Suffix List in ASCII-Form (Punycode):
 * - \`PSL_ICANN\`: exakte ICANN-Endungen (z. B. \`co.uk\`, \`waw.pl\`)
 * - \`PSL_PRIVATE\`: exakte private Endungen (z. B. \`github.io\`, \`duckdns.org\`, \`uk.com\`)
 * - \`PSL_WILDCARDS\`: Basis von Wildcard-Regeln \`*.<basis>\` (z. B. \`sch.uk\`, \`ck\`)
 * - \`PSL_EXCEPTIONS\`: Ausnahmen \`!<domain>\` (z. B. \`www.ck\`)
 */
export const PSL_ICANN: readonly string[] = [
  ${pack(icann)}
];

export const PSL_PRIVATE: readonly string[] = [
  ${pack(privateExact)}
];

export const PSL_WILDCARDS: readonly string[] = [
  ${pack(wildcards)}
];

export const PSL_EXCEPTIONS: readonly string[] = [
  ${pack(exceptions)}
];
`;

if (import.meta.main) {
  const response = await fetch(SOURCE);
  if (!response.ok) throw new Error(`${SOURCE}: ${response.status}`);
  const text = await response.text();
  const parsed = parsePsl(text);
  await Bun.write(TARGET, render(parsed));
  console.log(
    `${TARGET.pathname} geschrieben (${parsed.icann.length} ICANN, ${parsed.privateExact.length} privat, ${parsed.wildcards.length} Wildcards, ${parsed.exceptions.length} Ausnahmen)`,
  );
}
