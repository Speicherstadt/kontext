/** A small button with only an icon, named by its label; also the trigger of a menu (`asChild`). */
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";

export const IconButton = ({
  label,
  ...props
}: Omit<ComponentProps<typeof Button>, "variant" | "size" | "title"> & { label: string }) => (
  <Button variant="ghost" size="iconSm" aria-label={label} title={label} {...props} />
);
