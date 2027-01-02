import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type FormEvent, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EmailAddress } from "@/jmap/types";
import type { Suggestion } from "@/lib/groups";
import { RecipientField } from "@/mail-core/recipient-field";

/** The domains inside while the hint "Extern" is on; null while it is off. */
const hint = vi.hoisted(() => ({ inside: null as string[] | null }));
vi.mock("@/mail-core/external-hint", () => ({ useInsideDomains: () => hint.inside }));

const petra = { name: "Petra Keller", email: "petra@keller.test" };
const richter = { name: "Bestellannahme Richter", email: "bestellung@richter.test" };
const suggestions: Suggestion[] = [
  { name: "Lieferanten", email: "gruppe:lieferanten", members: [petra, richter] },
  petra,
  richter,
];

/** Keeps its value itself, so a removed chip really goes away. */
const TwoRecipients = ({ boxed }: { boxed?: boolean }) => {
  const [value, setValue] = useState<EmailAddress[]>([petra, richter]);
  return (
    <RecipientField label="An" value={value} onChange={setValue} suggestions={[]} boxed={boxed} />
  );
};

const setup = (value: EmailAddress[] = []) => {
  const onChange = vi.fn();
  render(<RecipientField label="An" value={value} onChange={onChange} suggestions={suggestions} />);
  return { onChange, input: screen.getByRole("combobox", { name: "An" }) };
};

afterEach(() => {
  cleanup();
  hint.inside = null;
});

