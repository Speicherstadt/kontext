/**
 * Opening an Outlook data file (PST) with readpst from libpst (pst-utils): one file per mail
 * (.eml), contact (.vcf) and appointment (.ics), in a directory per Outlook folder.
 */
import { readdir } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { lookup } from "@/lib/lookup";

export type PstItem = { kind: "mail" | "contact" | "event"; folder: string[]; file: string };

const KINDS: Record<string, PstItem["kind"]> = { eml: "mail", vcf: "contact", ics: "event" };

/** Writes the items of `pstFile` below `outDir`; throws with readpst's message on failure. */
export const extractPst = async (pstFile: string, outDir: string): Promise<void> => {
  // -e: one file per item with extension; -8: UTF-8 bodies; -cv: contacts as vCard; -q: quiet.
  // -j 0: no parallel workers; with them readpst sometimes exits before the last files are
  // written (seen with pst-utils 0.6.76: 69 of 71 mails in one of 15 runs).
  const child = Bun.spawn(["readpst", "-q", "-j", "0", "-e", "-8", "-cv", "-o", outDir, pstFile], {
    stdout: "ignore",
    stderr: "pipe",
  });
  const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
  if (code !== 0) throw new Error(stderr.trim() || `readpst endete mit ${code}`);
};

/** Files below `dir`, walked by hand: `readdir`'s recursive mode differs between runtimes. */
const filesBelow = async (dir: string): Promise<string[]> => {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return filesBelow(path);
      return Promise.resolve(entry.isFile() ? [path] : []);
    }),
  );
  return nested.flat();
};

/** All items below `outDir`, in a stable order (folder, then number). */
export const listItems = async (outDir: string): Promise<PstItem[]> =>
  (await filesBelow(outDir))
    .flatMap((file): PstItem[] => {
      const kind = lookup(KINDS, file.split(".").pop()?.toLowerCase() ?? "");
      if (!kind) return [];
      const folder = relative(outDir, dirname(file)).split(sep).filter(Boolean);
      return [{ kind, folder, file }];
    })
    .sort(
      (a, b) =>
        a.folder.join("/").localeCompare(b.folder.join("/")) ||
        a.file.localeCompare(b.file, undefined, { numeric: true }),
    );
