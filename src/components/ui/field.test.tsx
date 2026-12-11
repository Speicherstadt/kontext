import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Field } from "./field";
import { Input } from "./input";
import { Select } from "./select";

afterEach(cleanup);

// Testing Library computes name and description like a screen reader (dom-accessibility-api).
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

  it("marks the field invalid and points to the error, which is announced", () => {
    render(
      <Field label="Präfix" error="Nur Kleinbuchstaben, Ziffern und _">
        <Input />
      </Field>,
    );
    const field = screen.getByRole("textbox", { name: "Präfix", description: "" });
    expect(field.getAttribute("aria-invalid")).toBe("true");
    const error = document.getElementById(field.getAttribute("aria-errormessage") ?? "");
    expect(error).toBe(screen.getByRole("alert"));
    expect(error?.textContent).toBe("Nur Kleinbuchstaben, Ziffern und _");
  });
});
