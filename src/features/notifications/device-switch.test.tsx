import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, it, vi } from "vitest";
import { m } from "@/paraglide/messages";
import { DeviceSwitch } from "./device-switch";

vi.mock("./device-settings", () => ({
  notificationsSupported: () => true,
  setDeviceNotifications: async () => true,
  useDeviceNotifications: () => false,
}));
vi.mock("./push-mailboxes", () => ({ PushMailboxes: () => null }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));

afterEach(cleanup);

describe("DeviceSwitch", () => {
  it("describes the switch by its hint instead of leaving it a loose paragraph", () => {
    render(<DeviceSwitch />);
    screen.getByRole("switch", {
      name: m.notifications_device(),
      description: m.notifications_device_hint(),
    });
  });
});
