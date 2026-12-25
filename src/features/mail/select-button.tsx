import { ListChecks } from "lucide-react";
import { m } from "@/paraglide/messages";

/**
 * Starts picking where no mouse can hover the pictures: a word on phones, an icon on tablets, whose
 * narrow column has no room for the word.
 */
export const SelectButton = ({ onStart }: { onStart: () => void }) => (
  <button
    type="button"
    aria-label={m.mail_select_mode()}
    onClick={onStart}
    className="tap-area hidden h-9 shrink-0 items-center justify-center self-center text-[14px] font-medium text-accent max-md:flex pointer-coarse:flex md:-mr-1.5 md:w-7"
  >
    <span className="md:hidden">{m.mail_select_mode()}</span>
    <ListChecks size={16} aria-hidden="true" className="max-md:hidden" />
  </button>
);
