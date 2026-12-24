import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EmailDetail } from "@/jmap/types";
import { UnsubscribeButton } from "./unsubscribe";

vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/mail-core/actions", () => ({ useEmailActions: () => ({ remove: vi.fn() }) }));
vi.mock("@/mail-core/use-send-account", () => ({
  useSendAccount: () => ({ identities: [], mailboxes: [] }),
}));

const showButton = (...urls: string[]) => {
  const email = {
    id: "m1",
    from: [{ name: "Fachhandel Nord", email: "news@fachhandel.example" }],
    keywords: {},
    unsubscribe: urls,
    unsubscribePost: null,
  } as unknown as EmailDetail;
  render(<UnsubscribeButton accountId="a" mailboxId="i" email={email} />);
};

const openDialog = (...urls: string[]) => {
  showButton(...urls);
  fireEvent.click(screen.getByRole("button", { name: "Abbestellen" }));
  return screen.getByRole("dialog");
};

describe("UnsubscribeButton: Abmeldung auf einer Webseite", () => {
  afterEach(cleanup);

  it("nennt vor dem Öffnen den Host der Seite", () => {
    const text = openDialog("https://news.fachhandel.example/abmelden?id=1").textContent;
    expect(text).toContain("Der Link führt zu news.fachhandel.example");
  });

  it("liest den Host beim Öffnen des Dialogs mit vor", () => {
    // Ein Screenreader liest Titel und Beschreibung (`aria-describedby`), den Rest erst auf Suche.
    const dialog = openDialog("https://news.fachhandel.example/abmelden");
    const description = document.getElementById(dialog.getAttribute("aria-describedby") ?? "");
    expect(description?.textContent).toContain("Der Link führt zu news.fachhandel.example");
  });

  it("hebt einen auffälligen Host hervor", () => {
    openDialog("http://192.0.2.10/abmelden");
    expect(screen.getByText("192.0.2.10").className).toContain("text-danger");
    cleanup();
    openDialog("https://news.fachhandel.example/abmelden");
    expect(screen.getByText("news.fachhandel.example").className).not.toContain("text-danger");
  });

  it("nennt keinen Host, wenn die Abmeldung per Mail geht", () => {
    expect(openDialog("mailto:abmelden@fachhandel.example").textContent).not.toContain("führt zu");
  });
});

describe("UnsubscribeButton: Einträge, die sich nicht lesen lassen", () => {
  afterEach(cleanup);

  it("zeigt kein „Abbestellen“, wenn kein Eintrag brauchbar ist", () => {
    showButton("mailto:%", "https://[");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("nimmt den nächsten brauchbaren Eintrag", () => {
    const text = openDialog("mailto:%", "https://news.fachhandel.example/abmelden").textContent;
    expect(text).toContain("Der Link führt zu news.fachhandel.example");
  });
});
