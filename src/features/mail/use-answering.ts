/**
 * Eine Antwort in einem gemeinsamen Postfach (#408): meldet den anderen, dass man antwortet, und
 * fragt einmal, wenn schon jemand anderes dabei ist.
 */
import { useEffect, useRef, useState } from "react";
import { useConfirm } from "@/components/ui/confirm";
import type { EmailDetail } from "@/jmap/types";
import { m } from "@/paraglide/messages";
import { useOthers, useOthersText, useReading } from "./readers";
import type { ComposerProps } from "./use-composer";

const NO_MAIL = { id: "", threadId: "" };

/** Die Mail, auf die geantwortet wird; null bei allem anderen als einer Antwort. */
export const useAnswering = (
  { accountId, mode }: Pick<ComposerProps, "accountId" | "mode">,
  source: EmailDetail | null | undefined,
  discard: () => Promise<void>,
): EmailDetail | null => {
  const confirm = useConfirm();
  const answered = mode === "reply" || mode === "replyAll" ? (source ?? null) : null;
  const { replying } = useOthersText()(useOthers(accountId, answered ?? NO_MAIL, true));
  const [asking, setAsking] = useState(false);
  // Bis zur Entscheidung liest man nur.
  useReading(accountId, answered, asking ? "open" : "reply");
  // Der Dialog steht, während das Formular weiter füllt: Verwerfen muss dessen letzten Stand sehen.
  const latest = useRef(discard);
  latest.current = discard;
  // Nur beim Öffnen: Wer erst später dazukommt, wird selbst gefragt und steht hier nur dabei.
  const settled = useRef(false);
  // Wer das Formular mit „Zurück“ verlässt, nimmt die Frage mit.
  const form = useRef(new AbortController());
  useEffect(() => {
    form.current = new AbortController();
    return () => {
      form.current.abort();
      settled.current = false;
    };
  }, []);
  useEffect(() => {
    if (!answered || settled.current) return;
    settled.current = true;
    if (!replying) return;
    setAsking(true);
    const { signal } = form.current;
    void confirm({
      title: m.mail_replying_question({ who: replying }),
      text: m.mail_replying_hint(),
      action: m.mail_replying_action(),
      signal,
    }).then((anyway) => {
      if (signal.aborted) return;
      setAsking(false);
      if (!anyway) void latest.current();
    });
  }, [answered, replying, confirm]);
  return answered;
};
