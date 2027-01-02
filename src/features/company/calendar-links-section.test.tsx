import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const save = vi.hoisted(() => vi.fn());
const load = vi.hoisted(() => vi.fn());
vi.mock("@/company-core/api", () => ({
  getCalendarLinksSwitch: load,
  setCalendarLinksSwitch: save,
}));
vi.mock("@/auth/auth", () => ({ useClient: () => ({ fetchSession: async () => null }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));

const { CalendarLinksSection } = await import("./calendar-links-section");

const show = () => {
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <CalendarLinksSection />
    </QueryClientProvider>,
  );
  return client;
};

afterEach(cleanup);

describe("der Schalter für Kalender-Links", () => {
  it("fragt nach dem Umschalten neu, ob Kalender Links anbieten", async () => {
    load.mockResolvedValue({ known: true, enabled: true });
    save.mockResolvedValue({ known: true, enabled: false });
    const client = show();
    client.setQueryData(["calendar-links-available", "b"], true);
    fireEvent.click(await screen.findByRole("switch", { name: "Links für Externe erlauben" }));
    await waitFor(() => expect(save.mock.calls[0]?.[0]).toBe(false));
    await waitFor(() =>
      expect(client.getQueryState(["calendar-links-available", "b"])?.isInvalidated).toBe(true),
    );
  });

  it("bleibt beim Speichern bedienbar, damit der Fokus hält, und speichert nicht doppelt", async () => {
    const pause = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    const answer = Promise.withResolvers<{ known: boolean; enabled: boolean }>();
    load.mockResolvedValue({ known: true, enabled: true });
    save.mockReset().mockReturnValue(answer.promise);
    show();
    const toggle = await screen.findByRole<HTMLButtonElement>("switch");
    fireEvent.click(toggle);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    await pause();
    expect(toggle.disabled).toBe(false);
    fireEvent.click(toggle);
    await pause();
    expect(save).toHaveBeenCalledTimes(1);
    answer.resolve({ known: true, enabled: false });
  });

  it("sagt, was fehlt, und lässt sich dann nicht umschalten", async () => {
    load.mockResolvedValue({ known: false, enabled: false });
    show();
    expect((await screen.findByRole("alert")).textContent).toContain("sysCalendarUpdate");
    expect((screen.getByRole("switch") as HTMLButtonElement).disabled).toBe(true);
  });
});
