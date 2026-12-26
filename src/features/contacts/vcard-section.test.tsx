import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import type { BookRef } from "@/contacts-core/queries";
import { m } from "@/paraglide/messages";
import { VCardSection } from "./vcard-section";

vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));

afterEach(cleanup);

const book = (id: string, over: Partial<BookRef> = {}): BookRef => ({
  key: `konto:${id}`,
  accountId: "konto",
  isPersonal: true,
  owner: "Jonas Weber",
  name: id,
  book: { id, name: id, isDefault: true } as BookRef["book"],
  mayWrite: true,
  ...over,
});

const section = (books: BookRef[]) => (
  <QueryClientProvider client={new QueryClient()}>
    <ToastProvider>
      <VCardSection books={books} />
    </ToastProvider>
  </QueryClientProvider>
);

const importButton = () => screen.getByRole("button", { name: m.contacts_import() });

it("importiert ins eigene Buch, auch wenn die Bücher erst nach dem Öffnen laden", () => {
  const { rerender } = render(section([]));
  expect(importButton()).toHaveProperty("disabled", true);
  // Ein geteiltes Buch ist zuerst da, das eigene danach.
  rerender(section([book("Lieferanten", { isPersonal: false })]));
  rerender(section([book("Lieferanten", { isPersonal: false }), book("Meine Kontakte")]));
  expect(importButton()).toHaveProperty("disabled", false);
  expect(screen.getByRole("combobox", { name: m.contacts_vcard_book() }).textContent).toContain(
    "Meine Kontakte",
  );
});
