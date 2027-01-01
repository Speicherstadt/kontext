/**
 * "Später senden": the times that fit the time of day (today at one or five, tomorrow or Monday
 * at eight) or one picked by hand. The server holds the mail until then (FUTURERELEASE).
 */
import { CalendarClock, ChevronDown } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { MenuContent, MenuItem, MenuRoot, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { sendChoices, sendTimeLabel, validSendTime } from "@/lib/schedule";
import { TimeDialog } from "@/mail-core/time-dialog";
import { m } from "@/paraglide/messages";

export const SendLater = ({
  disabled,
  onPick,
}: {
  disabled: boolean;
  onPick: (at: Date) => void;
}) => {
  const [picking, setPicking] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const chosen = useRef<Date | null>(null);
  /**
   * Erst wenn das Menü zu ist und der Knopf den Fokus hat: Dorthin gibt ihn eine Rückfrage vor dem
   * Senden zurück. Ginge sie vorher auf, wäre der gewählte Eintrag mit dem Menü schon weg.
   */
  const pickChosen = () => {
    const at = chosen.current;
    if (!at) return;
    chosen.current = null;
    trigger.current?.focus();
    onPick(at);
  };
  return (
    <>
      <MenuRoot>
        <MenuTrigger asChild ref={trigger}>
          <Button
            variant="primary"
            size="icon"
            aria-label={m.mail_later()}
            title={m.mail_later()}
            tooltipSide="top"
            disabled={disabled}
            className="w-8 rounded-l-none border-l border-onprimary/20 pointer-coarse:after:-right-3 pointer-coarse:after:left-0"
          >
            <ChevronDown size={16} />
          </Button>
        </MenuTrigger>
        <MenuContent align="end" side="top" onCloseAutoFocus={pickChosen}>
          {sendChoices(new Date()).map((choice) => (
            <MenuItem
              key={choice.label}
              onSelect={() => {
                chosen.current = choice.at;
              }}
            >
              <CalendarClock size={16} /> {choice.label}
              <span className="ml-auto pl-4 text-[12px] text-muted">
                {sendTimeLabel(choice.at)}
              </span>
            </MenuItem>
          ))}
          <MenuSeparator />
          <MenuItem onSelect={() => setPicking(true)}>{m.mail_later_pick()}</MenuItem>
        </MenuContent>
      </MenuRoot>
      {picking ? (
        <TimeDialog
          title={m.mail_later()}
          label={m.mail_later_when()}
          submit={m.mail_later_schedule()}
          invalid={m.mail_later_invalid()}
          valid={validSendTime}
          onPick={onPick}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </>
  );
};
