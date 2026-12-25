/**
 * „Signatur wählen“ in der Leiste des Composers. Es erscheint erst, wenn es etwas zu wählen gibt:
 * Wer nur eine Signatur hat, sieht es nicht.
 */
import { Link } from "@tanstack/react-router";
import { Signature } from "lucide-react";
import { type ComponentProps, useRef } from "react";
import {
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRoot,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { Tooltip } from "@/components/ui/tooltip";
import type { Identity } from "@/jmap/types";
import { NO_SIGNATURE } from "@/lib/signature-book";
import type { SignatureOption, Signatures } from "@/mail-core/signature/choice";
import { m } from "@/paraglide/messages";

type Props = {
  identity: Identity | undefined;
  signatures: Signatures;
  /** Die ID der Signatur, die in der Mail steht. */
  current: (identity: Identity | undefined) => string;
  /** null für „Keine“. */
  onChoose: (option: SignatureOption | null) => void;
  /** Nach der Wahl geht es im Text weiter. */
  onClosed: () => void;
};

const Choices = ({ options, label }: { options: SignatureOption[]; label?: string }) => (
  <>
    {label && options.length ? <MenuLabel>{label}</MenuLabel> : null}
    {options.map(({ id, name }) => (
      <MenuRadioItem key={id} value={id}>
        <span className="truncate">{name}</span>
      </MenuRadioItem>
    ))}
  </>
);

/** Ein eigenes Element: Es vergleicht die Signatur in der Mail erst, wenn das Menü offen ist. */
const Current = ({
  current,
  ...props
}: Omit<ComponentProps<typeof MenuRadioGroup>, "value"> & { current: () => string }) => (
  <MenuRadioGroup value={current()} {...props} />
);

export const SignatureMenu = ({ identity, signatures, current, onChoose, onClosed }: Props) => {
  // Eingesetzt wird erst, wenn das Menü zu ist: Seine Fokusfalle nähme einer Rückfrage den Fokus.
  const chosen = useRef<{ option: SignatureOption | null } | null>(null);
  if (!identity) return null;
  const { options, newId, replyId } = signatures.of(identity);
  if (options.length < 2 && newId === replyId) return null;
  const company = options.filter(({ kind }) => kind === "company");
  const own = options.filter(({ kind }) => kind !== "company");
  const grouped = own.length > 0 && company.length > 0;
  return (
    <MenuRoot>
      <MenuTrigger asChild>
        <Tooltip label={m.mail_signature_menu()}>
          <button
            type="button"
            aria-label={m.mail_signature_menu()}
            onMouseDown={(event) => event.preventDefault()}
            className="tap-area flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg"
          >
            <Signature size={16} />
          </button>
        </Tooltip>
      </MenuTrigger>
      <MenuContent
        align="start"
        className="max-h-80 max-w-xs overflow-y-auto"
        onCloseAutoFocus={(event) => {
          const choice = chosen.current;
          if (!choice) return;
          event.preventDefault();
          chosen.current = null;
          onClosed();
          onChoose(choice.option);
        }}
      >
        <Current
          current={() => current(identity)}
          onValueChange={(id) => {
            chosen.current = { option: options.find((option) => option.id === id) ?? null };
          }}
        >
          <Choices options={own} label={grouped ? m.signatures_mine() : undefined} />
          {grouped ? <MenuSeparator /> : null}
          <Choices options={company} label={grouped ? m.signatures_company() : undefined} />
          <MenuSeparator />
          <MenuRadioItem value={NO_SIGNATURE}>{m.signatures_none()}</MenuRadioItem>
        </Current>
        <MenuSeparator />
        <MenuItem asChild>
          <Link
            to="/settings"
            search={{ section: "signature" }}
            className="text-muted no-underline"
          >
            {m.signatures_manage()}
          </Link>
        </MenuItem>
      </MenuContent>
    </MenuRoot>
  );
};
