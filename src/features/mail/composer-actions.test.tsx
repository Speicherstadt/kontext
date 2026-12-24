import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ComposerActions } from "./composer-actions";

afterEach(cleanup);

const bar = (sending: boolean, on: Partial<ComponentProps<typeof ComposerActions>> = {}) => (
  <TooltipProvider>
    <ComposerActions
      receipt={false}
      onReceipt={vi.fn()}
      delivery={false}
      onDelivery={vi.fn()}
      followUp={null}
      onFollowUp={vi.fn()}
      encrypt={false}
      onEncrypt={vi.fn()}
      encryptBlocked={null}
      encryptNote=""
      linkChoice={null}
      linkDays={null}
      onLinkDays={vi.fn()}
      sign={false}
      onSign={vi.fn()}
      signWith="pgp"
      sending={sending}
      canSend
      onSendLater={vi.fn()}
      savedAt={null}
      onAttach={vi.fn()}
      attachMore={<button type="button">Aus Dokumenten</button>}
      onSaveDraft={vi.fn()}
      onDiscard={vi.fn()}
      {...on}
    />
  </TooltipProvider>
);

const reminder = { followUp: new Date("2030-01-07T08:00:00") };

/** Die Namen der Knöpfe und Auswahlen, die sich gerade bedienen lassen. */
const usable = () =>
  [...screen.getAllByRole("button"), ...screen.getAllByRole("combobox")]
    .filter((control) => control.matches(":enabled"))
    .map((control) => control.getAttribute("aria-label") ?? control.textContent);

it("sperrt während des Versands jeden Knopf der Leiste und gibt ihn danach wieder frei", () => {
  const { rerender } = render(bar(true, reminder));
  expect(usable()).toEqual([]);

  // Der Versand ist gescheitert: Die Mail steht noch da.
  rerender(bar(false, reminder));
  expect(usable()).toEqual(expect.arrayContaining(["Verwerfen", "Datei anhängen"]));
  expect(usable()).toHaveLength(11);
});

it("setzt den Fokus nach einem gescheiterten Versand auf „Senden“", () => {
  const { rerender } = render(bar(false));
  rerender(bar(true));
  expect(document.activeElement).toBe(document.body);
  rerender(bar(false));
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Senden" }));
});

it("lässt den Fokus nach einem gescheiterten Versand, wo er inzwischen steht", () => {
  const field = document.body.appendChild(document.createElement("input"));
  const { rerender } = render(bar(true));
  field.focus();
  rerender(bar(false));
  expect(document.activeElement).toBe(field);
  field.remove();
});

it("zeigt im Menü der breiten Leiste nur die seltenen Schalter, in der schmalen alle", () => {
  render(bar(false));
  const items = (trigger: HTMLElement) => {
    fireEvent.keyDown(trigger, { key: "Enter" });
    const names = [...screen.getByRole("menu").querySelectorAll('[role^="menuitem"]')].map((item) =>
      item.textContent?.trim(),
    );
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    return names;
  };
  const [narrow, wide] = screen.getAllByRole("button", { name: "Weitere Aktionen" });
  const rare = [
    "Lesebestätigung anfordern",
    "Zustellbestätigung anfordern",
    expect.stringMatching(/^Erinnern, wenn keine Antwort kommt.*Posteingang/),
  ];
  expect(items(wide!)).toEqual(rare);
  expect(items(narrow!)).toEqual([
    ...rare,
    "Vertraulich senden",
    "Unterschreiben",
    "Als Entwurf speichern",
  ]);
});

it("nennt im Namen von „Weitere Aktionen“, was darin an ist", () => {
  render(bar(false, { ...reminder, delivery: true, encrypt: true }));
  const names = screen
    .getAllByRole("button", { name: /^Weitere Aktionen/ })
    .map((button) => button.getAttribute("aria-label"));
  const rare = "Zustellbestätigung anfordern, Erinnern, wenn keine Antwort kommt";
  // Schmal steht „Vertraulich senden“ mit im Menü, breit zeigt es sein eigener Knopf.
  expect(names).toEqual([
    `Weitere Aktionen, an: ${rare}, Vertraulich senden`,
    `Weitere Aktionen, an: ${rare}`,
  ]);
});
