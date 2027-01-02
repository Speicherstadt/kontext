/**
 * A phone call coming in through the telephone box: who it is (from the address books), the
 * latest mail and the next appointment with them, and "Annehmen" to take it in Kontext. The desk
 * phones ring at the same time; whoever takes it first has it.
 */

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { DoorOpen, Phone, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useChatNames } from "@/chat-core/use-chat-names";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { useMe } from "@/directory/queries";
import { useCallStore } from "@/features/calls/call-store";
import { startRinging } from "@/features/calls/ringtone";
import { useUnavailable } from "@/features/presence/queries";
import { eventTimes } from "@/lib/jscalendar";
import { LOCALE } from "@/lib/locale";
import {
  offeredPhoneCall,
  type PhoneCall,
  readableNumber,
  ringingPhoneCall,
  withoutUnavailable,
} from "@/lib/phone";
import { m } from "@/paraglide/messages";
import { dismissPhone, usePhoneStore } from "./phone-store";
import { PreviousCallNote } from "./previous-call-note";
import { answerPhone, openDoor, takePhoneTransfer, usePhone } from "./queries";
import { useCallerContext, useCallerName } from "./use-caller";

const whenFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: "Europe/Berlin",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

const Ringing = ({
  call,
  canAnswer,
  handedBy,
}: {
  call: PhoneCall;
  canAnswer: boolean;
  /** A colleague hands the call on to me. */
  handedBy?: string;
}) => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const caller = useCallerName(call.remote);
  const { lastMail, nextEvent } = useCallerContext(caller.contact);
  const [busy, setBusy] = useState(false);
  useEffect(() => startRinging(0.05), []);

  const answer = async () => {
    setBusy(true);
    try {
      if (handedBy) await takePhoneTransfer(queryClient, call.id);
      else await answerPhone(queryClient, call.id);
    } catch (error) {
      toast.show(m.phone_failed({ message: (error as Error).message }), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <DialogPrimitive.Root
      modal={false}
      open
      onOpenChange={(open) => (open ? undefined : dismissPhone(call.id))}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
          className="fixed inset-x-3 top-[calc(var(--safe-top)+0.75rem)] z-[70] flex flex-col gap-3 rounded-2xl border border-border bg-bg p-4 shadow-2xl outline-none md:inset-x-auto md:top-4 md:right-4 md:w-[360px]"
        >
          <div className="flex items-center gap-3">
            <Avatar name={caller.name} photo={caller.photo} size={44} className="animate-pulse" />
            <div className="flex min-w-0 flex-1 flex-col">
              <DialogPrimitive.Title className="m-0 truncate text-[16px] font-semibold">
                {call.door
                  ? m.phone_door()
                  : handedBy
                    ? call.offeredJoin
                      ? m.phone_joining({ by: handedBy, name: caller.name })
                      : m.phone_handed({ by: handedBy, name: caller.name })
                    : m.phone_incoming({ name: caller.name })}
              </DialogPrimitive.Title>
              <span className="truncate text-[13px] text-muted">
                {[
                  call.topic ?? "",
                  caller.company,
                  caller.contact ? readableNumber(call.remote) : "",
                  call.line ?? "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
            <DialogPrimitive.Close asChild>
              <Tooltip label={m.phone_dismiss()}>
                <button
                  type="button"
                  aria-label={m.phone_dismiss()}
                  className="tap-area flex size-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg"
                >
                  <X size={16} />
                </button>
              </Tooltip>
            </DialogPrimitive.Close>
          </div>
          {lastMail || nextEvent ? (
            <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px] text-muted">
              {lastMail ? (
                <li className="truncate">
                  {m.phone_last_mail({ subject: lastMail.subject ?? "" })}
                </li>
              ) : null}
              {nextEvent ? (
                <li className="truncate">
                  {m.phone_next_event({
                    title: nextEvent.title ?? "",
                    when: whenFormat.format(eventTimes(nextEvent).start),
                  })}
                </li>
              ) : null}
            </ul>
          ) : null}
          <PreviousCallNote contact={caller.contact} />
          <div className="flex gap-2">
            {caller.contact ? (
              <Button asChild className="flex-1">
                <Link
                  to="/contacts"
                  search={{ id: caller.contact.id, account: caller.contact.accountId }}
                >
                  {m.phone_open_contact()}
                </Link>
              </Button>
            ) : null}
            {call.door ? (
              <Button
                className="flex-1"
                disabled={busy}
                onClick={() =>
                  void openDoor(queryClient, call.id).catch((error: Error) =>
                    toast.show(m.phone_failed({ message: error.message }), "error"),
                  )
                }
              >
                <DoorOpen size={16} />
                {m.phone_door_open()}
              </Button>
            ) : null}
            {canAnswer ? (
              <Button
                className="flex-1 border-success text-success"
                disabled={busy}
                onClick={() => void answer()}
              >
                <Phone size={16} />
                {call.door ? m.phone_door_talk() : m.phone_answer()}
              </Button>
            ) : null}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
};

/** The time, every second while `ticking`. */
const useNow = (ticking: boolean) => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  return ticking ? now : new Date();
};

export const IncomingPhone = () => {
  const me = useMe();
  const { calls, online, ringPlan } = usePhone();
  const unavailable = useUnavailable();
  const { active, dismissed } = usePhoneStore();
  const { active: inChatCall } = useCallStore();
  const { nameOf } = useChatNames();
  // One after another: whether it is my turn changes with the clock.
  const waiting = ringPlan?.mode === "order" && calls.some((other) => other.state === "ringing");
  const now = useNow(waiting);
  const offered = offeredPhoneCall(calls, me);
  if (offered && !active) {
    return (
      <Ringing
        key={`handed-${offered.id}`}
        call={offered}
        canAnswer={!inChatCall}
        handedBy={nameOf(offered.offeredBy ?? "")}
      />
    );
  }
  // Bitte nicht stören or away: nothing rings here; the others ring as if I were not there.
  if (unavailable.includes(me)) return null;
  const plan = ringPlan && withoutUnavailable(ringPlan, unavailable);
  const call = ringingPhoneCall(calls, me, dismissed, plan, now);
  if (!call || active) return null;
  // A colleague's call in the chat goes on; the phone still shows who rings, without answering.
  return <Ringing key={call.id} call={call} canAnswer={online && !inChatCall} />;
};
