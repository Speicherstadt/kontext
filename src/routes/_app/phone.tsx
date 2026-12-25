import { createFileRoute } from "@tanstack/react-router";
import { PhonePage } from "@/features/phone/phone-page";
import { z } from "@/lib/zod";

export const Route = createFileRoute("/_app/phone")({
  validateSearch: z.object({
    /** Nur die verpassten Anrufe, oder die Auswertung. */
    calls: z.enum(["missed", "stats"]).optional().catch(undefined),
    /** Der Anruf, um den es geht (von der Startseite): er steht im Blick und ist getönt. */
    call: z.string().optional().catch(undefined),
  }),
  component: PhoneRoute,
});

function PhoneRoute() {
  return <PhonePage search={Route.useSearch()} />;
}
