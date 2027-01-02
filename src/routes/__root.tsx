import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Outlet, useLocation } from "@tanstack/react-router";
import { useShowAppIdentity } from "@/app-identity/queries";
import { useApplyTheme } from "@/components/theme/use-theme";
import type { JmapClient } from "@/jmap/client";
import { PwaStatus } from "@/pwa/pwa-status";
import { opensApp } from "@/shell/start-screen";

export type RouterContext = { client: JmapClient | null; queryClient: QueryClient };

export const Route = createRootRouteWithContext<RouterContext>()({
  component: Root,
});

function Root() {
  useApplyTheme();
  useShowAppIdentity();
  return (
    <>
      <Outlet />
      <PwaStatus inApp={opensApp(useLocation().pathname)} />
    </>
  );
}
