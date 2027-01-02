import { createFileRoute, redirect } from "@tanstack/react-router";
import { isCompanySection, settingsSections } from "@/features/settings/sections";
import { SettingsPage } from "@/features/settings/settings-page";
import { z } from "@/lib/zod";

export const Route = createFileRoute("/_app/settings")({
  validateSearch: z.object({
    section: z.enum(settingsSections).optional().catch(undefined),
    /** Gelöschte Elemente: the account to show first (from that account's trash). */
    account: z.string().max(64).optional().catch(undefined),
  }),
  // Bis 0.2.4 stand die Verwaltung in den Einstellungen: Lesezeichen und Links darauf gelten weiter.
  beforeLoad: ({ search: { section } }) => {
    if (section && isCompanySection(section))
      throw redirect({ to: "/admin", search: { section }, replace: true });
  },
  component: SettingsRoute,
});

function SettingsRoute() {
  return <SettingsPage area="own" section={Route.useSearch().section} />;
}
