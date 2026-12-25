/**
 * Die zweite Stufe einrichten, außerhalb der App: Ab dem Stichtag erreicht eine Sitzung ohne sie nichts
 * anderes (server/second-step-duty/middleware.ts). Danach einmal damit anmelden; erst das zählt.
 */
import { useQuery } from "@tanstack/react-query";
import { KeyRound, type LucideIcon, Smartphone } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useAuth } from "@/auth/auth";
import { checkSso, startSso } from "@/auth/sso";
import { Button } from "@/components/ui/button";
import { Problem } from "@/components/ui/problem";
import { passkeysSupported } from "@/lib/webauthn";
import { m } from "@/paraglide/messages";
import { dutyDay, type SecondStepStatus, useSecondStepStatus } from "../second-step-status/status";
import { useMethods } from "./api";
import { CodeSetup } from "./code-setup";
import { PasskeySetup } from "./passkey-setup";
import { SignInAgain } from "./sign-in-again";

const Option = ({
  icon: Icon,
  title,
  hint,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    className="flex items-start gap-3 rounded-xl border border-border bg-bg p-4 text-left hover:bg-hover"
  >
    <Icon size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-muted" />
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[14px] font-medium">{title}</span>
      <span className="text-[13px] text-muted">{hint}</span>
    </span>
  </button>
);

/** Warum die Seite kommt. */
const introOf = ({ from, locked }: SecondStepStatus): string =>
  locked
    ? m.second_step_intro_locked()
    : from
      ? m.second_step_intro_from({ date: dutyDay(from) })
      : m.second_step_intro();

/** Mit jedem Schritt geht der gedrückte Knopf; der Fokus beginnt neu an der Überschrift. */
const useFocusTitle = (step: string) => {
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    document.querySelector("h1")?.focus();
  }, [step]);
};

/** Mit dem Firmenkonto zählt dessen Anmeldung; ein eigenes Passwort gibt es dort nicht. */
const CompanySignIn = ({ email }: { email: string }) => (
  <>
    <p className="m-0 text-[14px]">{m.second_step_sso()}</p>
    <Button variant="primary" size="lg" onClick={() => void startSso(email)}>
      {m.login_sso_submit()}
    </Button>
  </>
);

const Setup = ({ status, onDone }: { status: SecondStepStatus; onDone: () => void }) => {
  const [chosen, setChosen] = useState<"code" | "passkey" | null>(null);
  const sso = useQuery({
    queryKey: ["second-step", "sso", status.email],
    queryFn: () => checkSso(status.email),
  });
  const methods = useMethods(sso.data === false);
  const exists = Boolean(methods.data?.code || methods.data?.passkey);
  useFocusTitle(exists && chosen ? "sign-in" : (chosen ?? "choice"));
  if (sso.data) return <CompanySignIn email={status.email} />;
  if (methods.isPending) return <p className="m-0 text-[14px] text-muted">{m.common_loading()}</p>;
  if (methods.isError)
    return (
      <>
        <Problem text={methods.error.message} />
        <Button className="self-start" onClick={() => void methods.refetch()}>
          {m.second_step_retry()}
        </Button>
      </>
    );
  if (exists)
    return (
      <SignInAgain
        email={status.email}
        methods={methods.data}
        justSetUp={chosen !== null}
        onDone={onDone}
      />
    );
  const back = () => setChosen(null);
  if (chosen === "code") return <CodeSetup email={status.email} onBack={back} onDone={onDone} />;
  if (chosen === "passkey") return <PasskeySetup onBack={back} />;
  return (
    <>
      <p className="m-0 text-[14px] text-muted">{introOf(status)}</p>
      <div className="flex flex-col gap-3">
        {passkeysSupported() ? (
          <Option
            icon={KeyRound}
            title={m.second_step_passkey()}
            hint={m.second_step_passkey_hint()}
            onClick={() => setChosen("passkey")}
          />
        ) : null}
        <Option
          icon={Smartphone}
          title={m.second_step_code()}
          hint={m.second_step_code_hint()}
          onClick={() => setChosen("code")}
        />
      </div>
    </>
  );
};

const Frame = ({
  title,
  email,
  children,
}: {
  title: string;
  email: string | undefined;
  children: ReactNode;
}) => {
  const { logout } = useAuth();
  return (
    <main className="flex min-h-full items-center justify-center bg-side px-4 py-10">
      <div className="flex w-full max-w-md flex-col gap-5 rounded-2xl border border-border bg-bg p-7 shadow-sm">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-9 items-center justify-center rounded-[10px] bg-primary text-[16px] font-semibold text-onprimary"
          >
            K
          </span>
          <span className="text-[18px] font-semibold">{m.app_name()}</span>
        </div>
        <h1 tabIndex={-1} className="m-0 text-[22px] font-semibold outline-none">
          {title}
        </h1>
        {children}
        <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
          <span className="min-w-0 flex-1 truncate text-[13px] text-muted">{email}</span>
          <Button variant="ghost" onClick={() => void logout()}>
            {m.logout()}
          </Button>
        </div>
      </div>
    </main>
  );
};

/** `onDone`: Die Sitzung hat eine zweite Stufe; weiter in die App. */
export const SecondStepPage = ({ onDone }: { onDone: () => void }) => {
  const status = useSecondStepStatus();
  // Fragt nicht selbst; `Setup` holt den Stand, sobald er gebraucht wird.
  const { data: methods } = useMethods(false);
  const exists = Boolean(status.data?.secondStep || methods?.code || methods?.passkey);
  return (
    <Frame
      title={exists ? m.second_step_title_sign_in() : m.second_step_title()}
      email={status.data?.email}
    >
      {status.isPending ? (
        <p className="m-0 text-[14px] text-muted">{m.common_loading()}</p>
      ) : status.isError ? (
        <>
          <Problem text={status.error.message} />
          <Button className="self-start" onClick={() => void status.refetch()}>
            {m.second_step_retry()}
          </Button>
        </>
      ) : status.data.secondStep && !status.data.locked ? (
        <>
          <p className="m-0 text-[14px]">{m.second_step_done()}</p>
          <Button variant="primary" size="lg" onClick={onDone}>
            {m.second_step_continue()}
          </Button>
        </>
      ) : (
        <>
          <Setup status={status.data} onDone={onDone} />
          {status.data.locked ? null : (
            <Button variant="ghost" className="self-start" onClick={onDone}>
              {m.second_step_later()}
            </Button>
          )}
        </>
      )}
    </Frame>
  );
};
