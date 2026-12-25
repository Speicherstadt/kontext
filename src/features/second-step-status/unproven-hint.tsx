import { m } from "@/paraglide/messages";
import { dutyDay, useSecondStepStatus } from "./status";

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
