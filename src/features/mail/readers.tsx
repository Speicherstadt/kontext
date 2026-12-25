/**
 * Wer eine Mail eines gemeinsamen Postfachs gerade auch offen hat oder beantwortet
 * (mail-core/mail-readers.ts): über der Mail und der Antwort als Satz, in der Liste als Symbol.
 */
import { Eye, PenLine } from "lucide-react";
import { useSyncExternalStore } from "react";
import { usePersonalAccountId } from "@/account/queries";
import { Tooltip } from "@/components/ui/tooltip";
import type { EmailSummary } from "@/jmap/types";
import { cn } from "@/lib/cn";
import { LOCALE } from "@/lib/locale";
import type { MailReader, ReadingState } from "@/lib/mail-readers";
import { mailReaders, type Others, othersAt, useReportReading } from "@/mail-core/mail-readers";
import { m } from "@/paraglide/messages";
import { usePeople } from "./assignment";
import { useMailAccounts } from "./queries";

type Mail = Pick<EmailSummary, "id" | "threadId">;

const NOBODY: readonly MailReader[] = [];
const list = new Intl.ListFormat(LOCALE, { type: "conjunction" });

const useReadersIn = (accountId: string) =>
  useSyncExternalStore(
    mailReaders.subscribe,
    () => mailReaders.get()[accountId]?.readers ?? NOBODY,
  );

/** Die anderen an der Mail oder, mit `grouped`, an ihrer Unterhaltung. */
export const useOthers = (accountId: string, email: Mail, grouped: boolean): Others =>
  othersAt(useReadersIn(accountId), usePersonalAccountId(), {
    emailId: email.id,
    threadId: grouped ? email.threadId : undefined,
  });

/** „Anna Weber antwortet gerade“ */
const replyingText = (names: string[]) =>
  names.length === 1
    ? m.mail_replying_one({ name: names[0]! })
    : m.mail_replying_many({ names: list.format(names) });

const readingText = (names: string[]) =>
  names.length === 1
    ? m.mail_readers_one({ name: names[0]! })
    : m.mail_readers_many({ names: list.format(names) });

/** Die Sätze zu den anderen; wer (noch) keinen Namen hat, fehlt darin. */
export const useOthersText = () => {
  const { nameOf } = usePeople();
  return ({ replying, reading }: Others) => {
    const named = (ids: string[]) => ids.map(nameOf).filter(Boolean);
    const [writers, readers] = [named(replying), named(reading)];
    return {
      replying: writers.length ? replyingText(writers) : "",
      reading: readers.length ? readingText(readers) : "",
    };
  };
};

/** Meldet die offene Mail, wenn sie in einem gemeinsamen Postfach liegt. */
export const useReading = (
  accountId: string,
  email: Mail | null | undefined,
  state: ReadingState,
) => {
  const shared = useMailAccounts().some(({ id, kind }) => id === accountId && kind === "shared");
  useReportReading(
    shared && email ? { accountId, emailId: email.id, threadId: email.threadId, state } : null,
  );
};

const NOTE = "flex max-w-full min-w-0 items-center gap-1.5 rounded-md px-2 py-1 text-[12px]";

/**
 * Über der offenen Mail und der Antwort; erscheint und geht, während man liest. Der Statusbereich
 * steht immer da, auch leer: Einen, der erst mit seinem Text kommt, lesen Screenreader oft nicht vor.
 * Leer ist er `sr-only`, damit er keinen Abstand macht.
 */
export const ReadersNote = ({ accountId, email }: { accountId: string; email: Mail }) => {
  const { replying, reading } = useOthersText()(useOthers(accountId, email, true));
  return (
    <div
      role="status"
      aria-label={m.mail_readers_label()}
      className={replying || reading ? "flex max-w-full min-w-0 flex-wrap gap-1.5" : "sr-only"}
    >
      {replying ? (
        <span className={cn(NOTE, "bg-warn/10 font-medium text-warn")}>
          <PenLine size={14} aria-hidden="true" className="shrink-0" />
          <span className="truncate">{replying}</span>
        </span>
      ) : null}
      {reading ? (
        <span className={cn(NOTE, "bg-subtle text-muted")}>
          <Eye size={14} aria-hidden="true" className="shrink-0" />
          <span className="truncate">{reading}</span>
        </span>
      ) : null}
    </div>
  );
};

/** In der Zeile der Liste nur ein Symbol; wer es ist, sagen Hinweis und Screenreader. */
export const ReadersMark = ({
  accountId,
  email,
  grouped,
}: {
  accountId: string;
  email: Mail;
  grouped: boolean;
}) => {
  const { replying, reading } = useOthersText()(useOthers(accountId, email, grouped));
  const label = [replying, reading].filter(Boolean).join(" · ");
  if (!label) return null;
  const Icon = replying ? PenLine : Eye;
  return (
    <Tooltip label={label}>
      <span className={cn("inline-flex h-[18px] shrink-0 items-center", replying && "text-warn")}>
        <Icon size={12} aria-hidden="true" />
        <span className="sr-only">{label}</span>
      </span>
    </Tooltip>
  );
};
