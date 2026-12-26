import { expect, type Page } from "@playwright/test";

/**
 * Das automatische Speichern eines Entwurfs wartet zwei Sekunden nach der letzten Änderung
 * (src/features/mail/composer-draft.ts). `stopwatch` setzt die Uhr dafür in die Seite, sobald das
 * Schreiben offen ist und bevor jemand tippt: Eine Frist, die vorher anfing, liefe an ihr vorbei.
 */
export const stopwatch = async (page: Page) => {
  await expect(page.getByRole("combobox", { name: "An", exact: true })).toBeVisible();
  await page.clock.install();
};

/**
 * Spult über die Frist. Davor zeichnet die Seite die letzte Änderung, mit der die Frist erst
 * anfängt; danach bleibt so viel Zeit für eine Anfrage wie nach echten zweieinhalb Sekunden.
 */
export const autosaveDue = async (page: Page) => {
  await page.waitForTimeout(300);
  await page.clock.fastForward(2_500);
  await page.waitForTimeout(500);
};
