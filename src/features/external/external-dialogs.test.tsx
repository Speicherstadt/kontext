import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { m } from "@/paraglide/messages";
import { ConnectDialog } from "./external-dialogs";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));

// jsdom hat beides nicht; Radix Select ruft es beim Öffnen der Liste auf.
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.scrollIntoView ??= () => undefined;

afterEach(cleanup);

const open = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConnectDialog onClose={vi.fn()} />
    </QueryClientProvider>,
  );

describe("Fremdes Postfach verbinden", () => {
  it("beschreibt die Auswahl des Anbieters durch den Hinweis zu ihm", () => {
    open();
    screen.getByRole("combobox", {
      name: m.company_sync_provider(),
      description: m.company_sync_hint_gmail(),
    });
  });

  it("lässt bei einem Anbieter ohne Hinweis keine Beschreibung und keinen Verweis zurück", () => {
    open();
    const provider = screen.getByRole("combobox", { name: m.company_sync_provider() });
    fireEvent.keyDown(provider, { key: "Enter" });
    fireEvent.click(screen.getByRole("option", { name: "IONOS" }));
    const chosen = screen.getByRole("combobox", {
      name: m.company_sync_provider(),
      description: "",
    });
    expect(chosen.getAttribute("aria-describedby")).toBeNull();
  });
});
