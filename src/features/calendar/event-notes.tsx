/**
 * The notes of an event, in the details and on the answer page (rsvp-page.tsx). Notes in HTML
 * (Outlook, Teams, Google's in text) are shown like a mail, in a sandboxed frame without scripts,
 * fitted to their content (use-fitted-frame.ts); so are plain notes with links written as
 * `Text<URL>` (a Teams invitation that came by mail). Other plain notes are text whose web
 * addresses are links, guarded like those in the frame.
 */
import { useMemo, useRef } from "react";
import { LinkDialog } from "@/components/link-dialog";
import { useLinkGuard } from "@/components/link-guard";
import { LinkMenu } from "@/components/link-menu";
import { LinkStatus } from "@/components/link-status";
import { useTheme } from "@/components/theme/use-theme";
import { useFittedFrame } from "@/components/use-fitted-frame";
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

/** Statuszeile, Rückfrage und Menü für die Links der Notizen. */
const GuardParts = ({ links }: { links: ReturnType<typeof useLinkGuard> }) => (
  <>
    <LinkStatus hovered={links.hovered} />
    <LinkDialog pending={links.pending} onClose={links.close} />
    <LinkMenu state={links.menu} onAsk={links.ask} onClose={links.closeMenu} />
  </>
);

/**
 * Links in the notes are guarded as in a mail (link-guard.tsx): the target shows in the status
 * line, and one whose text shows another address than it leads to asks before it opens. A Teams
 * link is what a phishing invitation would fake. Needs no sign-in, so the answer page has it too.
 */
const HtmlNotes = ({ html }: { html: string }) => {
  const dark = useTheme().theme === "dark";
  const [frame, height] = useFittedFrame(80);
  const document = useMemo(() => notesDocument(html, dark), [html, dark]);
  const links = useLinkGuard(frame, document, dark);
  return (
    <>
      <iframe
        ref={frame}
        title={m.calendar_event_notes()}
        // allow-same-origin only lets the page measure the frame; without allow-scripts nothing runs.
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        srcDoc={document}
        className="w-full border-0 bg-transparent"
        style={{ height }}
      />
      <GuardParts links={links} />
    </>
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
      <GuardParts links={links} />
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
