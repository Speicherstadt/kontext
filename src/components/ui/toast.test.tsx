import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ToastProvider, useToast } from "./toast";

afterEach(cleanup);

const Show = ({ text }: { text: string }) => {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast.show(text)}>
      zeigen
    </button>
  );
};

const showToast = (text: string) => {
  render(
    <ToastProvider>
      <Show text={text} />
    </ToastProvider>,
  );
  act(() => screen.getByRole("button", { name: "zeigen" }).click());
  return screen.getByRole("status");
};

describe("Toast", () => {
  it("hält eine Adresse zusammen, statt sie am Bindestrich umzubrechen", () => {
    const text = "Nach „Erledigt“ in info@weber-haustechnik.test verschoben";
    const status = showToast(text);
    expect(status.textContent).toBe(text);
    const address = screen.getByText("info@weber-haustechnik.test");
    expect(address).not.toBe(status);
    expect(address.className).toContain("inline-block");
  });

  it("hält auch eine Adresse mit Umlauten ganz zusammen", () => {
    showToast("Nach „Erledigt“ in jörg@bäckerei-müller.de verschoben");
    expect(screen.getByText("jörg@bäckerei-müller.de").className).toContain("inline-block");
  });

  it("lässt einen Text ohne Adresse, wie er ist", () => {
    const status = showToast("Archiviert");
    expect(status.textContent).toBe("Archiviert");
    expect(status.querySelector("span")).toBeNull();
  });
});
