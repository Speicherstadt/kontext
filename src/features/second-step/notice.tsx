/**
 * Der Hinweis vor dem Stichtag, oben über der App: bis wann die zweite Stufe fehlt und wo sie sich
 * einrichten lässt, oder welche eigenen Zugänge dann enden. Geschlossen kommt er am nächsten Tag wieder.
 */
import { Link } from "@tanstack/react-router";
import { ShieldAlert, X } from "lucide-react";
import { useState } from "react";
import { dateKey } from "@/lib/jscalendar";
import { m } from "@/paraglide/messages";
import { dutyDay, type SecondStepStatus, useSecondStepStatus } from "./api";
import { useSetupBeforeDeadline } from "./before-deadline";

const CLOSED_KEY = "kontext.secondStepNotice.closed";

/** Was zu tun ist; null, wenn nichts. */
export const noticeOf = (
  status: SecondStepStatus | undefined,
): { kind: "setup" | "access"; date: string } | null => {
  if (!status?.from || status.locked) return null;
  const date = dutyDay(status.from);
  if (!status.secondStep) return { kind: "setup", date };
  return status.agents.length + status.appPasswords.length > 0 ? { kind: "access", date } : null;
};

const readClosed = (): string | null => {
  try {
    return localStorage.getItem(CLOSED_KEY);
  } catch {
    return null;
  }
};

const LINK = "font-medium whitespace-nowrap text-fg underline underline-offset-2";

export const SecondStepNotice = () => {
  const { data, dataUpdatedAt } = useSecondStepStatus();
  useSetupBeforeDeadline(data, dataUpdatedAt);
  const [closed, setClosed] = useState(readClosed);
  const notice = noticeOf(data);
  const today = dateKey(new Date());
  if (!notice || closed === today) return null;
  const close = () => {
    setClosed(today);
    try {
      localStorage.setItem(CLOSED_KEY, today);
    } catch {
      // Ohne Speicher gilt es bis zum Neuladen.
    }
  };
  return (
    <aside
      aria-label={m.second_step_notice()}
      className="flex shrink-0 items-start gap-2.5 border-b border-noteborder bg-note py-2 pr-2 pl-4 text-[13px] md:items-center"
    >
      <ShieldAlert size={16} aria-hidden="true" className="mt-1 shrink-0 md:mt-0" />
      <p className="m-0 min-w-0 flex-1 py-0.5">
        {notice.kind === "setup"
          ? m.second_step_notice_setup({ date: notice.date })
          : m.second_step_notice_access({ date: notice.date })}{" "}
        {notice.kind === "setup" ? (
          <Link to="/second-step" className={LINK}>
            {m.second_step_notice_setup_link()}
          </Link>
        ) : (
          <Link to="/settings" search={{ section: "access" }} className={LINK}>
            {m.second_step_notice_access_link()}
          </Link>
        )}
      </p>
      <button
        type="button"
        onClick={close}
        aria-label={m.second_step_notice_close()}
        className="flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-hover"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </aside>
  );
};

/** An einem Agenten oder App-Passwort: ohne zweite Stufe entstanden, endet am Stichtag. */
export const UnprovenHint = ({ kind, id }: { kind: "agents" | "appPasswords"; id: string }) => {
  const { data } = useSecondStepStatus();
  if (!data?.from || !data[kind].includes(id)) return null;
  const date = dutyDay(data.from);
  return (
    <span className="text-[12px] text-danger">
      {Date.parse(data.from) <= Date.now()
        ? m.second_step_unproven_past({ date })
        : m.second_step_unproven({ date })}
    </span>
  );
};
