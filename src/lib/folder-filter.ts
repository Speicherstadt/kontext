/** „Ordner filtern“ im Ordner-Bildschirm am Handy (features/mail/folder-hits.tsx). */
import { containsWords } from "./contains-words";

/** Was eine Zeile zeigt: der Name und dahinter, wo er liegt. */
export type FolderEntry = { name: string; place?: string };

/**
 * Die Einträge, in deren Zeile jedes Wort steht, im Namen oder im Ort („posteingang info“). Zuerst
 * die, bei denen schon der Name passt; sonst bleibt die Reihenfolge der Seitenleiste.
 */
export const filterFolders = <T extends FolderEntry>(entries: readonly T[], text: string): T[] => {
  const named = ({ name }: T) => containsWords(name, text);
  const hits = entries.filter((entry) => containsWords(`${entry.name} ${entry.place ?? ""}`, text));
  return [...hits.filter(named), ...hits.filter((entry) => !named(entry))];
};
