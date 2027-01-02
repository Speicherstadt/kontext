/**
 * Die Bereiche als Sprungziele. Eine eigene Datei, damit die Suche sie gleich beim Öffnen zeigt und
 * nicht erst mit den nachgeladenen Treffern (hits.ts).
 */
import { useNavigate } from "@tanstack/react-router";
import { Settings, ShieldUser } from "lucide-react";
import { useAdminNav, usePhoneApps } from "@/components/shell/nav-items";
import { containsWords } from "@/lib/contains-words";
import { m } from "@/paraglide/messages";
import type { Group } from "./hit";

/** Ohne Suchtext alle. */
export const useAreas = (text: string): Group => {
  const navigate = useNavigate();
  const apps = usePhoneApps().map(({ to, label, icon }) => ({ to, label: label(), icon }));
  const admin = useAdminNav();
  const areas = [
    ...apps,
    ...(admin ? [{ to: "/admin" as const, label: m.nav_admin(), icon: ShieldUser }] : []),
    { to: "/settings" as const, label: m.nav_settings(), icon: Settings },
  ];
  return {
    id: "areas",
    label: m.search_all_areas(),
    hits: areas
      .filter(({ label }) => !text || containsWords(label, text))
      .map(({ to, label, icon }) => ({
        id: `area-${to}`,
        title: label,
        icon,
        terms: text.split(/\s+/),
        open: () => navigate({ to }),
      })),
  };
};
