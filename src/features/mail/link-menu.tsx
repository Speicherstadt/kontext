/**
 * The menu on a right-click on a link in a mail, or on the context-menu key and Shift+F10 on a
 * focused one: the same for every web link, suspicious or not. On top, not to pick, the domain as
 * the status line shows it; then "Open link", which before a suspicious link asks first as a click
 * does, and "Copy link", the real target rather than the text the mail shows. Shift keeps the
 * browser's own menu and a finger's long press the system's (context-menu.tsx).
 */
import { AlertTriangle } from "lucide-react";
import { MenuAt, type MenuPlace } from "@/components/ui/context-menu";
import { MenuItem, MenuLabel, MenuSeparator } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import type { LinkTarget } from "@/lib/link-check";
import { m } from "@/paraglide/messages";
import { openLink, type Pending } from "./link-guard";

/** The link the menu is open for, and where. */
export type LinkMenuState = {
  place: MenuPlace;
  /** Gets the focus back when the menu closes. */
  link: HTMLOrSVGElement;
  href: string;
  target: LinkTarget;
};

const useCopyLink = () => {
  const toast = useToast();
  return (href: string) =>
    // Without a secure context there is no clipboard; that throws inside the chain, too.
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(href))
      .then(() => toast.show(m.mail_link_copied()))
      .catch((error: Error) => toast.show(m.common_error({ message: error.message }), "error"));
};

/** The domain as in the status line (link-guard.tsx): a long one keeps its end. */
const Domain = ({ target }: { target: LinkTarget }) => (
  <span className="flex max-w-72 items-center font-mono">
    {target.warning ? <AlertTriangle size={12} className="mr-1 shrink-0 text-danger" /> : null}
    <span
      dir="rtl"
      className={`min-w-0 truncate font-semibold ${target.warning ? "text-danger" : "text-fg"}`}
    >
      <bdi dir="ltr">{target.host}</bdi>
    </span>
  </span>
);

export const LinkMenu = ({
  state,
  onAsk,
  onClose,
}: {
  state: LinkMenuState | null;
  /** Asks before a suspicious link, with the dialog a click on it brings. */
  onAsk: (pending: Pending) => void;
  onClose: () => void;
}) => {
  const copy = useCopyLink();
  const items = state ? (
    <>
      <MenuLabel>
        <Domain target={state.target} />
      </MenuLabel>
      <MenuSeparator />
      <MenuItem
        onSelect={() =>
          state.target.warning
            ? onAsk({ href: state.href, target: state.target })
            : openLink(state.href)
        }
      >
        {m.mail_link_menu_open()}
      </MenuItem>
      <MenuItem onSelect={() => copy(state.href)}>{m.mail_link_menu_copy()}</MenuItem>
    </>
  ) : null;
  return (
    <MenuAt
      place={state?.place ?? null}
      label={state ? m.mail_link_menu({ host: state.target.host }) : ""}
      menu={items}
      owner={state?.link ?? null}
      onClose={onClose}
    />
  );
};
