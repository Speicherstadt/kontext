import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dialog } from "@/components/ui/dialog";
import { SecureCodesDialog } from "./codes-dialog";
import { showCodes } from "./queries";

vi.mock("@tanstack/react-router", () => ({ Link: () => null }));

afterEach(() => act(() => showCodes([])));

/** Der Dialog mit einem Code und daneben die Meldung, an wen nichts ging. */
const open = async () => {
  render(
    <>
      <p>nicht an: eva@ohne.test</p>
      <SecureCodesDialog />
    </>,
  );
  act(() => showCodes([{ to: "max@ohne.test", code: "123-456" }]));
  // Radix hört erst nach dem laufenden Ereignis auf Klicks daneben.
  await act(() => new Promise((resolve) => setTimeout(resolve)));
};

describe("SecureCodesDialog", () => {
  it("behält die Codes bei einem Klick daneben, etwa auf die Meldung", async () => {
    await open();
    const outside = screen.getByText("nicht an: eva@ohne.test");

    fireEvent.pointerDown(outside);
    fireEvent.click(outside);

    expect(screen.queryByText("123-456")).not.toBeNull();
  });

  it("schließt mit Escape", async () => {
    await open();

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    expect(screen.queryByText("123-456")).toBeNull();
  });

  it("ist die Ausnahme: Andere Dialoge schließt ein Klick daneben", async () => {
    const onOpenChange = vi.fn();
    render(
      <>
        <p>daneben</p>
        <Dialog open onOpenChange={onOpenChange} title="Titel">
          Inhalt
        </Dialog>
      </>,
    );
    await act(() => new Promise((resolve) => setTimeout(resolve)));

    fireEvent.pointerDown(screen.getByText("daneben"));
    fireEvent.click(screen.getByText("daneben"));

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
