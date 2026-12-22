/**
 * „Mit Passkey entsperren“ dort, wo sonst die Passphrase gefragt wird (passkey-unlock.ts): nur,
 * wenn der Browser PRF anbietet und ein Passkey eingerichtet ist. Die Passphrase bleibt darunter.
 */
import { Fingerprint } from "lucide-react";
import type { PrivateKey } from "openpgp";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { m } from "@/paraglide/messages";
import { type PasskeyOutcome, unlockWithPasskey, usePrfOffered } from "./passkey-unlock";
import { useOwnKey } from "./queries";

/** Was die Person nach einem Versuch liest; nichts, wenn sie den Dialog schloss. */
export const passkeyProblem = (outcome: PasskeyOutcome<unknown>): string | null =>
  outcome.state === "cannot"
    ? m.pgp_passkey_cannot()
    : outcome.state === "failed"
      ? m.pgp_passkey_failed()
      : null;

export const PasskeyUnlockButton = ({ onUnlocked }: { onUnlocked: (key: PrivateKey) => void }) => {
  const { data: own } = useOwnKey();
  const offered = usePrfOffered();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!own?.passkeys.length || !offered) return null;

  const unlock = async () => {
    setBusy(true);
    setProblem(null);
    const outcome = await unlockWithPasskey(own);
    setBusy(false);
    if (outcome.state === "ok") onUnlocked(outcome.value);
    else setProblem(passkeyProblem(outcome));
  };

  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="primary"
        className="self-start"
        disabled={busy}
        onClick={() => void unlock()}
      >
        <Fingerprint size={16} aria-hidden="true" /> {m.pgp_passkey_unlock()}
      </Button>
      {problem ? (
        <span role="alert" className="text-[13px] text-danger">
          {problem}
        </span>
      ) : null}
      <span className="text-[13px] text-muted">{m.pgp_passkey_or_passphrase()}</span>
    </div>
  );
};
