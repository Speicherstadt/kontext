/** „Mail verwerfen?“, bevor „Verwerfen“ etwas löscht: Geschriebenes oder einen geöffneten Entwurf. */
import { useRef } from "react";
import { useConfirm } from "@/components/ui/confirm";
import type { Identity } from "@/jmap/types";
import { type ComposeMode, sameAddresses } from "@/lib/compose";
import { m } from "@/paraglide/messages";
import type { ComposerState } from "./composer-state";

/**
 * Was im Formular geschrieben steht, zum Vergleichen; auch das automatische Speichern nutzt es.
 * Ohne Absender und „Antwort an“: Die wechseln zusammen, ohne dass jemand etwas schreibt.
 * Dateien nach Name und Größe: Ihren Blob tauscht das Speichern aus (lib/draft-blobs.ts).
 */
export const contentOf = (state: ComposerState): string => {
  const { changes, to, cc, bcc, subject, attachments } = state;
  const files = attachments.map(({ name, size }) => [name, size]);
  return JSON.stringify([changes, to, cc, bcc, subject, files]);
};

/**
 * `written`: ob jemand etwas geschrieben hat, seit die App das Formular füllte. `mayDiscard` fragt,
 * wenn etwas verloren ginge; true, wenn die Mail weg darf. `mayLose` fragt immer.
 * `shared`: Was eine andere App geteilt hat, zählt als geschrieben, denn der Browser behält es nicht.
 */
export const useDiscardQuestion = (
  state: ComposerState,
  mode: ComposeMode,
  sender: Identity | undefined,
  isEmpty: () => boolean,
  shared = false,
) => {
  const confirm = useConfirm();
  // Der Inhalt, mit dem die App das Formular gefüllt hat (composer-fill.ts); was schon davor
  // getippt war, steckt mit darin.
  const filled = useRef<string | null>(null);
  const typedBefore = useRef(false);
  if (state.initialized.current) filled.current ??= contentOf(state);
  else typedBefore.current = !isEmpty();
  const written = () =>
    state.uploading > 0 ||
    (!isEmpty() &&
      (shared ||
        typedBefore.current ||
        filled.current !== contentOf(state) ||
        !sameAddresses(state.replyTo, sender?.replyTo ?? [])));
  const mayDiscard = async (): Promise<boolean> => {
    // Ein Entwurf ist früher geschrieben, auch wenn er nur geöffnet wurde.
    if (mode !== "draft" && !written()) return true;
    return confirm({
      title: m.mail_discard_question(),
      text: m.mail_discard_hint(),
      action: m.mail_discard(),
      destructive: true,
    });
  };
  /** Fragt, bevor jemand eine Mail verlässt, von der es keinen Entwurf gibt („Vertraulich senden“). */
  const mayLose = () =>
    confirm({
      title: m.mail_discard_question(),
      text: m.mail_encrypted_leave_hint(),
      action: m.mail_discard(),
      destructive: true,
    });
  return { written, mayDiscard, mayLose };
};
