/** A colleague's avatar with the sign whether they can be reached. */
import { usePeople } from "@/directory/queries";
import { ColleagueAvatar } from "@/features/photos/colleague-avatar";
import { cn } from "@/lib/cn";
import { presenceText } from "@/lib/presence";
import { PresenceBadge } from "./presence-badge";
import { usePresence } from "./queries";

/** The sign is not read out: PresenceText says it after the name, where no text beside it does. */
export const PersonAvatar = ({
  id,
  name,
  size,
  className,
}: {
  id: string | null | undefined;
  name: string;
  size: number;
  className?: string;
}) => (
  <span
    className={cn("relative inline-flex shrink-0", className)}
    style={{ width: size, height: size }}
  >
    <ColleagueAvatar id={id} name={name} size={size} />
    <PresenceBadge presence={usePresence(id)} avatar={size} />
  </span>
);

/** What the sign says, for screen readers; stands right after the name. */
export const PresenceText = ({ id }: { id: string | null | undefined }) => {
  const presence = usePresence(id);
  return presence ? <span className="sr-only">, {presenceText(presence, new Date())}</span> : null;
};

/** The Firmenverwaltung knows people by their address. */
const useIdOf = (email: string) => usePeople().find((person) => person.email === email)?.id;

export const EmployeeAvatar = ({
  email,
  name,
  size,
}: {
  email: string;
  name: string;
  size: number;
}) => {
  const presence = usePresence(useIdOf(email));
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <ColleagueAvatar email={email} name={name} size={size} />
      <PresenceBadge presence={presence} avatar={size} />
    </span>
  );
};

export const EmployeePresence = ({ email }: { email: string }) => (
  <PresenceText id={useIdOf(email)} />
);