describe("RecipientField", () => {
  it("suggests contacts while typing and adds the picked one", () => {
    const { onChange, input } = setup();
    fireEvent.change(input, { target: { value: "kel" } });
    const option = screen.getByRole("option", { name: /Petra Keller/ });
    act(() => {
      fireEvent.mouseDown(option);
    });
    expect(onChange).toHaveBeenCalledWith([petra]);
  });

  it("im Kasten setzen Rand und Beschriftung den Cursor ins Feld, ein Klick auf eine Adresse nicht", () => {
    render(<TwoRecipients boxed />);
    const input = screen.getByRole("combobox", { name: "An" });
    fireEvent.mouseDown(screen.getByText("Petra Keller"));
    expect(document.activeElement).not.toBe(input);
    // Ein Rechtsklick öffnet nur das Menü.
    fireEvent.mouseDown(input.parentElement!, { button: 2 });
    expect(document.activeElement).not.toBe(input);
    // Ohne preventDefault nähme der Browser den Fokus gleich wieder weg.
    expect(fireEvent.mouseDown(input.parentElement!)).toBe(false);
    expect(document.activeElement).toBe(input);
    expect(screen.getByText("An").closest("label")?.htmlFor).toBe(input.id);
  });

  describe("removing an address with its ×", () => {
    const remove = (detail: number) => {
      render(<TwoRecipients />);
      const button = screen.getByRole("button", { name: /petra@keller\.test/ });
      button.focus();
      fireEvent.click(button, { detail });
      expect(screen.queryByRole("button", { name: /petra@keller\.test/ })).toBeNull();
    };
    const pointer = (coarse: boolean) =>
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: coarse && query === "(pointer: coarse)",
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }));
    afterEach(() => vi.unstubAllGlobals());

    it("goes on in the field, with the mouse and the keyboard", () => {
      pointer(false);
      remove(1);
      expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "An" }));
    });

    it("does not open the on-screen keyboard after a tap", () => {
      pointer(true);
      remove(1);
      expect(document.activeElement).not.toBe(screen.getByRole("combobox", { name: "An" }));
    });

    it("goes on in the field with a keyboard on a tablet", () => {
      pointer(true);
      remove(0);
      expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "An" }));
    });
  });

  describe("Enter in the empty field of a dialog", () => {
    const inForm = (boxed: boolean) => {
      const submit = vi.fn((event: FormEvent) => event.preventDefault());
      render(
        <form onSubmit={submit}>
          <TwoRecipients boxed={boxed} />
          <button type="submit">Speichern</button>
        </form>,
      );
      return submit;
    };

    it.each(["{Enter}{Enter}", "{Enter>3/}"])(
      "does not save after removing an address: %s",
      async (keys) => {
        const submit = inForm(true);
        screen.getByRole("button", { name: /petra@keller\.test/ }).focus();
        await userEvent.keyboard(keys);
        expect(screen.queryByRole("button", { name: /petra@keller\.test/ })).toBeNull();
        expect(submit).not.toHaveBeenCalled();
      },
    );

    it("does not save after typing an address", async () => {
      const submit = inForm(true);
      await userEvent.type(
        screen.getByRole("combobox", { name: "An" }),
        "neu@keller.test{Enter}{Enter}",
      );
      expect(screen.getByRole("button", { name: /neu@keller\.test/ })).toBeTruthy();
      expect(submit).not.toHaveBeenCalled();
    });

    it("stays unused in the composer, which goes on to the next field with it", () => {
      inForm(false);
      // fireEvent returns false once the default is prevented.
      expect(
        fireEvent.keyDown(screen.getByRole("combobox", { name: "An" }), { key: "Enter" }),
      ).toBe(true);
    });
  });

  it("adds all members when a group is picked", () => {
    const { onChange, input } = setup();
    fireEvent.change(input, { target: { value: "liefer" } });
    expect(screen.getByRole("option", { name: /Gruppe · 2 Kontakte/ })).toBeTruthy();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith([petra, richter]);
  });

  it("turns a typed address into a chip and skips the ones already there", () => {
    const { onChange, input } = setup([petra]);
    fireEvent.change(input, { target: { value: "neu@kunde.test" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith([petra, { name: null, email: "neu@kunde.test" }]);
    onChange.mockClear();
    fireEvent.change(input, { target: { value: "kel" } });
    expect(screen.queryByRole("option", { name: /Petra Keller/ })).toBeNull();
  });

  it("removes the last chip with backspace in an empty field", () => {
    const { onChange, input } = setup([petra, richter]);
    fireEvent.keyDown(input, { key: "Backspace" });
    expect(onChange).toHaveBeenCalledWith([petra]);
  });

  it("boxed, shows its label above and the hint while empty", () => {
    render(
      <RecipientField
        boxed
        label="Teilnehmer"
        placeholder="Name oder E-Mail-Adresse"
        value={[]}
        onChange={vi.fn()}
        suggestions={suggestions}
      />,
    );
    expect(screen.getByText("Teilnehmer")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Teilnehmer" }).getAttribute("placeholder")).toBe(
      "Name oder E-Mail-Adresse",
    );
  });

  it("keeps Enter on half-typed text from submitting the form around it", () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: "anna" } });
    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    input.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
  });

  describe("with the hint „Extern“", () => {
    const anna = { name: "Anna Weber", email: "anna@weber.test" };
    const steuer = { name: "Kanzlei Braun", email: "info@braun-steuer.test" };

    it("marks external chips, not colleagues or partners", () => {
      hint.inside = ["weber.test", "braun-steuer.test"];
      setup([petra, anna, steuer]);
      expect(
        screen.getByRole("button", { name: "petra@keller.test (extern) entfernen" }),
      ).toBeTruthy();
      expect(screen.getByRole("button", { name: "anna@weber.test entfernen" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "info@braun-steuer.test entfernen" })).toBeTruthy();
      expect(screen.getAllByText("Extern · Außerhalb der Firma")).toHaveLength(1);
      // Sonst zeigte der Browser am Globus zusätzlich den title des Chips.
      expect(screen.getByText("Extern · Außerhalb der Firma").closest("[title]")).toBeNull();
    });

    it("marks nothing while the hint is off", () => {
      setup([petra, anna]);
      expect(screen.getByRole("button", { name: "petra@keller.test entfernen" })).toBeTruthy();
      expect(screen.queryByText("Extern · Außerhalb der Firma")).toBeNull();
    });

    it("marks external suggestions", () => {
      hint.inside = ["richter.test"];
      const { input } = setup();
      fireEvent.change(input, { target: { value: "e" } });
      expect(screen.getByRole("option", { name: /Petra Keller/ }).textContent).toContain("Extern");
      expect(
        screen.getByRole("option", { name: /Bestellannahme Richter/ }).textContent,
      ).not.toContain("Extern");
      // A group stands for several addresses, so it carries no mark of its own.
      expect(screen.getByRole("option", { name: /Lieferanten/ }).textContent).not.toContain(
        "Extern",
      );
    });

    it("gives a group no globe, even when its id reads like an address outside", () => {
      hint.inside = ["weber.test"];
      // A card's uid is free text (RFC 9553 §2.1.9, vCard RFC 6350 §6.7.6) and may carry an "@".
      const team = { name: "Team Nord", email: "gruppe:7f3a@icloud.com", members: [petra] };
      render(<RecipientField label="An" value={[]} onChange={vi.fn()} suggestions={[team]} />);
      fireEvent.change(screen.getByRole("combobox", { name: "An" }), { target: { value: "Team" } });
      expect(screen.getByRole("option", { name: /Team Nord/ }).textContent).not.toContain("Extern");
    });
  });
});
