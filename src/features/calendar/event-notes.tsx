/**
 * The notes of an event, in the details and on the answer page (rsvp-page.tsx). Notes in HTML
 * (Outlook, Teams) are shown like a mail, in a sandboxed frame without scripts, fitted to their
 * content (use-fitted-frame.ts); plain notes as text whose web addresses are links.
 */
import { useMemo } from "react";
import { useTheme } from "@/components/theme/use-theme";
import { useFittedFrame } from "@/components/use-fitted-frame";
import { cn } from "@/lib/cn";
import { isHtmlDescription, type Notes, notesDocument } from "@/lib/event-description";
import { linkParts } from "@/lib/html";
import { m } from "@/paraglide/messages";

const HtmlNotes = ({ html }: { html: string }) => {
  const dark = useTheme().theme === "dark";
  const [frame, height] = useFittedFrame(80);
  const document = useMemo(() => notesDocument(html, dark), [html, dark]);
  return (
    <iframe
      ref={frame}
      title={m.calendar_event_notes()}
      // allow-same-origin only lets the page measure the frame; without allow-scripts nothing runs.
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      srcDoc={document}
      className="w-full border-0 bg-transparent"
      style={{ height }}
    />
  );
};

const TextNotes = ({ text, className }: { text: string; className?: string }) => (
  <p className={cn("m-0 whitespace-pre-line break-words", className)}>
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
);

export const EventNotes = ({ event, className }: { event: Notes; className?: string }) => {
  if (!event.description) return null;
  return isHtmlDescription(event) ? (
    <HtmlNotes html={event.description} />
  ) : (
    <TextNotes text={event.description} className={className} />
  );
};
