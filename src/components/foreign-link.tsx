/**
 * Ein Link von außen, den die App selbst in die Seite zeichnet: in einer Chat-Nachricht, zu einer
 * Videobesprechung. Er wird geprüft wie die Links einer Mail (link-guard.tsx): `ForeignLink`
 * markiert sich, wenn er auffällig ist, und ein `ForeignLinkGuard` je Liste oder Ansicht zeigt das
 * Ziel, fragt nach und hat das Menü. Braucht weder Anmeldung noch Konto.
 */
import { type ComponentProps, type RefObject, useMemo } from "react";
import { cn } from "@/lib/cn";
import { LINK_WARNING } from "@/lib/link-check";
import { linkLabel } from "@/lib/link-order";
import { useForeignLinkGuard, warningText } from "./link-guard";
import { checkLink, FOREIGN_LINK } from "./link-target";
import { LinkGuardParts } from "./mail-frame";

type Props = Omit<ComponentProps<"a">, "href" | "children"> & {
  href: string;
  /** Der ganze Text des Links: Nennt er eine andere Adresse als `href`, ist der Link auffällig. */
  children: string;
};

export const ForeignLink = ({ href, children, className, ...props }: Props) => {
  // Eine Liste zeichnet ihre Nachrichten oft neu, der Link bleibt dabei meist derselbe.
  const target = useMemo(() => checkLink(href, children), [href, children]);
  const warning = target?.warning
    ? { [LINK_WARNING]: "", "aria-description": warningText(target) }
    : {};
  const { label, address } = linkLabel(children);
  return (
    <a
      {...props}
      {...warning}
      {...{ [FOREIGN_LINK]: "" }}
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      // Was im Text davor steht, ordnet den Link nicht um (UAX #9). Eine Adresse läuft von links nach
      // rechts, sonst gibt der erste Buchstabe die Richtung vor. Ein PDI im Text beendete das Isolat,
      // einen eigenen Block nicht.
      style={{
        ...(address ? { direction: "ltr", unicodeBidi: "isolate" } : { unicodeBidi: "plaintext" }),
        ...(label.includes("\u2069") ? { display: "inline-block" } : {}),
      }}
      className={cn(
        className,
        // Wie in einer Mail (`linkWarningStyle` in lib/html.ts).
        target?.warning &&
          "underline decoration-danger decoration-dashed underline-offset-2 [-webkit-touch-callout:none]",
      )}
    >
      {label}
    </a>
  );
};

/**
 * Beobachtet die `ForeignLink` in `root`, auch neue. Ein eigenes Element, damit das Ziel unter dem
 * Zeiger nur dieses neu zeichnet, nicht die Liste.
 */
export const ForeignLinkGuard = ({ root }: { root: RefObject<HTMLElement | null> }) => (
  <LinkGuardParts links={useForeignLinkGuard(root)} />
);
