import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { NewMaskedEmailForm } from "./masked-email-form";

vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));

afterEach(cleanup);

// Vor #500 stand die Meldung im Label und war Teil des Namens; jetzt beschreibt sie das Feld, so
// liest ein Screenreader sie beim Fokus weiter mit (aria-errormessage allein meist nicht).
it("reads why the start of the address is not taken with the field (#500)", () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NewMaskedEmailForm onCreated={() => undefined} />
    </QueryClientProvider>,
  );
  const prefix = screen.getByRole("textbox", {
    name: "Anfang der Adresse (optional)",
    description: "Buchstaben, Ziffern und _; leer wählt der Mailserver zufällig.",
  });
  fireEvent.change(prefix, { target: { value: "shop.de" } });
  expect(prefix.getAttribute("aria-invalid")).toBe("true");
  screen.getByRole("textbox", {
    name: "Anfang der Adresse (optional)",
    description: "Nur Buchstaben, Ziffern und _, höchstens 64 Zeichen, nicht mit _ am Anfang.",
  });
});
