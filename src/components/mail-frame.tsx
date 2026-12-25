/**
 * Fremdes HTML im Sandbox-Frame: ohne Skripte, so hoch wie sein Inhalt (use-fitted-frame.ts), mit
 * der Prüfung der Links (link-guard.tsx). Normale, entschlüsselte und vertrauliche Mails, die Kopie
 * einer Mail im Chat und die Notizen eines Termins zeigen ihren Inhalt hierüber, damit dieselbe
 * Prüfung gilt. Braucht weder Anmeldung noch Konto noch Router: Die Seite für Empfänger ohne Kontext
 * und die Antwortseite einer Einladung nutzen es auch.
 */
import { type RefObject, useEffect } from "react";
import { rememberCopied } from "@/lib/copied-mail";
import { isSearchKey } from "@/lib/shortcuts";
import { LinkDialog } from "./link-dialog";
import { useLinkGuard } from "./link-guard";
import { LinkMenu } from "./link-menu";
import { LinkStatus } from "./link-status";
import { onApple } from "./ui/kbd";
import { useFittedFrame } from "./use-fitted-frame";
import { useForwardedKeys } from "./use-forwarded-keys";

/** Statuszeile, Rückfrage und Menü für die Links, die `useLinkGuard` beobachtet. */
export const LinkGuardParts = ({ links }: { links: ReturnType<typeof useLinkGuard> }) => (
  <>
    <LinkStatus hovered={links.hovered} />
    <LinkDialog pending={links.pending} onClose={links.close} />
    <LinkMenu state={links.menu} onAsk={links.ask} onClose={links.closeMenu} />
  </>
);

/** Merkt sich die Bilder eines kopierten Stücks der Mail; jedes `srcDoc` bringt ein neues Dokument. */
const useCopiedPictures = (frame: RefObject<HTMLIFrameElement | null>) =>
  useEffect(() => {
    const element = frame.current;
    // Dieselbe Funktion am selben Dokument zählt nur einmal.
    const watch = () => element?.contentDocument?.addEventListener("copy", rememberCopied);
    watch();
    element?.addEventListener("load", watch);
    return () => element?.removeEventListener("load", watch);
  }, [frame]);

/**
 * Steht der Fokus in der Mail, kommt Strg+K nicht bis zur App: Sie bekommt eine Kopie. Nimmt sie die,
 * öffnet der Browser seine eigene Suche nicht.
 */
const useForwardedSearchKey = (frame: RefObject<HTMLIFrameElement | null>) =>
  useEffect(() => {
    const element = frame.current;
    const forward = (event: KeyboardEvent) => {
      if (!isSearchKey(event, onApple())) return;
      if (!document.dispatchEvent(new KeyboardEvent("keydown", event))) event.preventDefault();
    };
    const watch = () => element?.contentDocument?.addEventListener("keydown", forward);
    watch();
    element?.addEventListener("load", watch);
    return () => element?.removeEventListener("load", watch);
  }, [frame]);

export const MailFrame = ({
  title,
  source,
  dark,
  initialHeight,
}: {
  title: string;
  /** Das ganze Dokument, schon gesäubert (`mailDocument` in lib/html.ts). */
  source: string;
  dark: boolean;
  /** Die Höhe, bis der Inhalt gemessen ist. */
  initialHeight: number;
}) => {
  const [frame, height] = useFittedFrame(initialHeight);
  useForwardedKeys(frame);
  const links = useLinkGuard(frame, source, dark);
  useCopiedPictures(frame);
  useForwardedSearchKey(frame);
  return (
    <>
      <iframe
        ref={frame}
        title={title}
        // allow-same-origin: Die App misst den Frame und beobachtet seine Links; ohne
        // allow-scripts läuft darin nichts.
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        srcDoc={source}
        className="w-full border-0 bg-transparent"
        style={{ height }}
      />
      <LinkGuardParts links={links} />
    </>
  );
};
