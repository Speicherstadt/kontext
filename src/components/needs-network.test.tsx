import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { readingOffline } from "@/lib/reading-offline";
import { NeedsNetwork } from "./needs-network";

afterEach(() => {
  cleanup();
  readingOffline.set(false);
});

const show = () =>
  render(
    <NeedsNetwork fallback="Ohne Netz nicht zu sehen.">
      <input aria-label="Name" />
    </NeedsNetwork>,
  );
const setReading = (on: boolean) => act(() => readingOffline.set(on));

it("öffnet sich ohne Netz nicht, mit Netz dann von selbst", () => {
  readingOffline.set(true);
  const { container } = show();
  expect(container.textContent).toBe("Ohne Netz nicht zu sehen.");
  setReading(false);
  expect(screen.getByLabelText("Name")).toBeTruthy();
});

it("bleibt offen, mit dem Geschriebenen, wenn das Netz kurz fehlt", () => {
  show();
  const field = screen.getByLabelText<HTMLInputElement>("Name");
  field.value = "Halb geschrieben";
  setReading(true);
  expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Halb geschrieben");
});
