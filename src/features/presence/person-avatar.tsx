/** A colleague's avatar with the sign whether they can be reached. */
import { usePeople } from "@/directory/queries";
import { ColleagueAvatar } from "@/features/photos/colleague-avatar";
import { cn } from "@/lib/cn";
import { PresenceBadge } from "./presence-badge";
import { usePresence } from "./queries";

export const PersonAvatar = ({
  id,
  name,
  size,
  silent,
  className,
}: {
  id: string | null | undefined;
  name: string;
  size: number;
  /** See PresenceBadge. */
  silent?: boolean;
  className?: string;
}) => (
  <span className={cn("relative inline-flex shrink-0", className)}>
    <ColleagueAvatar id={id} name={name} size={size} />
    <PresenceBadge presence={usePresence(id)} avatar={size} silent={silent} />
  </span>
);

/** The same in the Firmenverwaltung, which knows people by their address; their name comes first. */
export const EmployeeAvatar = ({
  email,
  name,
  size,
}: {
  email: string;
  name: string;
  size: number;
}) => {
  const id = usePeople().find((person) => person.email === email)?.id;
  return (
    <span className="relative inline-flex shrink-0">
      <ColleagueAvatar email={email} name={name} size={size} />
      <PresenceBadge presence={usePresence(id)} avatar={size} silent />
    </span>
  );
};
