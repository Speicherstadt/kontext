/** Der Notausgang der Kommandozeile (server/second-step-off.ts), ohne deren bun:sqlite. */
import type { AuditLog } from "../company/audit-log";
import type { Db } from "../db";
import { readDuty, saveDuty } from "../second-step-gate/policy";

const OPERATOR = { id: "server", name: "Kommandozeile auf dem Server", email: "" };

/** Zurück kommt, was der Person am Terminal zu sagen ist. */
export const turnOffDuty = async ({
  db,
  audit,
  show,
}: {
  db: Db;
  audit: Pick<AuditLog, "add">;
  show: boolean;
}): Promise<string> => {
  // Auch ein unlesbarer Stand lässt sich so beenden.
  const duty = await readDuty(db).catch(() => "unreadable" as const);
  if (!duty) return "Die zweite Stufe ist nicht Pflicht. Nichts geändert.";
  const state = duty === "unreadable" ? "Stichtag nicht lesbar" : `Stichtag ${duty.from}`;
  if (show) return `Die zweite Stufe ist Pflicht, ${state}.`;
  await saveDuty(db, null);
  await audit.add({
    actor: OPERATOR,
    action: "security.secondStep",
    targets: [],
    details: [{ field: "enabled", value: false }],
  });
  return `Die Pflicht zur zweiten Stufe ist aus (${state}). Es gilt sofort.`;
};
