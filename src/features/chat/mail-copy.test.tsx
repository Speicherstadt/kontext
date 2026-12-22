/** Die Kopie einer Mail im Chat zeigt ihren Inhalt wie jede Mail: im selben Frame, Links geprüft. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LINK_WARNING } from "@/lib/link-check";
import { follows, framedLink, loadFrames, pointAt } from "@/test-frames";
import { MailCopyDialog } from "./mail-copy";

vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/components/theme/use-theme", () => ({ useTheme: () => ({ theme: "light" }) }));

const onClose = vi.fn();

const open = async (kind: "html" | "text", body: string) => {
  const copy = { kind, body, subject: "Angebot", from: "a@b.example", to: "c@d.example", cc: "" };
  const json = async () => ({ ...copy, receivedAt: "2026-10-24T08:00:00Z" });
  vi.stubGlobal("fetch", async () => ({ ok: true, json }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MailCopyDialog copyId="k1" onClose={onClose} />
    </QueryClientProvider>,
  );
  return screen.findByTitle("Inhalt der Mail");
};

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  loadFrames();
});
afterEach(() => {
  cleanup();
  onClose.mockClear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("MailCopyDialog", () => {
  it("markiert einen auffälligen Link und fragt vor ihm nach", async () => {
    const frame = await open("html", `<a href="https://b.example/login">https://a.example</a>`);
    const link = framedLink(frame, "https://a.example");
    expect(link.hasAttribute(LINK_WARNING)).toBe(true);
    expect(follows(link, "click")).toBe(false);
    const question = await screen.findByRole("dialog", { name: "Link öffnen?" });
    expect(question.textContent).toContain("b.example");
    // Escape schließt die Rückfrage, die Mail bleibt offen.
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Link öffnen?" })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("zeigt Ziel und Menü eines gewöhnlichen Links und öffnet ihn sofort", async () => {
    const frame = await open("text", "Plan: https://portal.example/plan");
    const link = framedLink(frame, "https://portal.example/plan");
    expect(follows(link, "click")).toBe(true);
    pointAt(link);
    expect(screen.getByText("portal.example")).toBeTruthy();
    expect(follows(link, "contextmenu")).toBe(false);
    expect(await screen.findByRole("menu")).toBeTruthy();
  });

  it("führt weiter keine Skripte aus", async () => {
    const frame = await open("html", "<p>Hallo</p><script>1</script>");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-scripts");
    expect(frame.getAttribute("srcdoc")).not.toContain("<script");
  });
});
