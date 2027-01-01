import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useAdminRight } from "@/company-core/queries";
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
  const { section } = Route.useSearch();
  const denied = useAdminRight() === false;
  // Ohne das Recht wäre die Übersicht leer. Ein Link auf einen Bereich sagt dort, was fehlt.
  if (denied && !section) return <Navigate to="/settings" search={{}} replace />;
  return <SettingsPage area="company" section={section} />;
}
