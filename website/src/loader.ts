import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { glob, type Loader } from "astro/loaders";
import { labels } from "./nav.ts";

/** Datum des letzten Commits der Datei; ohne Commit (neue Seite beim Schreiben) keines. */
const lastCommit = (file: string): Date | false => {
  const git = spawnSync("git", ["log", "-1", "--format=%cI", "--", file], {
    cwd: resolve(file, ".."),
    encoding: "utf-8",
  });
  if (git.status !== 0) throw new Error(`git log ${file}: ${git.stderr}`);
  return git.stdout.trim() ? new Date(git.stdout.trim()) : false;
};

/**
 * Die Markdown-Dateien aus docs/ (deutsch in docs/de/), wie sie auf GitHub liegen. Was Starlight im Front Matter braucht
 * und dort nicht steht, kommt beim Laden dazu: der Titel aus der Seitenleiste und das Datum der
 * letzten Änderung (Starlights eigene Suche kennt nur Dateien unter src/content/docs).
 */
export const docs = (): Loader => {
  // entdecken.md ist nur die Weiterleitung der alten Adresse (pages/entdecken.html.ts)
  const files = glob({ base: "../docs", pattern: ["*.md", "de/*.md", "!entdecken.md"] });
  return {
    name: "kontext-docs",
    load: (context) =>
      files.load({
        ...context,
        parseData: (entry) => {
          const file = resolve(fileURLToPath(context.config.root), entry.filePath ?? "");
          const { hide, ...data } = entry.data as Record<string, unknown> & { hide?: string[] };
          return context.parseData({
            ...entry,
            data: {
              title: labels.get(entry.id),
              ...data,
              ...(hide?.includes("toc") ? { tableOfContents: false } : {}),
              lastUpdated: lastCommit(file),
            } as unknown as typeof entry.data,
          });
        },
      }),
  };
};
