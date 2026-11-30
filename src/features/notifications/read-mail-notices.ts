/**
 * Takes a mail's notification off the device once the mail is read or gone, wherever that happened:
 * on this device, on another one or in another mail program. A notification that stays only sends
 * the person to a mail they already know.
 */
import type { JmapClient } from "@/jmap/client";

/** What the notifications of the app and of the server's push carry (src/sw/service-worker.ts). */
type MailNotice = { tag: string; data?: { url?: string }; close: () => void };

/** The mail a notification opens: `/mail/<account>/<mailbox>?email=<id>`, tagged `mail-<id>`. */
export const mailOfNotice = (notice: Pick<MailNotice, "tag" | "data">) => {
  const url = notice.data?.url;
  if (!url) return null;
  const { pathname, searchParams } = new URL(url, "https://kontext.invalid");
  const accountId = /^\/mail\/([^/]+)\/[^/]+$/.exec(pathname)?.[1];
  const id = searchParams.get("email");
  if (!accountId || !id || notice.tag !== `mail-${id}`) return null;
  return { accountId: decodeURIComponent(accountId), id };
};

/** Of some mails of an account, those read or gone (`notFound`, RFC 8620 §5.1). */
export type ReadOf = (accountId: string, ids: string[]) => Promise<string[]>;

export const readOn =
  (client: JmapClient): ReadOf =>
  async (accountId, ids) => {
    const { list, notFound } = await client.call<{
      list: { id: string; keywords: Record<string, boolean> }[];
      notFound?: string[] | null;
    }>("Email/get", { accountId, ids, properties: ["keywords"] });
    return [
      ...list.filter((mail) => mail.keywords.$seen).map((mail) => mail.id),
      ...(notFound ?? []),
    ];
  };

/** Closes the notifications of mails that are read or gone; a summary of many stays. */
export const closeReadMailNotices = async (notices: MailNotice[], readOf: ReadOf) => {
  const byAccount = new Map<string, Map<string, MailNotice[]>>();
  for (const notice of notices) {
    const mail = mailOfNotice(notice);
    if (!mail) continue;
    const ofAccount = byAccount.get(mail.accountId) ?? new Map<string, MailNotice[]>();
    byAccount.set(
      mail.accountId,
      ofAccount.set(mail.id, [...(ofAccount.get(mail.id) ?? []), notice]),
    );
  }
  await Promise.all(
    [...byAccount].map(async ([accountId, ofAccount]) => {
      for (const id of await readOf(accountId, [...ofAccount.keys()])) {
        for (const notice of ofAccount.get(id) ?? []) notice.close();
      }
    }),
  );
};
