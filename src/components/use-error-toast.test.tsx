import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { m } from "@/paraglide/messages";
import { useErrorToast } from "./use-error-toast";

const Failing = () => {
  const fail = useErrorToast();
  return (
    <button type="button" onClick={() => fail(new Error("Kein Platz"))}>
      los
    </button>
  );
};

describe("useErrorToast", () => {
  it("shows the error's message as an error", async () => {
    render(
      <ToastProvider>
        <Failing />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "los" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(m.common_error({ message: "Kein Platz" }));
  });
});
