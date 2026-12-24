/**
 * "Erinnern, wenn keine Antwort kommt" in the composer: the times of the Wiedervorlage (today,
 * tomorrow, Monday, in a week) or one picked by hand. The server brings the sent mail back to the
 * inbox then, unless an answer came (server/snooze/follow-up.ts).
 */
import { useState } from "react";
import { Select } from "@/components/ui/select";
import { type SendChoice, sendTimeLabel, snoozeChoices } from "@/lib/schedule";
import { TimeDialog } from "@/mail-core/time-dialog";
import { m } from "@/paraglide/messages";
import { validUntil } from "../../../server/snooze/snooze";

const PICK = "pick";

/** Where a reminder starts when it is switched on: in a week, in the morning. */
export const defaultFollowUp = (now: Date): Date => snoozeChoices(now).at(-1)!.at;

/** The offered times, and the chosen one also when it is not among them (picked by hand). */
const optionsWith = (choices: SendChoice[], at: Date) => [
  ...choices.map((choice) => ({
    value: choice.at.toISOString(),
    label: choice.label,
    hint: sendTimeLabel(choice.at),
  })),
  ...(choices.some((choice) => choice.at.getTime() === at.getTime())
    ? []
    : [{ value: at.toISOString(), label: sendTimeLabel(at) }]),
  { value: PICK, label: m.mail_later_pick() },
];

export const FollowUpSelect = ({ at, onPick }: { at: Date; onPick: (at: Date) => void }) => {
  const [picking, setPicking] = useState(false);
  return (
    <>
      <Select
        aria-label={m.mail_follow_up_when()}
        title={m.mail_follow_up_when()}
        value={at.toISOString()}
        onValueChange={(value) => (value === PICK ? setPicking(true) : onPick(new Date(value)))}
        options={optionsWith(snoozeChoices(new Date()), at)}
        size="sm"
        variant="ghost"
        className="w-auto shrink-0 px-1.5"
      />
      {picking ? (
        <TimeDialog
          title={m.mail_follow_up()}
          label={m.mail_follow_up_when()}
          submit={m.mail_follow_up_confirm()}
          invalid={m.mail_snooze_invalid()}
          valid={validUntil}
          onPick={onPick}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </>
  );
};
