/**
 * Das Aufräumen der Tests (#669). Ein leerer Pfad ist für Bun unter Windows das Arbeitsverzeichnis:
 * rm("", { recursive: true }) leert es (oven-sh/bun#47420). Darum löschen Tests nur hierüber, und
 * nur, was mit vollem Pfad im Temp-Verzeichnis liegt.
 */
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import * as nodePath from "node:path";

type PathRules = Pick<typeof nodePath, "isAbsolute" | "relative" | "sep">;

/** Ob `path` ein voller Pfad echt unterhalb von `root` ist. */
export const isInside = (path: string, root: string, rules: PathRules = nodePath): boolean => {
  if (!rules.isAbsolute(path)) return false;
  const way = rules.relative(root, path);
  return way !== "" && way !== ".." && !way.startsWith(`..${rules.sep}`) && !rules.isAbsolute(way);
};

const removeRecursively = (path: string) => rmSync(path, { recursive: true, force: true });

export const removeTempDir = (dir: string, remove = removeRecursively): void => {
  if (!isInside(dir, tmpdir()))
    throw new Error(`Wird nicht gelöscht, nicht im Temp-Verzeichnis: ${JSON.stringify(dir)}`);
  remove(dir);
};
