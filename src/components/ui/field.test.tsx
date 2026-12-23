import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Checkbox } from "./checkbox";
import { CheckboxField, Field, useHint } from "./field";
import { Input } from "./input";
import { Select } from "./select";

afterEach(cleanup);

/** Eine Checkbox vor ihrem Label, wie im Dialog der Mitarbeiter. */
const Admin = () => {
  const { describedBy, hint } = useHint("Das eigene Recht können Sie nicht abgeben.");
  return (
    <>
      <label>
        <Checkbox aria-describedby={describedBy} />
        Administrator
      </label>
      {hint}
    </>
  );
};

// Testing Library berechnet Name und Beschreibung wie ein Screenreader (dom-accessibility-api).
describe("Field", () => {
  it("names a text field by its label and describes it by the hint, not the other way round", () => {
    render(
      <Field label="Antwortadresse" hint="Antworten gehen an diese Adresse.">
        <Input />
      </Field>,
    );
    const field = screen.getByRole("textbox", {
      name: "Antwortadresse",
      description: "Antworten gehen an diese Adresse.",
    });
    expect(field.getAttribute("aria-invalid")).toBeNull();
  });

  it("describes a select the same way, through its trigger", () => {
    render(
      <Field label="Übergabe an" hint="Bekommt Zugriff auf das Postfach.">
        <Select
          value=""
          onValueChange={() => undefined}
          options={[{ value: "", label: "Niemand" }]}
        />
      </Field>,
    );
    screen.getByRole("combobox", {
      name: "Übergabe an",
      description: "Bekommt Zugriff auf das Postfach.",
    });
  });

  // aria-errormessage allein lesen NVDA, VoiceOver (macOS) und TalkBack beim Fokus nicht vor
  // (https://adrianroselli.com/2023/04/exposing-field-errors.html); als Beschreibung schon.
  it("marks the field invalid and reads the error with it, after the hint", () => {
    render(
      <Field label="Präfix" hint="Leer: zufällig." error="Nur Kleinbuchstaben, Ziffern und _">
        <Input />
      </Field>,
    );
    const field = screen.getByRole("textbox", {
      name: "Präfix",
      description: "Leer: zufällig. Nur Kleinbuchstaben, Ziffern und _",
    });
    expect(field.getAttribute("aria-invalid")).toBe("true");
    const error = document.getElementById(field.getAttribute("aria-errormessage") ?? "");
    expect(error).toBe(screen.getByRole("alert"));
    expect(error?.textContent).toBe("Nur Kleinbuchstaben, Ziffern und _");
  });

  it("gives a field laid out by hand the same hint, here a checkbox before its label", () => {
    render(<Admin />);
    screen.getByRole("checkbox", {
      name: "Administrator",
      description: "Das eigene Recht können Sie nicht abgeben.",
    });
  });
});

describe("CheckboxField", () => {
  it("names the checkbox by its label and describes it by the hint, which stays out of the label", () => {
    render(<CheckboxField label="Privat" hint="Andere sehen nur, dass Sie beschäftigt sind." />);
    const box = screen.getByRole("checkbox", {
      name: "Privat",
      description: "Andere sehen nur, dass Sie beschäftigt sind.",
    });
    expect(box.closest("label")?.textContent).toBe("Privat");
  });
});
