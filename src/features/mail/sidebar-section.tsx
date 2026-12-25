/**
 * Ein Abschnitt der linken Spalte, der sich an seiner Kopfzeile auf- und zuklappen lässt: jedes
 * Postfach und „Postfächer“ mit den anderen. Ordner mit Unterordnern klappen mit demselben
 * gespeicherten Zustand auf (mail-sidebar-nav.tsx). Wie die
 * Ordnerbereiche von Outlook und Thunderbird und Bulwarks Seitenleiste
 * (bulwarkmail/webmail, components/layout/sidebar/section-header.tsx). Ob ein Abschnitt offen ist,
 * bleibt pro Gerät gespeichert.
 */
import { ChevronDown, ChevronRight } from "lucide-react";
import { type ComponentProps, type ReactNode, useId } from "react";
import { storedSet } from "@/components/stored-set";
import { ContextMenu } from "@/components/ui/context-menu";
import { Tooltip } from "@/components/ui/tooltip";
import { useMediaQuery } from "@/components/use-media-query";
import { cn } from "@/lib/cn";
import { type Reorder, ReorderItems } from "./reorder";
import { useSpringOpen } from "./use-spring-open";

/**
 * Die Abschnitte und Ordner, die jemand anders gestellt hat, als sie anfangen. Gespeichert wird die
 * Abweichung, nicht der Zustand: So bleibt ein Abschnitt ohne Eintrag in seinem Startzustand, und
 * eine Menge reicht für Abschnitte, die offen, und solche, die zu anfangen.
 */
const toggled = storedSet("kontext.mail.sidebar.toggled");

/** Offen, wenn er offen anfängt und nicht umgestellt ist, oder zu anfängt und umgestellt ist. */
export const isOpen = (id: string, startsOpen: boolean, toggledIds: ReadonlySet<string>) =>
  startsOpen !== toggledIds.has(id);

/** Klappt auf oder zu, etwa auf, wenn ein Ordner hineingezogen wird. */
export const setOpen = (id: string, startsOpen: boolean, open: boolean) =>
  toggled.set(id, open !== startsOpen);

/** Ob `id` offen ist, und der Klick, der das umstellt. */
export const useFold = (id: string, startsOpen: boolean) => {
  const open = isOpen(id, startsOpen, toggled.useSet());
  return [open, () => setOpen(id, startsOpen, !open)] as const;
};

/** Der Pfeil, der einen Abschnitt oder einen Ordner mit Unterordnern auf- und zuklappt. */
export const FoldButton = ({
  open,
  label,
  className,
  ...button
}: ComponentProps<"button"> & {
  open: boolean;
  label: string;
}) => (
  <button
    {...button}
    type="button"
    aria-expanded={open}
    aria-label={label}
    className={cn(
      "tap-area flex size-7 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover",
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
  /** Am Ende der Überschrift, offen wie zu, etwa die Ungelesenen im Posteingang eines Postfachs. */
  count?: ReactNode;
  /** Nur zugeklappt am Ende der Überschrift, etwa die Ungelesenen aller Postfächer darunter. */
  folded?: ReactNode;
  /**
   * Neben der Überschrift, etwa „+“ für einen neuen Ordner. Die Kopfzeile ist die Gruppe
   * `group/section`, damit es erst beim Überfahren erscheinen kann.
   */
  actions?: ReactNode;
  /**
   * Name der Überschrift, wenn sie nicht wie ihr Text heißen darf: am eigenen Postfach nicht wie
   * das Konto-Menü der App-Leiste, an jedem Postfach gleich „Ordner von …“.
   */
  foldLabel?: string;
  /**
   * Der Kopf ist ein Postfach, kein Gruppenkopf: so groß wie die Zeilen und in fg, wie ein Konto in
   * Outlook oder Thunderbird; „Postfächer“ bleibt klein und grau. Das eigene ist etwas kräftiger.
   */
  mailbox?: "own" | "other";
  /** Umsortieren an der Kopfzeile: ziehen und dasselbe Menü per Rechtsklick wie in `actions`. */
  reorder?: Reorder & { menuLabel: string };
  children: ReactNode;
};

export const SidebarSection = ({
  id,
  label,
  startsOpen,
  holdsOpenFolder,
  hint,
  count,
  folded,
  actions,
  foldLabel,
  mailbox,
  reorder,
  children,
}: Props) => {
  const [open, toggle] = useFold(id, startsOpen);
  const spring = useSpringOpen(open ? undefined : () => setOpen(id, startsOpen, true));
  const phone = !useMediaQuery("(min-width: 768px)");
  const marked = !open && holdsOpenFolder;
  const nameId = useId();
  const countId = useId();
  return (
    <div className="flex flex-col gap-px">
      <ContextMenu
        label={reorder?.menuLabel ?? label}
        menu={reorder ? <ReorderItems {...reorder.moves} /> : null}
      >
        <div
          {...reorder?.drag.row}
          // Am Handy bleibt das Menü; ein langer Druck soll dort nichts ziehen.
          draggable={reorder && !phone ? true : undefined}
          className="group/section flex items-center"
        >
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
              // Ein eigener Name ersetzt die Überschrift; dahinter bleibt, was dort wartet.
              // Nicht aria-describedby: Das setzt der Tooltip für seinen Hinweis.
              aria-labelledby={foldLabel ? `${nameId} ${countId}` : undefined}
              onClick={toggle}
              {...spring}
              className={cn(
                "flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-2.5 text-left hover:bg-hover",
                mailbox ? "h-8 text-[14px]" : "h-7 text-[12px]",
                "pointer-coarse:h-11",
                mailbox === "own" ? "font-semibold" : "font-medium",
                marked ? "bg-subtle text-fg" : mailbox ? "text-fg" : "text-muted",
              )}
            >
              {/* In der Symbolspalte der Zeilen darunter. */}
              <span className="flex size-4 shrink-0 items-center justify-center">
                <Chevron open={open} />
              </span>
              <span className="truncate">{label}</span>
              {/* Für den Namen: „Ordner von info@… 12“ enthält so den sichtbaren Text „info@… 12“
                (WCAG 2.5.3); im Flex-Layout nimmt das Leerzeichen keinen Platz. */}{" "}
              <span id={countId} className="ml-auto font-medium">
                {count}
                {open ? null : folded}
              </span>
            </button>
          </Tooltip>
          {actions}
        </div>
      </ContextMenu>
      {open ? children : null}
    </div>
  );
};
