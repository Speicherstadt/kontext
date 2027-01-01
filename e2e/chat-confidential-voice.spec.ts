import { expect, test } from "@playwright/test";
import { confidentialChat, underServerPolicy, unlock } from "./chat-confidential-helpers";

for (const where of ["", " am Handy @phone"])
  test(`eine vertrauliche Sprachnachricht zeigt unter der CSP des Servers ihre Länge und spielt${where}`, async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    await confidentialChat(page, browser);
    const voices = page
      .getByRole("list", { name: "Nachrichten" })
      .getByRole("group", { name: /^Sprachnachricht, / });
    await page.getByRole("button", { name: "Sprachnachricht aufnehmen" }).click();
    await expect(page.getByRole("timer")).toHaveText("0:02");
    await page.getByRole("button", { name: "Sprachnachricht senden" }).click();
    await expect(voices.last()).toHaveAccessibleName(/^Sprachnachricht, 0:0[2-3]$/);
    const id = (await voices.last().getAttribute("data-voice"))!;

    // Neu geladen, kennt die App Länge und Wellenform nicht mehr aus der Aufnahme.
    await page.reload();
    await expect(page.getByLabel("Passphrase Ihres Schlüssels")).toBeVisible();
    await underServerPolicy(page);
    await unlock(page);
    const voice = page.locator(`[data-voice="${id}"]`);
    await expect(voice.locator("audio")).toHaveAttribute("src", /^blob:/);
    await expect.soft(voice).toHaveAccessibleName(/^Sprachnachricht, 0:0[2-3]$/);
    // Ohne die Daten bleiben alle Balken gleich hoch.
    await expect
      .poll(() =>
        voice
          .locator("span.bg-border")
          .evaluateAll(
            (bars) => new Set(bars.map((bar) => (bar as HTMLElement).style.height)).size,
          ),
      )
      .toBeGreaterThan(1);
    await voice.getByRole("button", { name: "Abspielen" }).click();
    await expect
      .poll(() => voice.locator("audio").evaluate((audio: HTMLAudioElement) => audio.currentTime))
      .toBeGreaterThan(0.3);
  });
