import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SignatureTemplates } from "@/company-core/api";
import { CompanySignatureSection } from "./signature-section";

const at = vi.hoisted(() => ({ stored: null as unknown, toast: vi.fn() }));

vi.mock("@/auth/auth", () => ({ useClient: () => ({ fetchSession: async () => null }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: at.toast }) }));
vi.mock("@/components/ui/confirm", () => ({ useConfirm: () => async () => true }));
vi.mock("@/company-core/api", async (original) => ({
  ...(await original<typeof import("@/company-core/api")>()),
  getSignature: async () => at.stored,
  saveSignature: async ({ apply: _, ...templates }: SignatureTemplates & { apply: boolean }) => {
    at.stored = templates;
    return { updated: 0 };
  },
}));

const NONE: SignatureTemplates = {
  id: "main",
  name: "",
  html: "",
  text: "",
  more: [],
  reply: null,
};

beforeEach(() => {
  at.stored = NONE;
  at.toast.mockReset();
});
afterEach(cleanup);

const show = async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CompanySignatureSection />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Weitere Vorlage" }));
  const form = within(screen.getByRole("form", { name: "Neue Signatur" }));
  fireEvent.change(form.getByLabelText("Name der Signatur"), { target: { value: "Kurz" } });
  fireEvent.click(form.getByRole("button", { name: "HTML" }));
  fireEvent.change(
    await form.findByRole("textbox", { name: "Text der Signatur, HTML-Quelltext" }),
    {
      target: { value: "<p>[Name]</p>" },
    },
  );
  return form;
};

describe("Firmen-Signatur", () => {
  it("macht aus dem leeren Feld keine Vorlage, die bei allen die Signatur leert", async () => {
    const form = await show();
    fireEvent.click(form.getByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(at.stored).not.toBe(NONE));
    expect(at.stored).toMatchObject({
      name: "Kurz",
      html: expect.stringContaining("[Name]"),
      more: [],
    });
    // Danach steht sie im Feld, als die einzige.
    await waitFor(() => expect(screen.queryByRole("form")).toBeNull());
    const field = await screen.findByRole("textbox", {
      name: "Firmen-Signatur, HTML-Quelltext",
    });
    expect((field as HTMLTextAreaElement).value).toContain("[Name]");
  });

  it("leert die Signatur auch gleich nach dem Speichern, ohne die Seite neu zu öffnen", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CompanySignatureSection />
      </QueryClientProvider>,
    );
    // Über den Quelltext geschrieben, gespeichert im Editor: jsdom kann darin nicht tippen.
    const save = async (value: string) => {
      const before = at.stored;
      fireEvent.click(await screen.findByRole("button", { name: "HTML" }));
      fireEvent.change(
        await screen.findByRole("textbox", { name: "Firmen-Signatur, HTML-Quelltext" }),
        { target: { value } },
      );
      fireEvent.click(screen.getByRole("button", { name: "Editor" }));
      await screen.findByRole("textbox", { name: "Firmen-Signatur" });
      fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
      await waitFor(() => expect(at.stored).not.toBe(before));
      await waitFor(() => expect(at.toast).toHaveBeenCalledWith("Gespeichert"));
      at.toast.mockReset();
    };
    await save("<p>[Name]</p>");
    expect(at.stored).toMatchObject({ html: "<p>[Name]</p>" });
    await save("");
    expect(at.stored).toMatchObject({ html: "" });
  });

  it("hat beim Anlegen einer weiteren nur ein „Speichern“: Es speichert beide", async () => {
    at.stored = { ...NONE, html: "<p>Lang</p>", text: "Lang" };
    const form = await show();
    expect(screen.getAllByRole("button", { name: /^Speichern/ })).toHaveLength(1);
    fireEvent.click(form.getByRole("button", { name: "Speichern" }));
    await waitFor(() =>
      expect(at.stored).toMatchObject({ html: "<p>Lang</p>", more: [{ name: "Kurz" }] }),
    );
  });

  it("sagt, dass „Speichern“ allein bei den Mitarbeitern noch nichts ändert", async () => {
    await show();
    fireEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    expect(screen.getByText(/ändert „Speichern“ noch nichts/)).toBeTruthy();
    expect(screen.queryByText(/Eine Signatur für alle/)).toBeNull();
  });
});
