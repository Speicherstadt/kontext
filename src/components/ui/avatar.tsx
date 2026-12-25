import { useState } from "react";
import { cn } from "@/lib/cn";
import { initials } from "@/lib/format";

/**
 * A person's photo when there is one (features/photos), else the logo of their company, else their
 * initials. A person is round, a company a square: one sees at a glance which of the two it is.
 */
export const Avatar = ({
  name,
  photo,
  logo,
  size = 32,
  className,
}: {
  name: string;
  photo?: string;
  logo?: string;
  size?: number;
  className?: string;
}) => {
  // A picture that does not load (removed meanwhile, offline) falls back to the initials.
  const [failed, setFailed] = useState<string | null>(null);
  const picture = photo ?? logo;
  const shown = picture && failed !== picture ? picture : undefined;
  const isLogo = Boolean(shown && !photo);
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size / 3)) }}
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden border border-border font-medium",
        // Logos are made for white, also in the dark theme and with forced colours.
        isLogo ? "rounded-md bg-white forced-color-adjust-none" : "rounded-full bg-subtle",
        className,
      )}
    >
      {shown ? (
        <img
          src={shown}
          alt=""
          draggable={false}
          onError={() => setFailed(shown)}
          className={cn("size-full", isLogo ? "object-contain p-0.5" : "object-cover")}
        />
      ) : (
        initials(name)
      )}
    </span>
  );
};
