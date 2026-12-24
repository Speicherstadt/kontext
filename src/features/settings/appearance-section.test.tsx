import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, it, vi } from "vitest";
import { m } from "@/paraglide/messages";
import { MailCard } from "./appearance-section";

vi.mock("../notifications/device-switch", () => ({ DeviceSwitch: () => null }));

afterEach(cleanup);

describe("Einstellungen → Darstellung → Mailliste", () => {
  it("beschreibt jeden Schalter und die Auswahl durch ihren Hinweis, nicht durch den Namen", () => {
    render(<MailCard />);
    screen.getByRole("switch", {
      name: m.settings_threads(),
      description: m.settings_threads_hint(),
    });
    screen.getByRole("combobox", {
      name: m.settings_undo(),
      description: m.settings_undo_hint(),
    });
    screen.getByRole("switch", {
      name: m.settings_ask_empty(),
      description: m.settings_ask_empty_hint(),
    });
  });
});
