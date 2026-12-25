/**
 * Die Schalter der Mail in der Leiste unter dem Text: „Vertraulich senden“ und „Unterschreiben“
 * stehen in der Zeile, die seltenen (Lesebestätigung, Zustellbestätigung, Erinnerung) im Menü
 * „Weitere Aktionen“. Wo es schmal ist, stehen dort alle, dazu „Als Entwurf speichern“.
 */
import {
  AlarmClock,
  LockKeyhole,
  LockKeyholeOpen,
  MailCheck,
  MoreHorizontal,
  PackageCheck,
  Save,
  Signature,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuRoot,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";
import { defaultFollowUp } from "./follow-up-select";

const ON = "bg-accent/10 text-accent-ink hover:bg-accent/15";
const WARN = "bg-warn/10 text-warn hover:bg-warn/15";

/**
 * Ab welcher Breite ein Knopf neben dem Symbol seinen Namen trägt: wo mit „Als Entwurf speichern“
 * und dem Knopf aus Dokumente noch alles in eine Zeile passt. Ausgeschrieben, weil Tailwind ganze
 * Namen sucht.
 */
export const NAMED = {
  plain:
    "@[42.5rem]:w-auto pointer-coarse:@[42.5rem]:w-auto @[42.5rem]:px-2.5 @[42.5rem]:[&>span]:inline",
  /** Mit „Unterschreiben“, einem Knopf mehr. */
  signable:
    "@[45.5rem]:w-auto pointer-coarse:@[45.5rem]:w-auto @[45.5rem]:px-2.5 @[45.5rem]:[&>span]:inline",
};

export type SwitchProps = {
  receipt: boolean;
  onReceipt: (on: boolean) => void;
  /** Einen Zustellbericht vom Server des Empfängers anfordern (DSN). */
  delivery: boolean;
  onDelivery: (on: boolean) => void;
  /** „Erinnern, wenn keine Antwort kommt“: wann, oder null. */
  followUp: Date | null;
  onFollowUp: (at: Date | null) => void;
  encrypt: boolean;
  onEncrypt: (on: boolean) => void;
  /** Warum sich gerade nicht verschlüsseln lässt, oder null. */
  encryptBlocked: string | null;
  /** Nur unterschrieben, nicht verschlüsselt; womit (null: kein Schlüssel für diese Adresse). */
  sign: boolean;
  onSign: (on: boolean) => void;
  signWith: "smime" | "pgp" | null;
};

type Toggle = {
  label: string;
  /** Der Tooltip, wo der Name allein nicht sagt, was der Schalter tut. */
  hint?: string;
  /** Dasselbe im Menü, als Zeile unter dem Namen. */
  explain?: string;
  icon: ReactNode;
  on: boolean;
  onChange: (on: boolean) => void;
  /** Das Aussehen, solange er an ist. */
  onClass: string;
  /** Steht in der Zeile, wo sie breit genug ist, sonst wie die übrigen im Menü. */
  inRow?: boolean;
  /** Der kurze Name neben dem Symbol, wo Platz ist. */
  short?: string;
};

/** Die Schalter, die gerade gelten, in der Reihenfolge, in der sie stehen. */
export const togglesOf = (p: SwitchProps): Toggle[] => [
  {
    label: m.mail_receipt_request(),
    icon: <MailCheck size={16} />,
    on: p.receipt,
    onChange: p.onReceipt,
    onClass: ON,
  },
  {
    label: m.mail_dsn_request(),
    icon: <PackageCheck size={16} />,
    on: p.delivery,
    onChange: p.onDelivery,
    onClass: ON,
  },
  {
    label: m.mail_follow_up(),
    explain: m.mail_follow_up_hint(),
    icon: <AlarmClock size={16} />,
    on: p.followUp !== null,
    onChange: (on) => p.onFollowUp(on ? defaultFollowUp(new Date()) : null),
    onClass: ON,
  },
  {
    label: m.pgp_send_toggle(),
    hint: m.pgp_send_toggle_hint(),
    icon: p.encrypt ? <LockKeyhole size={16} /> : <LockKeyholeOpen size={16} />,
    on: p.encrypt,
    onChange: p.onEncrypt,
    onClass: p.encryptBlocked ? WARN : ON,
    inRow: true,
    short: m.pgp_send_short(),
  },
  ...(!p.encrypt && p.signWith
    ? [
        {
          label: m.sign_toggle(),
          icon: <Signature size={16} />,
          on: p.sign,
          onChange: p.onSign,
          onClass: ON,
          inRow: true,
        },
      ]
    : []),
];

export const SwitchButtons = ({ toggles, named }: { toggles: Toggle[]; named: string }) =>
  toggles
    .filter((toggle) => toggle.inRow)
    .map((toggle) => (
      <Button
        key={toggle.label}
        variant="ghost"
        size="icon"
        aria-label={toggle.label}
        title={toggle.hint ?? toggle.label}
        tooltipSide="top"
        aria-pressed={toggle.on}
        onClick={() => toggle.onChange(!toggle.on)}
        className={cn(
          "hidden text-[13px] @[35rem]:inline-flex",
          toggle.short && named,
          toggle.on && toggle.onClass,
        )}
      >
        {toggle.icon}
        {toggle.short ? <span className="hidden">{toggle.short}</span> : null}
      </Button>
    ));

const visible = (element: HTMLElement | null) => Boolean(element?.offsetParent);

/** Setzt den Fokus auf das „…“, das in dieser Breite zu sehen ist. */
export const focusMore = (bar: Element | null | undefined) =>
  [...(bar?.querySelectorAll<HTMLElement>("[data-more]") ?? [])].find(visible)?.focus();

/** Der Knopf des Menüs trägt Farbe und Punkt, wenn ein Schalter darin an ist, und nennt ihn im Namen. */
const MoreMenu = ({
  toggles,
  className,
  children,
}: {
  toggles: Toggle[];
  className: string;
  children?: ReactNode;
}) => {
  // Eine Warnung (Verschlüsseln geht nicht) geht vor.
  const active =
    toggles.find((toggle) => toggle.on && toggle.onClass === WARN) ??
    toggles.find((toggle) => toggle.on);
  const names = toggles.filter((toggle) => toggle.on).map((toggle) => toggle.label);
  const label = names.length
    ? m.mail_more_on({ more: m.mail_more(), names: names.join(", ") })
    : m.mail_more();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // Ohne seinen Knopf hinge das Menü am Fensterrand: Eine andere Breite blendet den anderen ein.
  useEffect(() => {
    if (!open) return;
    const close = () => visible(trigger.current) || setOpen(false);
    window.addEventListener("resize", close);
    return () => window.removeEventListener("resize", close);
  }, [open]);
  return (
    <MenuRoot open={open} onOpenChange={setOpen}>
      <MenuTrigger asChild>
        <Button
          ref={trigger}
          data-more=""
          variant="ghost"
          size="icon"
          aria-label={label}
          title={m.mail_more()}
          tooltipSide="top"
          className={cn(className, active?.onClass)}
        >
          <span className="relative">
            <MoreHorizontal size={16} />
            {active ? (
              <span className="absolute -top-1 -right-1 size-1.5 rounded-full bg-current forced-colors:bg-[CanvasText]" />
            ) : null}
          </span>
        </Button>
      </MenuTrigger>
      <MenuContent
        side="top"
        align="start"
        collisionPadding={8}
        onCloseAutoFocus={(event) => {
          if (visible(trigger.current)) return;
          event.preventDefault();
          focusMore(trigger.current?.closest("fieldset"));
        }}
      >
        {toggles.map((toggle) => (
          <MenuCheckboxItem
            key={toggle.label}
            checked={toggle.on}
            className={toggle.explain && "h-auto py-2"}
            onCheckedChange={(on) => toggle.onChange(on === true)}
          >
            {toggle.icon}
            <span className="flex flex-col">
              {toggle.label}
              {toggle.explain ? (
                <span className="max-w-60 whitespace-normal text-[12px] text-muted">
                  {toggle.explain}
                </span>
              ) : null}
            </span>
          </MenuCheckboxItem>
        ))}
        {children}
      </MenuContent>
    </MenuRoot>
  );
};

/**
 * Zwei Menüs, eines je Breite: Der Inhalt hängt in einem Portal außerhalb der Leiste, deren Breite
 * dort nicht mehr gilt.
 */
export const MoreMenus = ({
  toggles,
  onSaveDraft,
}: {
  toggles: Toggle[];
  /** null, wo es keinen Entwurf gibt („Vertraulich senden“). */
  onSaveDraft: (() => void) | null;
}) => (
  <>
    <MoreMenu toggles={toggles} className="@[35rem]:hidden">
      {onSaveDraft ? (
        <>
          <MenuSeparator />
          <MenuItem onSelect={onSaveDraft}>
            <Save size={16} /> {m.mail_save_draft()}
          </MenuItem>
        </>
      ) : null}
    </MoreMenu>
    <MoreMenu
      toggles={toggles.filter((toggle) => !toggle.inRow)}
      className="hidden @[35rem]:inline-flex"
    />
  </>
);
