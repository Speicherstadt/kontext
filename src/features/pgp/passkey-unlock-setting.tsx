/**
 * Einstellungen → Verschlüsselung → Mein Schlüssel: „Mit Passkey entsperren“ einrichten und
 * entfernen (passkey-unlock.ts). Einrichten braucht den offenen Schlüssel: ist er schon entsperrt,
 * genügt der Passkey, sonst erst die Passphrase. Nur, wenn der Browser PRF anbietet; eingerichtete
 * Passkeys lassen sich immer entfernen.
 */
import { Fingerprint } from "lucide-react";
import type { PrivateKey } from "openpgp";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { readingDate } from "@/lib/format";
import { unlockKey } from "@/lib/pgp";
import { m } from "@/paraglide/messages";
import { lockForPasskey, usePrfOffered } from "./passkey-unlock";
import { passkeyProblem } from "./passkey-unlock-button";
import { currentUnlocked, keepUnlocked, type OwnKey, usePgpActions } from "./queries";

/** Sperrt den offenen Schlüssel für den gewählten Passkey und legt die Kopie ab. */
const useSetUp = (onDone: () => void) => {
  const actions = usePgpActions();
  const toast = useToast();
  return async (open: PrivateKey) => {
    const outcome = await lockForPasskey(open);
    if (outcome.state === "cancelled") return;
    if (outcome.state !== "ok") return toast.show(passkeyProblem(outcome) ?? "", "error");
    try {
      await actions.setPasskeyCopy(outcome.value);
      toast.show(m.pgp_passkey_saved());
      onDone();
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };
};

/** Erst die Passphrase, dann der Passkey. */
const PassphraseFirst = ({ own, onClose }: { own: OwnKey; onClose: () => void }) => {
  const setUp = useSetUp(onClose);
  const [passphrase, setPassphrase] = useState("");
  const [wrong, setWrong] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const open = await unlockKey(own.privateKey, passphrase).catch(() => null);
    if (open) {
      keepUnlocked(open);
      await setUp(open);
    } else setWrong(true);
    setBusy(false);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={m.pgp_passkey_set_up()}
      description={m.pgp_passkey_dialog_hint()}
    >
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
        <Label>
          {m.pgp_unlock_passphrase()}
          <Input
            type="password"
            autoFocus
            value={passphrase}
            onChange={(event) => {
              setPassphrase(event.target.value);
              setWrong(false);
            }}
          />
        </Label>
        {wrong ? (
          <span role="alert" className="text-[13px] text-danger">
            {m.pgp_wrong_passphrase()}
          </span>
        ) : null}
        <DialogActions>
          <Button variant="ghost" onClick={onClose}>
            {m.common_cancel()}
          </Button>
          <Button type="submit" variant="primary" disabled={busy || !passphrase}>
            {m.pgp_next()}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};

const SetUpButton = ({ own }: { own: OwnKey }) => {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const setUp = useSetUp(() => undefined);
  const start = async () => {
    const open = currentUnlocked();
    if (!open) return setAsking(true);
    setBusy(true);
    await setUp(open);
    setBusy(false);
  };
  return (
    <>
      <Button variant="outline" className="self-start" disabled={busy} onClick={() => void start()}>
        <Fingerprint size={16} aria-hidden="true" />{" "}
        {own.passkeys.length ? m.pgp_passkey_set_up_another() : m.pgp_passkey_set_up()}
      </Button>
      {asking ? <PassphraseFirst own={own} onClose={() => setAsking(false)} /> : null}
    </>
  );
};

export const PasskeyUnlockSetting = ({ own }: { own: OwnKey }) => {
  const offered = usePrfOffered();
  const actions = usePgpActions();
  const toast = useToast();
  if (!offered && !own.passkeys.length) return null;

  const remove = (credentialId: string) =>
    actions
      .removePasskeyCopy(credentialId)
      .then(() => toast.show(m.pgp_passkey_removed()))
      .catch((error: Error) => toast.show(m.common_error({ message: error.message }), "error"));

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      <span className="text-[14px] font-medium">{m.pgp_passkey_title()}</span>
      <p className="m-0 text-[13px] text-muted">{m.pgp_passkey_hint()}</p>
      {own.passkeys.length ? (
        <ul aria-label={m.pgp_passkey_list()} className="m-0 flex list-none flex-col gap-1 p-0">
          {own.passkeys.map((copy) => (
            <li
              key={copy.credentialId}
              className="flex flex-wrap items-center justify-between gap-2 text-[14px]"
            >
              <span>{m.pgp_passkey_item({ date: readingDate(copy.createdAt) })}</span>
              <Button variant="ghost" size="sm" onClick={() => void remove(copy.credentialId)}>
                {m.pgp_passkey_remove()}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {offered ? <SetUpButton own={own} /> : null}
    </div>
  );
};
