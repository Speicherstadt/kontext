/** Wo ein Bereich mit Shift in den Kontakten beginnt (#752). */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { MouseEvent, ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import type { Contact } from "@/contacts-core/queries";
import { ContactsPage } from "./contacts-page";

vi.mock("@/components/restored-place", () => ({ useLeaveMissing: () => undefined }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  Link: ({ children, onClick }: { children: ReactNode; onClick?: (e: MouseEvent) => void }) => (
    // biome-ignore lint/a11y/useValidAnchor: steht für den Link des Routers
    <a href="#t" onClick={onClick}>
      {children}
    </a>
  ),
}));
const cards = vi.hoisted(() =>
  ["Anna", "Berta", "Clara", "Dora", "Team"].map((full) => ({
    id: full,
    accountId: "a",
    name: { full },
    kind: full === "Team" ? "group" : undefined,
  })),
);
vi.mock("@/contacts-core/queries", async (original) => ({
  ...(await original<object>()),
  useContacts: () => ({ data: cards as unknown as Contact[], books: [], isPending: false }),
  useContactsAccountId: () => "a",
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/features/photos/colleague-avatar", () => ({ ColleagueAvatar: () => null }));
vi.mock("./contact-actions", () => ({ useContactActions: () => ({ groups: [] }) }));
vi.mock("./move-menu", () => ({ MoveMenu: () => null }));
vi.mock("./contact-views", () => ({ ContactViews: () => null }));
vi.mock("./books-dialog", () => ({ BooksDialog: () => null }));
vi.mock("./contact-menu", () => ({ contactMenu: () => () => null }));
vi.mock("./contact-detail", () => ({ ContactDetail: () => null }));
vi.mock("./group-detail", () => ({ GroupDetail: () => null }));
vi.stubGlobal("matchMedia", (q: string) => ({
  matches: q.includes("min-width"),
  addEventListener() {},
  removeEventListener() {},
}));
afterEach(cleanup);
const ui = (id?: string) => (
  <ConfirmProvider>
    <ContactsPage search={{ id }} />
  </ConfirmProvider>
);
const box = (n: string) =>
  screen.getByRole("checkbox", { name: `${n} auswählen` }) as HTMLInputElement;
const link = (n: string) => box(n).closest("li")!.querySelector("a")!;
const picked = () => ["Anna", "Berta", "Clara", "Dora"].filter((n) => box(n).checked);

it("erneuter Klick auf den offenen Kontakt: der Bereich beginnt dort", () => {
  render(ui("Anna"));
  fireEvent.click(box("Dora"));
  fireEvent.click(link("Anna"));
  fireEvent.click(box("Berta"), { shiftKey: true });
  expect(picked()).toEqual(["Anna", "Berta", "Dora"]);
});
it("zurück zum vorher offenen Kontakt: der Bereich beginnt dort", () => {
  const { rerender } = render(ui("Anna"));
  fireEvent.click(box("Dora"));
  fireEvent.click(link("Clara"));
  rerender(ui("Clara"));
  fireEvent.click(link("Anna"));
  rerender(ui("Anna"));
  fireEvent.click(box("Berta"), { shiftKey: true });
  expect(picked()).toEqual(["Anna", "Berta", "Dora"]);
});
it("anderer Kontakt geöffnet: der Bereich beginnt dort", () => {
  const { rerender } = render(ui("Anna"));
  fireEvent.click(box("Dora"));
  rerender(ui("Clara"));
  fireEvent.click(box("Berta"), { shiftKey: true });
  expect(picked()).toEqual(["Berta", "Clara", "Dora"]);
});
it("offene Gruppe: der Bereich beginnt bei der zuletzt gewählten Person", () => {
  const { rerender } = render(ui("Anna"));
  fireEvent.click(box("Dora"));
  rerender(ui("Team"));
  fireEvent.click(box("Clara"), { shiftKey: true });
  expect(picked()).toEqual(["Clara", "Dora"]);
});
it("nach dem Ankreuzen beginnt der Bereich dort, nicht beim offenen Kontakt", () => {
  render(ui("Anna"));
  fireEvent.click(box("Dora"));
  fireEvent.click(box("Berta"), { shiftKey: true });
  expect(picked()).toEqual(["Berta", "Clara", "Dora"]);
});
it("ohne gewählte Person beginnt der Bereich beim geöffneten Kontakt", () => {
  render(ui("Anna"));
  fireEvent.click(box("Clara"), { shiftKey: true });
  expect(picked()).toEqual(["Anna", "Berta", "Clara"]);
});
