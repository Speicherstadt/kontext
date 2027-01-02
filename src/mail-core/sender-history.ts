/**
 * „Erster Kontakt“ und „Frühere Mails im Spam“ in der App (lib/sender-history.ts): welche Mails einer
 * Liste, oder die offene, das eine oder andere tragen. The rows of a page ask together, one JMAP
 * request (`batched`), and each answer is kept per account, sender and date, so the reading pane
 * reuses the list's.
 */
import { type QueryClient, useQueries, useQueryClient } from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import { useContacts } from "@/contacts-core/queries";
import { usePrincipals } from "@/directory/queries";
import type { JmapClient } from "@/jmap/client";
import { senderHistory } from "@/jmap/sender-history";
import { batched } from "@/lib/batched";
import { findRole } from "@/lib/mailboxes";
import { pickKey } from "@/lib/selection";
import {
  hadSpamBefore,
  listedMail,
  type SenderAnswer,
  type SenderAsk,
  type SenderMail,
  senderAsks,
  unknownSender,
} from "@/lib/sender-history";
import type { Mailbox } from "@/model/jmap";
import { mailboxesKey, useAllMailboxes, useMailAccounts } from "./accounts";
import { useOwnAddresses } from "./own-addresses";

const askers = new WeakMap<JmapClient, (ask: SenderAsk) => Promise<SenderAnswer>>();

/** One asker per client: what the rows ask in the same moment goes out as one request. */
const askerOf = (client: JmapClient) => {
  const known = askers.get(client);
  if (known) return known;
  const asker = batched((asks: SenderAsk[]) => senderHistory(client, asks));
  askers.set(client, asker);
  return asker;
};

/**
 * Whom one knows: colleagues and shared mailboxes, the own addresses, everyone in an address book.
 * Undefined while that is loading, so no row is marked before its sender could be found.
 */
const useKnown = (): ((address: string) => boolean) | undefined => {
  const principals = usePrincipals();
  const contacts = useContacts();
  const own = useOwnAddresses();
  const accounts = useMailAccounts();
  if (principals.isLoading || contacts.isPending) return undefined;
  // One set, not findContact per row: the list asks for every row it has loaded.
  const addresses = new Set(
    [
      ...(principals.data ?? []).map((principal) => principal.email ?? ""),
      ...accounts.flatMap((account) => own.of(account.id)),
      ...contacts.data.flatMap((card) => Object.values(card.emails ?? {}).map((e) => e.address)),
    ]
      .filter(Boolean)
      .map((address) => address.trim().toLowerCase()),
  );
  return (address) => addresses.has(address);
};

const HISTORY = "sender-history";

/** Nach einer Änderung im Spam-Ordner neu fragen; bis zur Antwort bleiben die Marken stehen. */
export const refreshSenderHistory = (queryClient: QueryClient, accountId: string) =>
  queryClient.invalidateQueries({ queryKey: [HISTORY, accountId] });

/** Neu fragen, wenn einer der Ordner, aus oder in den Mails gingen, der Spam-Ordner ist. */
export const refreshAfterMove = (
  queryClient: QueryClient,
  accountId: string,
  folders: string[],
): void => {
  const mailboxes = queryClient.getQueryData<Mailbox[]>(mailboxesKey(accountId)) ?? [];
  const junk = findRole(mailboxes, "junk")?.id;
  if (junk && folders.includes(junk)) void refreshSenderHistory(queryClient, accountId);
};

export type SenderHistory = { firstContact: boolean; earlierSpam: boolean };
export const NO_HISTORY: SenderHistory = { firstContact: false, earlierSpam: false };

/** Was jede Mail trägt, nach `pickKey` (Konto und Mail); `NO_HISTORY`, solange die Antwort fehlt. */
export const useSenderHistories = (mails: SenderMail[]): ((key: string) => SenderHistory) => {
  const client = useClient();
  const queryClient = useQueryClient();
  const known = useKnown();
  const mailboxes = useAllMailboxes();
  const junkOf = (accountId: string) => findRole(mailboxes[accountId] ?? [], "junk")?.id;
  // Only once the account's folders are known: without its spam folder a mail there would count.
  const asks = (known ? senderAsks(mails, known) : [])
    .filter((ask) => mailboxes[ask.accountId])
    .map((ask) => ({ ...ask, junkId: junkOf(ask.accountId) }));
  const answers = useQueries({
    queries: asks.map((ask) => ({
      // Not under [accountId]: what every mail action refreshes. Mail before a date stays as it
      // was; only the spam folder changes the answer (`refreshSenderHistory`).
      queryKey: [HISTORY, ask.accountId, ask.address, ask.before],
      queryFn: () => askerOf(client)(ask),
      staleTime: 10 * 60_000,
      // Lädt die Liste eine ältere Mail des Absenders nach, ist es eine neue Frage. Der Spam-Ordner ist
      // derselbe: Bis zur Antwort bleibt, was er zuletzt sagte; „Erster Kontakt“ wartet.
      placeholderData: () => {
        const last = queryClient
          .getQueryCache()
          .findAll({ queryKey: [HISTORY, ask.accountId, ask.address] })
          .filter(({ state }) => state.data)
          .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)[0]?.state.data as
          | SenderAnswer
          | undefined;
        return last && { earlier: true, spamSince: last.spamSince };
      },
    })),
  });
  const senderKey = (accountId: string, address: string) => `${accountId}\n${address}`;
  const answered = new Map(
    asks.map((ask, index) => [
      senderKey(ask.accountId, ask.address),
      { ask, answer: answers[index]?.data },
    ]),
  );
  const histories = new Map(
    mails.flatMap((mail): [string, SenderHistory][] => {
      const address = known && unknownSender(mail, known);
      const found = address ? answered.get(senderKey(mail.accountId, address)) : undefined;
      if (!found?.answer) return [];
      const { ask, answer } = found;
      return [
        [
          pickKey(mail.accountId, mail.id),
          {
            firstContact: !answer.earlier && ask.emailId === mail.id,
            earlierSpam: hadSpamBefore(mail, { junkId: ask.junkId, since: answer.spamSince }),
          },
        ],
      ];
    }),
  );
  return (key) => histories.get(key) ?? NO_HISTORY;
};

/** Die Mails der Liste, je mit ihrem Konto. */
export const useListSenderHistories = (mails: [string, Parameters<typeof listedMail>[1]][]) =>
  useSenderHistories(mails.map(([accountId, email]) => listedMail(accountId, email)));

/** Die offene Mail. */
export const useSenderHistory = (accountId: string, mail: Omit<SenderMail, "accountId">) =>
  useSenderHistories([{ ...mail, accountId }])(pickKey(accountId, mail.id));
