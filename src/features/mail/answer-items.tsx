/**
 * "Antworten", "Allen antworten", "Weiterleiten" for one mail from the list, in its right-click
 * menu (row-menu.tsx) and behind "…" of the selection bar, which is where phones get them: the
 * mail opens with its answer.
 */
import { useNavigate } from "@tanstack/react-router";
import { Forward, Reply, ReplyAll } from "lucide-react";
import { MenuItem } from "@/components/ui/menu";
import type { Picked } from "@/lib/selection";
import { m } from "@/paraglide/messages";
import type { ComposeMode } from "./message-more-menu";

export const AnswerItems = ({ mail, onDone }: { mail: Picked; onDone: () => void }) => {
  const navigate = useNavigate();
  const compose = (mode: ComposeMode) => {
    onDone();
    void navigate({
      to: ".",
      search: (prev) => ({
        ...prev,
        email: mail.email.id,
        account: mail.accountId,
        compose: mode,
        source: undefined,
      }),
    });
  };
  return (
    <>
      <MenuItem onSelect={() => compose("reply")}>
        <Reply size={16} /> {m.mail_reply()}
      </MenuItem>
      <MenuItem onSelect={() => compose("replyAll")}>
        <ReplyAll size={16} /> {m.mail_reply_all()}
      </MenuItem>
      <MenuItem onSelect={() => compose("forward")}>
        <Forward size={16} /> {m.mail_forward()}
      </MenuItem>
    </>
  );
};
