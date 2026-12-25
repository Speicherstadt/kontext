/** Die Kategorien des alten Postfachs an den Mails eines Stapels, vor dem Import (importer.ts). */
import type { CategoryStore } from "../categories/store";
import { categoryName, resolveCategories } from "./categories";
import type { MailToImport } from "./mail-import";

/**
 * Setzt die Kategorien eines Stapels als Schlüsselwörter. Was dem Konto fehlt, kommt vorher dazu,
 * bis zur Grenze; `leftOut` nennt den Rest. Ohne Speicher bleiben die Kategorien weg.
 */
export const markCategories = async (
  categoryStore: CategoryStore | undefined,
  accountId: string,
  mails: MailToImport[],
): Promise<{ mails: MailToImport[]; leftOut: string[] }> => {
  const wanted = mails.flatMap((mail) => mail.categories ?? []);
  if (!categoryStore || !wanted.length) return { mails, leftOut: [] };
  const existing = (await categoryStore.list([accountId]))[accountId] ?? [];
  const complete = resolveCategories(existing, wanted).categories.length === existing.length;
  // Was fehlt, kommt zum Stand beim Speichern, nicht zum eben gelesenen.
  const categories = complete
    ? existing
    : await categoryStore.update(
        accountId,
        (current) => resolveCategories(current, wanted).categories,
      );
  const { keywords, leftOut } = resolveCategories(categories ?? existing, wanted);
  const marked = mails.map((mail) => ({
    ...mail,
    keywords: {
      ...mail.keywords,
      ...Object.fromEntries(
        (mail.categories ?? []).flatMap((category) => {
          const keyword = keywords.get(categoryName(category.name).toLowerCase());
          return keyword ? [[keyword, true as const]] : [];
        }),
      ),
    },
  }));
  return { mails: marked, leftOut };
};
