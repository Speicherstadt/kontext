import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { releaseChangelog } from "./changelog";

const HEAD = "# Changelog\n\nWhat changed.\n\n";
const OLD = "## 0.1.6 – 2026-10-27\n\n- Settings show the version.\n";
const release = { version: "0.1.7", date: "2026-10-28" };

describe("releaseChangelog", () => {
  it("gibt den Einträgen unter „Unreleased“ ihren Abschnitt mit Version und Datum", () => {
    const main = `${HEAD}## Unreleased\n\n- Mail: new.\n  Second line.\n- Chat: faster.\n\n${OLD}`;
    expect(releaseChangelog(main, main, release)).toBe(
      `${HEAD}## Unreleased\n\n## 0.1.7 – 2026-10-28\n\n- Mail: new.\n  Second line.\n- Chat: faster.\n\n${OLD}`,
    );
  });

  it("lässt unter „Unreleased“, was erst nach dem Tag auf main kam", () => {
    const tagged = `${HEAD}## Unreleased\n\n- Mail: new.\n\n${OLD}`;
    const main = `${HEAD}## Unreleased\n\n- Later.\n- Mail: new.\n\n${OLD}`;
    expect(releaseChangelog(main, tagged, release)).toBe(
      `${HEAD}## Unreleased\n\n- Later.\n\n## 0.1.7 – 2026-10-28\n\n- Mail: new.\n\n${OLD}`,
    );
  });

  it("ändert beim zweiten Lauf nichts, auch wenn schon Neues dazukam", () => {
    const tagged = `${HEAD}## Unreleased\n\n- Mail: new.\n\n${OLD}`;
    const once = releaseChangelog(tagged, tagged, release);
    const later = once.replace("## Unreleased\n", "## Unreleased\n\n- Later.\n");
    expect(releaseChangelog(once, tagged, release)).toBe(once);
    expect(releaseChangelog(later, tagged, release)).toBe(later);
  });

  it("lässt bei einem Release Candidate alles stehen: Die fertige Version sammelt es", () => {
    const main = `${HEAD}## Unreleased\n\n- Mail: new.\n\n${OLD}`;
    expect(releaseChangelog(main, main, { ...release, version: "0.2.0-rc.1" })).toBe(main);
  });

  it("legt ohne Einträge keinen leeren Abschnitt an", () => {
    const main = `${HEAD}## Unreleased\n\n${OLD}`;
    expect(releaseChangelog(main, main, release)).toBe(main);
  });
});

describe("CHANGELOG.md", () => {
  it("hat „Unreleased“ und darunter jede Version einmal, die neueste zuerst", () => {
    const [first, ...sections] = readFileSync("CHANGELOG.md", "utf8").match(/^## .*$/gm) ?? [];
    expect(first).toBe("## Unreleased");
    for (const section of sections)
      expect(section).toMatch(/^## \d+\.\d+\.\d+ – \d{4}-\d{2}-\d{2}$/);
    const versions = sections.map((section) => section.split(" ")[1]!);
    const ordered = versions.toSorted((a, b) => b.localeCompare(a, "en", { numeric: true }));
    expect(versions).toEqual([...new Set(ordered)]);
  });
});
