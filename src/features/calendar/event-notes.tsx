/**
 * Die Notizen eines Termins, in den Einzelheiten und auf der Antwortseite (rsvp-page.tsx). Notizen
 * in HTML (Outlook, Teams, bei Google als Text) stehen wie eine Mail im Sandbox-Frame ohne Skripte,
 * so hoch wie ihr Inhalt (mail-frame.tsx), ebenso Notizen als Text mit Links der Form `Text<URL>`
 * (eine Teams-Einladung, die per Mail kam). Andere Notizen als Text zeigen Webadressen als Links,
 * mit derselben Prüfung wie im Frame.
 */
import { useMemo, useRef } from "react";
import { useLinkGuard } from "@/components/link-guard";
import { LinkGuardParts, MailFrame } from "@/components/mail-frame";
import { useTheme } from "@/components/theme/use-theme";
import { cn } from "@/lib/cn";
import {
  descriptionHtml,
  isHtmlDescription,
  labelledLinksHtml,
  type Notes,
  notesDocument,
} from "@/lib/event-description";
import { linkParts } from "@/lib/html";
import { m } from "@/paraglide/messages";

/**
 * Links in the notes are guarded as in a mail (link-guard.tsx): the target shows in the status
 * line, and one whose text shows another address than it leads to asks before it opens. A Teams
 * link is what a phishing invitation would fake. Needs no sign-in, so the answer page has it too.
 */
const HtmlNotes = ({ html }: { html: string }) => {
  const dark = useTheme().theme === "dark";
  const document = useMemo(() => notesDocument(html, dark), [html, dark]);
  return (
    <MailFrame title={m.calendar_event_notes()} source={document} dark={dark} initialHeight={80} />
  );
};

/** Notizen als Text; ihre Links bewacht dieselbe Prüfung, hier in der Seite statt in einem Frame. */
const TextNotes = ({ text, className }: { text: string; className?: string }) => {
  const dark = useTheme().theme === "dark";
  const notes = useRef<HTMLParagraphElement>(null);
  const links = useLinkGuard(notes, text, dark);
  return (
    <>
      <p ref={notes} className={cn("m-0 whitespace-pre-line break-words", className)}>
        {linkParts(text).map((part, index) =>
          part.link ? (
            <a
              // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one text never move
              key={index}
              href={part.text}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent underline"
            >
              {part.text}
            </a>
          ) : (
            part.text
          ),
        )}
      </p>
      <LinkGuardParts links={links} />
    </>
  );
};

export const EventNotes = ({ event, className }: { event: Notes; className?: string }) => {
  if (!event.description) return null;
  const html = isHtmlDescription(event)
    ? descriptionHtml(event)
    : labelledLinksHtml(event.description);
  return (
    // Bleibt bei neuem Text stehen: An diesem Element misst CollapsedNotes die Höhe.
    <div>
      {html ? (
        <HtmlNotes html={html} />
      ) : (
        // Mit dem Text als Schlüssel: Die Markierung eines Links gilt nur für ihn.
        <TextNotes key={event.description} text={event.description} className={className} />
      )}
    </div>
  );
};
