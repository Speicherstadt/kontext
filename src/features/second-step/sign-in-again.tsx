/** Das Konto hat eine zweite Stufe, diese Sitzung nicht: einmal damit anmelden, dann geht es weiter. */
import { useMutation } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { type FormEvent, useState } from "react";
import { type SignInResult, useAuth } from "@/auth/auth";
import { Button } from "@/components/ui/button";
import { Problem } from "@/components/ui/problem";
import { CredentialFields, type Credentials } from "@/features/agents/credential-fields";
import { passkeysSupported } from "@/lib/webauthn";
import { m } from "@/paraglide/messages";
import { replacingSession } from "./api";

const problemOf = (result: SignInResult | undefined, withPasskey: boolean): string | null => {
  if (!result || ["ok", "continue", "cancelled"].includes(result)) return null;
  if (result === "limited") return m.login_limited();
  if (result === "no-passkeys") return m.login_passkey_unavailable();
  if (result === "offline") return m.login_offline();
  return withPasskey ? m.second_step_passkey_failed() : m.second_step_code_failed();
};

export const SignInAgain = ({
  email,
  methods,
  justSetUp,
  onDone,
}: {
  email: string;
  methods: { code: boolean; passkey: boolean };
  /** Eben auf dieser Seite eingerichtet. */
  justSetUp: boolean;
  onDone: () => void;
}) => {
  const { login, loginWithPasskey } = useAuth();
  const [credentials, setCredentials] = useState<Credentials>({ password: "", code: "" });
  const run = useMutation({
    mutationFn: (withPasskey: boolean) =>
      replacingSession(() =>
        withPasskey ? loginWithPasskey() : login(email, credentials.password, credentials.code),
      ),
    onSuccess: (result) => {
      if (result === "ok") onDone();
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    run.mutate(false);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="m-0 text-[14px]" role="status">
        {justSetUp ? m.second_step_again_new() : m.second_step_again()}
      </p>
      {methods.code ? (
        <CredentialFields value={credentials} onChange={setCredentials} withCode />
      ) : null}
      <Problem text={problemOf(run.data, run.variables ?? false)} />
      {methods.code ? (
        <Button type="submit" variant="primary" size="lg" disabled={run.isPending}>
          {m.login_submit()}
        </Button>
      ) : null}
      {methods.passkey && passkeysSupported() ? (
        <Button
          variant={methods.code ? "outline" : "primary"}
          size="lg"
          disabled={run.isPending}
          onClick={() => run.mutate(true)}
        >
          <KeyRound size={16} aria-hidden="true" /> {m.login_passkey()}
        </Button>
      ) : null}
      <p className="m-0 text-[12px] text-muted">{m.second_step_lost()}</p>
    </form>
  );
};
