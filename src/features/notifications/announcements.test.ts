import { afterEach, expect, it, vi } from "vitest";
import { showIdentity } from "@/app-identity/shown";
import { showNotification } from "./announcements";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("zeigt eine Mitteilung mit dem Symbol der Instanz", async () => {
  document.head.innerHTML = '<link rel="icon" href="/favicon.svg">';
  showIdentity({ name: "Weber", color: "blue" });
  const shown = vi.fn();
  vi.stubGlobal(
    "Notification",
    class {
      constructor(title: string, options: NotificationOptions) {
        shown(title, options);
      }
    },
  );
  showNotification("Jonas", "Hallo", "m1", "/mail", () => {});
  await vi.waitFor(() =>
    expect(shown).toHaveBeenCalledWith(
      "Jonas",
      expect.objectContaining({ icon: "/icons/blue/icon-192.png" }),
    ),
  );
});
