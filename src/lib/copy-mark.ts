/**
 * Das Schlüsselwort an der Kopie einer Mail, die über ein gemeinsames Postfach rausging
 * (jmap/sent-copy.ts): Es nennt das Postfach und die Mail, von der sie stammt.
 */
const COPY_MARK = "$kontext-copy-";

/**
 * Marks the copy with the mail it was made of, to find it again when that is taken back. A
 * keyword, as Stalwart answers `hasKeyword` from its cache at once (crates/jmap/src/email/query/
 * filter.rs), where a header search waits for the search index. The app shows only the keywords
 * of its categories, so the mark stays out of sight.
 */
export const copyMark = (fromAccountId: string, emailId: string) =>
  // Keywords are case-insensitive (RFC 8621 §4.1.1): one case for setting and finding it.
  `${COPY_MARK}${fromAccountId}-${emailId}`.toLowerCase();

/**
 * Von welcher Mail diese eine Kopie ist, oder null. Stalwarts IDs haben weder Großbuchstaben noch
 * Bindestriche (Base32, crates/types/src/id.rs), darum lassen sie sich zurücklesen.
 */
export const copyOrigin = (
  keywords: Record<string, boolean>,
): { accountId: string; emailId: string } | null => {
  const mark = Object.keys(keywords).find((keyword) => keyword.startsWith(COPY_MARK));
  const [, accountId, emailId] = mark?.slice(COPY_MARK.length).match(/^([^-]+)-(.+)$/) ?? [];
  return accountId && emailId ? { accountId, emailId } : null;
};
