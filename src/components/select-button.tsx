import { ListChecks } from "lucide-react";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";

/**
 * Starts picking without a mouse, over the lists of mails and contacts: a word on phones, an icon on tablets, whose
 * narrow column has no room for the word.
 */
export const SelectButton = ({
  onStart,
  className,
}: {
  onStart: () => void;
  className?: string;
}) => (
  <button
    type="button"
    aria-label={m.mail_select_mode()}
    onClick={onStart}
    className={cn(
      "hidden h-9 shrink-0 items-center justify-center self-center text-[14px] font-medium text-accent max-md:flex pointer-coarse:flex md:relative md:-mr-1.5 md:w-7 md:before:absolute md:before:-inset-x-1 md:before:-inset-y-1 md:rounded-lg",
      className,
    )}
  >
    <span className="md:hidden">{m.mail_select_mode()}</span>
    <ListChecks size={16} aria-hidden="true" className="max-md:hidden" />
  </button>
);
