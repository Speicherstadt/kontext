/** "Mail verwerfen?" before "Verwerfen" throws something away: what was written, or a kept draft. */
import { useRef } from "react";
import { useConfirm } from "@/components/ui/confirm";
import type { ComposeMode } from "@/lib/compose";
import { m } from "@/paraglide/messages";
import type { ComposerState } from "./composer-state";

/** What the person writes; not the sender, which may change on its own (use-sender-after-move.ts). */
const contentOf = ({ changes, to, cc, bcc, subject, attachments }: ComposerState) =>
  JSON.stringify([changes, to, cc, bcc, subject, attachments.length]);

/** Asks if something would be lost; true if the mail may go. */
export const useDiscardQuestion = (
  state: ComposerState,
  mode: ComposeMode,
  isEmpty: () => boolean,
) => {
  const confirm = useConfirm();
  // The content as the form was filled (composer-fill.ts); what was typed before is in it already.
  const filled = useRef<string | null>(null);
  const typedBefore = useRef(false);
  if (state.initialized.current) filled.current ??= contentOf(state);
  else typedBefore.current = !isEmpty();
  return async (): Promise<boolean> => {
    const written = typedBefore.current || (filled.current ?? "") !== contentOf(state);
    // A draft was written earlier, also when it is opened and left as it is.
    if (mode !== "draft" && (!written || isEmpty())) return true;
    return confirm({
      title: m.mail_discard_question(),
      text: m.mail_discard_hint(),
      action: m.mail_discard(),
      destructive: true,
    });
  };
};
