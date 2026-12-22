/**
 * The order of the mail lists (src/lib/mail-sort.ts): one choice for every folder, per device like
 * the conversation view, so a folder opens the way one last chose; storage may be missing.
 */
import { type MailSort, readMailSort } from "@/lib/mail-sort";
import { storedValue } from "@/lib/stored-value";

const sort = storedValue<MailSort>("kontext.mail.sort", {
  parse: readMailSort,
  format: (value) => value,
});

export const setMailSort = sort.set;
export const useMailSort = sort.use;
