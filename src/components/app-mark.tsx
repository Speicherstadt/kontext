/** Icon and name of this instance: in the app bar, and at the head of the pages outside the app. */
import { useAppIdentity } from "@/app-identity/queries";
import { iconAt } from "@/app-identity/shown";
import type { AppColor } from "@/lib/app-identity";
import { cn } from "@/lib/cn";

/** The icon alone; a picture beside the name or the app's entries, so silent for screen readers. */
export const AppIcon = ({ color, className }: { color: AppColor; className: string }) => (
  <img src={iconAt(color, "favicon.svg")} alt="" className={cn("shrink-0", className)} />
);

export const AppMark = () => {
  const { name, color } = useAppIdentity();
  return (
    <div className="flex items-center gap-3">
      <AppIcon color={color} className="size-9" />
      <span className="min-w-0 text-[18px] font-semibold break-words">{name}</span>
    </div>
  );
};
