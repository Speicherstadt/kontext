import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LINK_WARNING } from "@/lib/link-check";
import { follows, framedLink, loadFrames, pointAt } from "@/test-frames";
import { SecureContentView } from "./secure-view";

const theme = vi.hoisted(() => ({ current: "light" }));
vi.mock("@/components/theme/use-theme", () => ({ useTheme: () => ({ theme: theme.current }) }));

/** Ohne Konto, Router und Anmeldung, wie auf der Seite für Empfänger ohne Kontext. */
const show = (content: { html?: string; text?: string }) => {
  render(
    <SecureContentView
      content={{
        subject: "Unterlagen",
        html: "",
        text: "",
        attachments: [],
        sentAt: "2026-10-01T08:00:00Z",
        ...content,
      }}
      replies={[]}
      sender="Jonas Weber"
    />,
  );
  return screen.getByTitle("Inhalt der Mail");
};

const HTML =
  `<p><a href="https://b.example/login">https://a.example</a></p>` +
  `<p><a href="https://portal.example/rechnung">Rechnung ansehen</a></p>`;

describe("SecureContentView: Links wie in jeder Mail", () => {
  beforeEach(loadFrames);
  afterEach(() => {
    cleanup();
    theme.current = "light";
    vi.restoreAllMocks();
  });

  it("markiert einen auffälligen Link und fragt mit der echten Domain nach", async () => {
    const link = framedLink(show({ html: HTML }), "https://a.example");
    expect(link.hasAttribute(LINK_WARNING)).toBe(true);
    expect(follows(link, "click")).toBe(false);
    const dialog = await screen.findByRole("dialog", { name: "Link öffnen?" });
    expect(dialog.textContent).toContain("b.example");
  });

  // --danger in styles.css, hell und dunkel; jsdom gibt Farben als rgb() zurück.
  it.each([
    ["hellen", "light", "rgb(185, 28, 28)"],
    ["dunklen", "dark", "rgb(248, 113, 113)"],
  ])("markiert ihn im %s Farbmodus mit dessen Rot", (_name, mode, danger) => {
    theme.current = mode;
    const link = framedLink(show({ html: HTML }), "https://a.example");
    expect(link.style.textDecoration).toContain(danger);
  });

  it("öffnet einen gewöhnlichen Link sofort und zeigt sein Ziel in der Statuszeile", () => {
    const link = framedLink(show({ html: HTML }), "Rechnung ansehen");
    pointAt(link);
    expect(screen.getByText("portal.example")).toBeTruthy();
    expect(follows(link, "click")).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("öffnet das Menü für einen Link mit seiner Domain", async () => {
    const link = framedLink(show({ html: HTML }), "Rechnung ansehen");
    expect(follows(link, "contextmenu")).toBe(false);
    expect(await screen.findByRole("menu", { name: "Link zu portal.example" })).toBeTruthy();
  });

  it("prüft auch die Links einer Nachricht ohne HTML", async () => {
    const address = "https://bank.example@evil.example/";
    const link = framedLink(show({ text: `Hier: ${address}` }), address);
    expect(follows(link, "click")).toBe(false);
    expect(await screen.findByRole("dialog", { name: "Link öffnen?" })).toBeTruthy();
  });
});
