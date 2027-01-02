/**
 * Am Handy zurück zur Übersicht eines Bereichs, über der offenen Seite. `exact`, weil der Router
 * den Link sonst immer für aktiv hält und `aria-current` setzt: Er übergeht Suchwerte, die nur in
 * der Adresse stehen.
 */
import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";

export const BackLink = ({
  to,
  children,
}: {
  to: "/contacts" | "/secure" | "/settings" | "/admin";
  children: string;
}) => (
  <Link
    to={to}
    search={{}}
    activeOptions={{ exact: true }}
    className="tap-area flex items-center gap-1 text-[14px] text-muted no-underline md:hidden"
  >
    <ChevronLeft size={20} /> {children}
  </Link>
);
