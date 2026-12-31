import { createFileRoute } from "@tanstack/react-router";
import { companySections } from "@/features/settings/sections";
import { SettingsPage } from "@/features/settings/settings-page";
import { z } from "@/lib/zod";

export const Route = createFileRoute("/_app/admin")({
  validateSearch: z.object({
    section: z.enum(companySections).optional().catch(undefined),
  }),
  component: AdminRoute,
});

function AdminRoute() {
  return <SettingsPage area="company" section={Route.useSearch().section} />;
}
