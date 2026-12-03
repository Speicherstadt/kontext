/** Telephony across the whole app: the ring of a phone call and the panel of the one I am in. */
import { lazy, Suspense, useState } from "react";
import { IncomingPhone } from "./incoming-phone";
import type { FollowUp } from "./phone-follow-up";
import { usePhoneStore } from "./phone-store";
import { usePhone } from "./queries";

const PhonePanel = lazy(async () => ({ default: (await import("./phone-panel")).PhonePanel }));

const PhoneFollowUpDialog = lazy(async () => ({
  default: (await import("./phone-follow-up")).PhoneFollowUpDialog,
}));

export const PhoneHost = () => {
  const { enabled, allowed } = usePhone();
  const { active } = usePhoneStore();
  const [followUp, setFollowUp] = useState<FollowUp | null>(null);
  if (!enabled || !allowed) return null;
  return (
    <>
      <IncomingPhone />
      {active ? (
        <Suspense fallback={null}>
          <PhonePanel key={active.callId} active={active} open={setFollowUp} />
        </Suspense>
      ) : null}
      {followUp ? (
        <Suspense fallback={null}>
          <PhoneFollowUpDialog followUp={followUp} close={() => setFollowUp(null)} />
        </Suspense>
      ) : null}
    </>
  );
};
