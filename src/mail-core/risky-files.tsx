/**
 * The red line on a risky attachment and the question before it is downloaded, „Abbrechen“
 * first (src/lib/risky-attachment.ts). Shared by the cards of a mail
 * (features/mail/risky-attachments.tsx) and the decrypted files of an encrypted one
 * (features/pgp/pgp-mail.tsx), which must not import each other.
 */
import { ShieldAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import type { RiskReason } from "@/lib/risky-attachment";
import { m } from "@/paraglide/messages";

const REASON: Record<RiskReason, () => string> = {
  program: m.mail_risky_program,
  macro: m.mail_risky_macro,
  webpage: m.mail_risky_webpage,
  diskImage: m.mail_risky_disk_image,
  disguised: m.mail_risky_disguised,
  hiddenDirection: m.mail_risky_hidden_direction,
  typeMismatch: m.mail_risky_type_mismatch,
  contentMismatch: m.mail_risky_content_mismatch,
  encryptedArchive: m.mail_risky_encrypted_archive,
  riskyInArchive: m.mail_risky_risky_in_archive,
  archiveInArchive: m.mail_risky_archive_in_archive,
  unreadableArchive: m.mail_risky_unreadable_archive,
  namesDiffer: m.mail_risky_names_differ,
};

/** A risky file as the question lists it: its name to show and why. */
export type RiskyFile = { name: string; reason: RiskReason };

/** Below name and size, across the card: the reason wraps instead of being cut off. */
export const RiskyHint = ({ id, reason }: { id: string; reason: RiskReason }) => (
  <p
    id={id}
    className="m-0 flex items-start gap-1.5 border-t border-border bg-danger/10 px-2.5 py-1.5 text-[11px] leading-snug font-medium text-danger"
  >
    <ShieldAlert size={12} className="mt-px shrink-0" aria-hidden="true" />
    {m.mail_risky_hint({ reason: REASON[reason]() })}
  </p>
);

type Asking = { files: RiskyFile[]; answer: (download: boolean) => void };

/**
 * The question before risky files are downloaded, „Abbrechen“ first. `ask` resolves true when
 * the list is empty or the download was chosen; `dialog` goes into the tree.
 */
export const useRiskQuestion = (): {
  ask: (files: RiskyFile[]) => Promise<boolean>;
  dialog: ReactNode;
} => {
  const [asking, setAsking] = useState<Asking | null>(null);
  const ask = (files: RiskyFile[]) =>
    files.length === 0
      ? Promise.resolve(true)
      : new Promise<boolean>((answer) => setAsking({ files, answer }));
  const close = (download: boolean) => {
    asking?.answer(download);
    setAsking(null);
  };
  const dialog = (
    <Dialog
      open={asking !== null}
      onOpenChange={(open) => (open ? undefined : close(false))}
      title={(asking?.files.length ?? 0) > 1 ? m.mail_risky_ask_many() : m.mail_risky_ask()}
      description={m.mail_risky_ask_hint()}
    >
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px]">
        {asking?.files.map((file) => (
          <li key={`${file.name}:${file.reason}`} className="flex min-w-0 flex-col">
            {/* Wrapped, not cut off: the end of the name is what matters. */}
            <span className="font-medium break-all">{file.name}</span>
            <span className="text-danger">{REASON[file.reason]()}</span>
          </li>
        ))}
      </ul>
      <DialogActions>
        <Button variant="danger" onClick={() => close(true)}>
          {m.mail_risky_download()}
        </Button>
        <Button variant="primary" autoFocus onClick={() => close(false)}>
          {m.mail_risky_cancel()}
        </Button>
      </DialogActions>
    </Dialog>
  );
  return { ask, dialog };
};
