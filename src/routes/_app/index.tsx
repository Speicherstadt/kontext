import { createFileRoute, redirect } from "@tanstack/react-router";
import { openWith } from "@/components/shell/open-with";

export const Route = createFileRoute("/_app/")({
  beforeLoad: () => {
    throw redirect({ to: openWith.read() });
  },
});
