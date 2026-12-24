import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, it, vi } from "vitest";
import { m } from "@/paraglide/messages";
import { DeputySection } from "./deputy-section";

vi.mock("@/directory/queries", () => ({ useColleagues: () => ({ colleagues: [] }) }));
vi.mock("./deputy-queries", () => ({
  useDeputyObjects: () => ({ data: undefined, isPending: true }),
  useApplyDeputy: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));

afterEach(cleanup);

describe("Vertretung", () => {
  it("beschreibt die Stufe durch ihre Erklärung, nicht durch den Namen", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DeputySection />
      </QueryClientProvider>,
    );
    screen.getByRole("combobox", {
      name: m.deputy_level(),
      description: m.deputy_levels_hint(),
    });
  });
});
