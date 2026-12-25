/** „Nicht senden“, wenn Stalwart die Unterhaltung nach dem Planen zusammengelegt hat (#726). */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { copyMark } from "@/lib/copy-mark";
import { useTakeBack } from "./take-back";

const app = vi.hoisted(() => ({ client: {}, navigate: vi.fn(async () => undefined) }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => app.navigate }));
vi.mock("@/auth/auth", () => ({ useClient: () => app.client }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/directory/queries", () => ({ useMe: () => "jonas" }));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

it("öffnet den Entwurf unter der neuen Kennung und entfernt die Kopie, die die alte trägt", async () => {
  const destroyed: string[] = [];
  app.client = {
    request: async () => [["EmailSubmission/set", { updated: { s1: null } }, "c"]],
    call: async (name: string, args: { filter: { hasKeyword: string }; destroy?: string[] }) => {
      if (name === "Email/query")
        return { ids: args.filter.hasKeyword === copyMark("info", "caaaaaar") ? ["copy"] : [] };
      destroyed.push(...(args.destroy ?? []));
      return {};
    },
  };
  const { result } = renderHook(useTakeBack, { wrapper });
  const held = { submissionId: "s1", emailId: "caaaaaar" };
  await result.current("info", held, "drafts", "buaaaaar");
  expect(destroyed).toEqual(["copy"]);
  expect(app.navigate).toHaveBeenCalledWith(
    expect.objectContaining({ search: { compose: "draft", email: "buaaaaar" } }),
  );
});
