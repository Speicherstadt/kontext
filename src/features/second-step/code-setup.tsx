/** Der Code aus einer Authenticator-App: Schlüssel zeigen, Code und Passwort prüfen, damit anmelden. */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useMemo, useState } from "react";
import { renderSVG } from "uqr";
import { useAuth } from "@/auth/auth";
import { Button } from "@/components/ui/button";
import { DialogActions } from "@/components/ui/dialog";
import { Problem } from "@/components/ui/problem";
import { CredentialFields, type Credentials } from "@/features/agents/credential-fields";
import { newSecret, otpauthUrl } from "@/lib/totp";
import { m } from "@/paraglide/messages";
import type { SetupError } from "../second-step-status/status";
import { METHODS_KEY, replacingSession, setUpCode } from "./api";

/** Was der Server ablehnt, in der Sprache der App; sonst seine eigene Meldung. */
export const setupProblem = ({ field, message }: SetupError): string =>
  field === "code"
    ? m.login_code_failed()
    : field === "password"
      ? m.settings_password_wrong()
      : message;

export const CodeSetup = ({
  email,
  onBack,
  onDone,
}: {
  email: string;
  onBack: () => void;
  onDone: () => void;
}) => {
  const { login } = useAuth();
  const queryClient = useQueryClient();
  const [secret] = useState(newSecret);
  const [credentials, setCredentials] = useState<Credentials>({ password: "", code: "" });
  const qr = useMemo(() => renderSVG(otpauthUrl(secret, email), { border: 1 }), [secret, email]);
  const run = useMutation({
    mutationFn: async ({ password, code }: Credentials) => {
      await setUpCode({ password, code, secret });
      return replacingSession(() => login(email, password, code));
    },
    onSuccess: (result) => {
      if (result === "ok") onDone();
      // Eingerichtet ist er; lief der Code inzwischen ab, fragt der nächste Schritt nach einem neuen.
      else if (result !== "continue") void queryClient.invalidateQueries({ queryKey: METHODS_KEY });
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    run.mutate(credentials);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <ol className="m-0 flex list-decimal flex-col gap-2 pl-5 text-[14px]">
        <li>{m.settings_2fa_step_scan()}</li>
        <li>{m.settings_2fa_step_code()}</li>
      </ol>
      <div className="flex flex-wrap items-center gap-4">
        <div
          role="img"
          aria-label={m.settings_2fa_qr()}
          className="size-44 rounded-lg bg-white p-1 [&_svg]:size-full"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG generated locally by uqr
          dangerouslySetInnerHTML={{ __html: qr }}
        />
        <div className="flex min-w-0 flex-1 basis-40 flex-col gap-1 text-[13px] text-muted">
          {m.settings_2fa_manual()}
          <code className="font-mono text-[13px] break-all text-fg" data-testid="totp-secret">
            {secret}
          </code>
        </div>
      </div>
      <CredentialFields value={credentials} onChange={setCredentials} withCode />
      <Problem text={run.error ? setupProblem(run.error) : null} />
      <DialogActions>
        <Button variant="ghost" onClick={onBack}>
          {m.second_step_back()}
        </Button>
        <Button type="submit" variant="primary" disabled={run.isPending}>
          {m.second_step_code_submit()}
        </Button>
      </DialogActions>
    </form>
  );
};
