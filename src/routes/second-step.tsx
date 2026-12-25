/** Die zweite Stufe einrichten (features/second-step): die einzige Seite für eine gesperrte Sitzung. */
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { SecondStepPage } from "@/features/second-step/setup-page";
import { z } from "@/lib/zod";

export const Route = createFileRoute("/second-step")({
  validateSearch: z.object({ redirect: z.string().optional().catch(undefined) }),
  beforeLoad: ({ context }) => {
    if (!context.client) throw redirect({ to: "/login" });
  },
  component: Page,
});

function Page() {
  const navigate = useNavigate();
  const { redirect: target } = Route.useSearch();
  return (
    <SecondStepPage
      onDone={() => void navigate({ to: target?.startsWith("/") ? target : "/", replace: true })}
    />
  );
}
