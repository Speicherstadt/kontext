/**
 * „Entsperrt lassen“ und „Jetzt sperren“ (kept-unlocked.ts): die Wahl je Gerät in der Karte des
 * eigenen Schlüssels, der Knopf auch neben dem Schloss einer verschlüsselten Mail.
 */
import { Lock } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { useHint } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import type { KeepFor } from "@/lib/kept-key";
import { canKeepKeys } from "@/lib/kept-key-store";
import { m } from "@/paraglide/messages";
import { lockKept, setKeepFor, useKeepFor } from "./kept-unlocked";
import { useUnlockedKey } from "./queries";

/** Nur bei entsperrtem Schlüssel: sperrt alle Tabs und löscht, was dieses Gerät behält. */
export const LockNowButton = () =>
  useUnlockedKey() ? (
    <Button variant="ghost" size="sm" onClick={() => void lockKept()}>
      <Lock size={14} aria-hidden="true" /> {m.pgp_lock_now()}
    </Button>
  ) : null;

export const KeepUnlockedSetting = () => {
  const keepFor = useKeepFor();
  const unlocked = useUnlockedKey();
  const id = useId();
  const hint = useHint(m.pgp_keep_hint(), "text-[13px]");
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      {/* Ohne IndexedDB oder WebCrypto bleibt es beim Neuladen; dann keine Wahl. */}
      {canKeepKeys() ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 text-[14px]">
            <label htmlFor={id}>{m.pgp_keep_unlocked()}</label>
            <Select<KeepFor>
              id={id}
              aria-describedby={hint.describedBy}
              value={keepFor}
              onValueChange={(value) => void setKeepFor(value)}
              options={[
                { value: "reload", label: m.pgp_keep_reload() },
                { value: "hours", label: m.pgp_keep_hours() },
                { value: "signout", label: m.pgp_keep_signout() },
              ]}
              className="w-auto"
            />
          </div>
          {hint.hint}
        </>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3 text-[14px]">
        <span>{unlocked ? m.pgp_state_unlocked() : m.pgp_state_locked()}</span>
        <LockNowButton />
      </div>
    </div>
  );
};
