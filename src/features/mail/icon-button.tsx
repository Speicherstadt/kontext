/** Ein kleiner Knopf nur mit Icon, benannt durch `label`; auch als Auslöser eines Menüs. */
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";

export const IconButton = ({
  label,
  ...props
}: Omit<ComponentProps<typeof Button>, "variant" | "size" | "title"> & { label: string }) => (
  <Button variant="ghost" size="iconSm" aria-label={label} title={label} {...props} />
);
