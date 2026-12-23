import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, it, vi } from "vitest";
import { m } from "@/paraglide/messages";
import { ConnectDialog } from "./external-dialogs";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));

afterEach(cleanup);

describe("Fremdes Postfach verbinden", () => {
  it("beschreibt die Auswahl des Anbieters durch den Hinweis zu ihm", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ConnectDialog onClose={vi.fn()} />
      </QueryClientProvider>,
    );
    screen.getByRole("combobox", {
      name: m.company_sync_provider(),
      description: m.company_sync_hint_gmail(),
    });
  });
});
