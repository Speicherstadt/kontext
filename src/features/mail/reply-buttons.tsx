/**
 * Antworten, Allen antworten, Weiterleiten unter der Mail in der Leseansicht (message-view.tsx); in der
 * Ansicht als Karten unter der Karte der neuesten Mail (conversation-view.tsx).
 */
import { Link } from "@tanstack/react-router";
import { Reply } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { EmailDetail } from "@/jmap/types";
import { cn } from "@/lib/cn";
import { type ReplyTarget, replyTarget } from "@/lib/reply-target";
import { useOwnAddresses } from "@/mail-core/own-addresses";
import { m } from "@/paraglide/messages";
import { useSenderWarnings } from "./message-details";

/**
 * „Antworten an {address}“ mit der Adresse in eigenen Teilen, denn Paraglide liefert nur Text: Der
 * Platzhalter teilt ihn. Wird es eng (Handy), kürzt zuerst der Teil vor dem @ bis auf den ersten
 * Buchstaben, dann die Domain von vorn; ihr Ende, die registrierte Domain, und das @ bleiben stehen.
 * Im DOM steht die volle Adresse, auch für Screenreader.
 */
const ReplyToAddress = ({ address }: { address: string }) => {
  const [before, after] = m.mail_reply_to_address({ address: "\u0000" }).split("\u0000");
  const at = address.lastIndexOf("@");
  // Ohne @ (kaputter Kopf) gibt es nichts zu teilen: dann die Adresse, wie sie ist.
  if (at < 0) return <span className="truncate">{before + address + after}</span>;
  return (
    <span className="flex min-w-0 whitespace-pre">
      <span className="shrink-0">{before}</span>
      <span className="min-w-[2ch] shrink-[1000] truncate">{address.slice(0, at)}</span>
      <span className="shrink-0">@</span>
      {/* rtl: Gekürzt wird links; bdi hält die Domain selbst in ihrer Reihenfolge. */}
      <span dir="rtl" className="min-w-0 truncate">
        <bdi dir="ltr">{address.slice(at + 1)}</bdi>
      </span>
      <span className="shrink-0">{after}</span>
    </span>
  );
};

/** Ohne Ziel (eigene Mail nur an Bcc) bloß „Antworten“, statt „Antworten an  …“. */
const QuickReplyLabel = ({ target }: { target: ReplyTarget }) => {
  switch (target.kind) {
    case "none":
      return m.mail_reply();
    case "name":
      return m.mail_reply_to({ name: target.name });
    case "address":
      return <ReplyToAddress address={target.address} />;
  }
};

/**
 * „Antworten an …“ nennt, wohin die Antwort geht (lib/reply-target.ts); bei einer Absender-Warnung
 * die Adresse in Warnfarbe statt des Namens. Mit Pfeil und in Schriftfarbe, damit es nicht wie ein
 * Eingabefeld aussieht: ein Klick öffnet das Fenster zum Schreiben.
 */
export const QuickReply = ({ accountId, email }: { accountId: string; email: EmailDetail }) => {
  const target = replyTarget(email, useOwnAddresses().of(accountId), useSenderWarnings(email));
  const warned = target.kind === "address";
  return (
    <Button
      asChild
      variant="outline"
      className={cn(
        "h-10 min-w-0 basis-full justify-start rounded-[10px]",
        // Unter einer Warnung die ganze Reihe, damit die Adresse ganz zu lesen ist.
        warned ? "border-danger/40 text-danger" : "sm:min-w-[200px] sm:flex-1 sm:basis-auto",
      )}
      title={m.mail_reply()}
      shortcut="reply"
    >
      <Link to="." search={(prev) => ({ ...prev, source: email.id, compose: "reply" })}>
        <Reply size={16} aria-hidden="true" className="shrink-0" />
        <QuickReplyLabel target={target} />
      </Link>
    </Button>
  );
};

/** Die drei Knöpfe; „Antworten“ nimmt die ganze Breite, wenn es eng wird. */
export const ReplyButtons = ({ accountId, email }: { accountId: string; email: EmailDetail }) => (
  <div className="flex flex-wrap gap-2">
    <QuickReply accountId={accountId} email={email} />
    <Button
      asChild
      variant="outline"
      className="h-10 flex-1 rounded-[10px] sm:flex-none"
      title={m.mail_reply_all()}
      shortcut="replyAll"
    >
      <Link to="." search={(prev) => ({ ...prev, source: email.id, compose: "replyAll" })}>
        {m.mail_reply_all()}
      </Link>
    </Button>
    <Button
      asChild
      variant="outline"
      className="h-10 flex-1 rounded-[10px] sm:flex-none"
      title={m.mail_forward()}
      shortcut="forward"
    >
      <Link to="." search={(prev) => ({ ...prev, source: email.id, compose: "forward" })}>
        {m.mail_forward()}
      </Link>
    </Button>
  </div>
);
