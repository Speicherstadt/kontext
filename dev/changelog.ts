/**
 * Nach einem Release bekommen die Einträge unter „Unreleased“ ihren Abschnitt mit Version und Datum
 * (release.yml, Job deploy-version). Was der Tag noch nicht kannte, bleibt unter „Unreleased“.
 *
 *   bun dev/changelog.ts <version> <datum> <CHANGELOG.md des Tags>
 */
import { readFileSync, writeFileSync } from "node:fs";

type Release = { version: string; date: string };

const UNRELEASED = "## Unreleased\n";

/** Die Datei an „Unreleased“ geteilt: davor, die Einträge darunter, ab der nächsten Version. */
const parts = (changelog: string) => {
  const start = changelog.indexOf(UNRELEASED);
  if (start < 0) throw new Error("CHANGELOG.md hat keinen Abschnitt „## Unreleased“");
  const body = start + UNRELEASED.length;
  const next = changelog.indexOf("\n## ", body);
  const end = next < 0 ? changelog.length : next + 1;
  return {
    before: changelog.slice(0, body),
    entries: changelog
      .slice(body, end)
      .split(/^(?=- )/m)
      .map((entry) => entry.trim())
      .filter(Boolean),
    after: changelog.slice(end),
  };
};

const block = (entries: string[]) => (entries.length > 0 ? `${entries.join("\n")}\n\n` : "");

export const releaseChangelog = (main: string, tagged: string, { version, date }: Release) => {
  // Ein Release Candidate ist noch keine Version für alle.
  if (version.includes("-")) return main;
  const known = new Set(parts(tagged).entries);
  const { before, entries, after } = parts(main);
  const released = entries.filter((entry) => known.has(entry));
  if (released.length === 0) return main;
  const waiting = entries.filter((entry) => !known.has(entry));
  return `${before}\n${block(waiting)}## ${version} – ${date}\n\n${block(released)}${after}`;
};

if (import.meta.main) {
  const [version, date, tagged] = process.argv.slice(2);
  if (!version || !date || !tagged)
    throw new Error("bun dev/changelog.ts <version> <datum> <CHANGELOG.md des Tags>");
  const changelog = readFileSync("CHANGELOG.md", "utf8");
  const next = releaseChangelog(changelog, readFileSync(tagged, "utf8"), { version, date });
  writeFileSync("CHANGELOG.md", next);
}
