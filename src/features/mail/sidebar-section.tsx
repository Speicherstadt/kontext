/**
 * Ein Abschnitt der linken Spalte, der sich an seiner Kopfzeile auf- und zuklappen lässt: das
 * eigene Postfach, seine eigenen Ordner, „Postfächer“ und darin jedes andere Postfach. Wie die
 * Ordnerbereiche von Outlook und Thunderbird und Bulwarks Seitenleiste
 * (bulwarkmail/webmail, components/layout/sidebar/section-header.tsx). Ob ein Abschnitt offen ist,
 * bleibt pro Gerät gespeichert.
 */
import { ChevronDown, ChevronRight } from "lucide-react";
import { type ReactNode, useId } from "react";
import { storedSet } from "@/components/stored-set";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";

/**
 * Die Abschnitte, die jemand anders gestellt hat, als sie anfangen. Gespeichert wird die
 * Abweichung, nicht der Zustand: So bleibt ein Abschnitt ohne Eintrag in seinem Startzustand, und
 * eine Menge reicht für Abschnitte, die offen, und solche, die zu anfangen.
 */
const toggled = storedSet("kontext.mail.sidebar.toggled");

/** Offen, wenn er offen anfängt und nicht umgestellt ist, oder zu anfängt und umgestellt ist. */
export const isOpen = (id: string, startsOpen: boolean, toggledIds: ReadonlySet<string>) =>
  startsOpen !== toggledIds.has(id);

/** Der Pfeil, der einen Abschnitt oder einen Ordner mit Unterordnern auf- und zuklappt. */
export const FoldButton = ({
  open,
  label,
  onClick,
  className,
}: {
  open: boolean;
  label: string;
  onClick: () => void;
  className?: string;
}) => (
  <button
    type="button"
    aria-expanded={open}
    aria-label={label}
    onClick={onClick}
    className={cn(
      "flex size-7 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover",
      className,
    )}
  >
    <Chevron open={open} />
  </button>
);

const Chevron = ({ open }: { open: boolean }) =>
  open ? <ChevronDown size={14} /> : <ChevronRight size={14} />;

type Props = {
  /** Schlüssel für den gespeicherten Zustand, eindeutig in der Spalte. */
  id: string;
  label: string;
  startsOpen: boolean;
  /** Der offene Ordner liegt darin: Zugeklappt ist dann die Kopfzeile markiert. */
  holdsOpenFolder: boolean;
  /** Ein Hinweis an der Überschrift, etwa die Adressen des eigenen Postfachs. */
  hint?: ReactNode;
  /** Zugeklappt am Ende der Überschrift, etwa die Ungelesenen, damit sie im Blick bleiben. */
  folded?: ReactNode;
  /** Neben der Überschrift, etwa „+“ für einen neuen Ordner. */
  actions?: ReactNode;
  /**
   * Statt der Überschrift eine eigene Zeile (der Posteingang eines anderen Postfachs). Sie markiert
   * sich selbst; `marked` sagt, ob sie es zugeklappt muss. Der Pfeil liegt über ihrer Symbolspalte.
   */
  row?: (marked: boolean) => ReactNode;
  /**
   * Name des Pfeils oder der Überschrift, wenn er nicht wie die Überschrift heißen darf: neben einer
   * eigenen Zeile nicht wie ihr Link, am eigenen Postfach nicht wie das Konto-Menü der App-Leiste.
   */
  foldLabel?: string;
  /**
   * Der Kopf ist ein Postfach, kein Gruppenkopf: so groß wie die Zeilen und halbfett, wie ein Konto
   * in Outlook oder Thunderbird; „Eigene Ordner“ und „Postfächer“ bleiben klein und grau.
   */
  mailbox?: boolean;
  children: ReactNode;
};

export const SidebarSection = ({
  id,
  label,
  startsOpen,
  holdsOpenFolder,
  hint,
  folded,
  actions,
  row,
  foldLabel,
  mailbox = false,
  children,
}: Props) => {
  const open = isOpen(id, startsOpen, toggled.useSet());
  const toggle = () => toggled.set(id, open === startsOpen);
  const marked = !open && holdsOpenFolder;
  const nameId = useId();
  const foldedId = useId();
  return (
    <div className="flex flex-col gap-px">
      {row ? (
        <div className="relative">
          {/* Über der Symbolspalte der Zeile, damit der Adresse rechts nichts Platz nimmt; im DOM
              vorn, damit die Tab-Reihenfolge der sichtbaren folgt. */}
          <FoldButton
            open={open}
            label={foldLabel ?? label}
            onClick={toggle}
            className="absolute top-0.5 left-1 z-10 pointer-coarse:top-0 pointer-coarse:size-8"
          />
          {row(marked)}
        </div>
      ) : (
        <div className="flex items-center">
          {foldLabel ? (
            <span id={nameId} hidden>
              {foldLabel}
            </span>
          ) : null}
          <Tooltip label={hint} side="right">
            <button
              type="button"
              aria-expanded={open}
              aria-current={marked ? "true" : undefined}
              // Ein eigener Name ersetzt die Überschrift; zugeklappt bleibt dahinter, was dort wartet.
              // Nicht aria-describedby: Das setzt der Tooltip für seinen Hinweis.
              aria-labelledby={foldLabel ? `${nameId} ${foldedId}` : undefined}
              onClick={toggle}
              className={cn(
                "flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-2.5 text-left hover:bg-hover",
                mailbox ? "h-8 text-[14px] font-semibold" : "h-7 text-[12px] font-medium",
                marked ? "bg-subtle text-fg" : mailbox ? "text-fg" : "text-muted",
              )}
            >
              {/* In der Symbolspalte der Zeilen darunter. */}
              <span className="flex size-4 shrink-0 items-center justify-center">
                <Chevron open={open} />
              </span>
              <span className="truncate">{label}</span>
              {open ? null : (
                <span id={foldedId} className="ml-auto">
                  {folded}
                </span>
              )}
            </button>
          </Tooltip>
          {actions}
        </div>
      )}
      {open ? children : null}
    </div>
  );
};
