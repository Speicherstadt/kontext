/** The small mark „Extern“ with the globe, in the colour of the hint; `title` says what it means. */
import { Globe } from "lucide-react";
import { m } from "@/paraglide/messages";

export const ExternalPill = ({ title }: { title: string }) => (
  <span
    title={title}
    className="inline-flex h-[18px] shrink-0 items-center gap-1 rounded-full bg-warn/10 px-1.5 text-[11px] font-medium text-warn-ink"
  >
    <Globe size={12} aria-hidden="true" />
    {m.mail_external()}
  </span>
);
