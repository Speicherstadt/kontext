import { expect, type Locator, type Page, test } from "@playwright/test";
import { messageIn, openChannel, write } from "./chat-helpers";
import { login, unique } from "./helpers";

/**
 * Ein Klick oder Tipp neben ein offenes Popover schließt es nur, wie bei den Menüs (#478): Was
 * dort liegt, reagiert nicht; der nächste Klick oder Tipp wirkt wieder.
 */
type Press = (target: Locator) => Promise<void>;

const click: Press = (target) => target.click();
const tap: Press = (target) => target.tap();

/** Neben der Glocke: „Kalender“ in derselben Leiste, das Popover geht rechts davon auf. */
const besideTheBell = async (page: Page, press: Press) => {
  await login(page);
  const apps = page.getByRole("navigation", { name: "Apps" });
  const calendar = apps.getByRole("link", { name: /^Kalender/ });
  await press(apps.getByRole("button", { name: /Benachrichtigungen/ }));
  const panel = page.getByRole("dialog", { name: "Benachrichtigungen" });
  await expect(panel).toBeVisible();

  await press(calendar);
  await expect(panel).toHaveCount(0);
  await expect(page).not.toHaveURL(/\/calendar/);

  await press(calendar);
  await expect(page).toHaveURL(/\/calendar/);
};

/** Neben der Reaktionsauswahl: „Antworten“ in der Leiste über der Nachricht. */
const besideTheReactions = async (page: Page, press: Press) => {
  const text = unique("Gerüst steht");
  await login(page);
  await openChannel(page, /allgemein/);
  await write(page, text);
  const message = messageIn(page, text);
  await message.hover();
  await press(message.getByRole("button", { name: "Reagieren" }));
  const picker = page.getByRole("dialog", { name: "Reagieren" });
  await expect(picker).toBeVisible();
  const thread = page.getByRole("complementary", { name: "Thread" });

  await press(message.getByRole("button", { name: "Antworten", exact: true }));
  await expect(picker).toHaveCount(0);
  await expect(thread).toHaveCount(0);

  await press(message.getByRole("button", { name: "Antworten", exact: true }));
  await expect(thread).toBeVisible();
};

test.describe("Popover: Klick daneben", () => {
  test("ein Klick neben die offene Glocke schließt sie nur", async ({ page }) => {
    await besideTheBell(page, click);
  });

  test("ein Klick neben die offene Reaktionsauswahl schließt sie nur", async ({ page }) => {
    await besideTheReactions(page, click);
  });
});

/**
 * Am Handy gibt es weder die Leiste mit der Glocke noch die Reaktionsauswahl (dort reagiert man
 * mit langem Drücken); beide hat ein Tablet. Darum hier das Handy mit Touch in Tablet-Breite.
 */
test.describe("Popover: Tipp daneben auf dem Tablet @phone", () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test("ein Tipp neben die offene Glocke schließt sie nur @phone", async ({ page }) => {
    await besideTheBell(page, tap);
  });

  test("ein Tipp neben die offene Reaktionsauswahl schließt sie nur @phone", async ({ page }) => {
    await besideTheReactions(page, tap);
  });
});
