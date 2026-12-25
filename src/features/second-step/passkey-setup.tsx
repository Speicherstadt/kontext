/** Einen Passkey anlegen; angemeldet wird damit im nächsten Schritt, den der Browser eigens bestätigt. */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogActions } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { Problem } from "@/components/ui/problem";
import { CredentialFields, type Credentials } from "@/features/agents/credential-fields";
import { creationOptions, isCancelled, registrationJson } from "@/lib/webauthn";
import { m } from "@/paraglide/messages";
import { METHODS_KEY, setUpPasskey, setUpPasskeyOptions } from "./api";
import { setupProblem } from "./code-setup";

export const PasskeySetup = ({ onBack }: { onBack: () => void }) => {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [credentials, setCredentials] = useState<Credentials>({ password: "", code: "" });
  const run = useMutation({
    mutationFn: async () => {
      const publicKey = creationOptions(await setUpPasskeyOptions(credentials.password));
      const credential = await navigator.credentials.create({ publicKey });
      if (!credential) return;
      await setUpPasskey({
        name: name.trim(),
        registration: registrationJson(credential as PublicKeyCredential),
      });
      await queryClient.invalidateQueries({ queryKey: METHODS_KEY });
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    run.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="m-0 text-[14px] text-muted">{m.second_step_passkey_hint()}</p>
      <Label>
        {m.passkeys_name()}
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={m.passkeys_name_placeholder()}
          maxLength={60}
          required
        />
      </Label>
      <CredentialFields value={credentials} onChange={setCredentials} withCode={false} />
      <Problem text={run.error && !isCancelled(run.error) ? setupProblem(run.error) : null} />
      <DialogActions>
        <Button variant="ghost" onClick={onBack}>
          {m.second_step_back()}
        </Button>
        <Button type="submit" variant="primary" disabled={run.isPending}>
          {m.passkeys_create()}
        </Button>
      </DialogActions>
    </form>
  );
};
