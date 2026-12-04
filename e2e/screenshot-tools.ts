/** What the screenshot files (screenshots.spec.ts, start-page-screenshots.spec.ts) share. */
import { type Browser, expect, type Page } from "@playwright/test";
import { en } from "./ui-text";

/**
 * Saves a picture for the README and the docs. The pointer goes to an empty corner first, so no
 * row shows its hover state (the box to pick it).
 */
export const shot = async (page: Page, name: string, alsoFor?: "wide" | "narrow") => {
  const size = page.viewportSize();
  if (size) await page.mouse.move(size.width - 2, size.height - 2);
  await page.screenshot({ path: `docs/screenshots/${name}.png`, animations: "disabled" });
  // The same picture for the app's install dialog (manifest screenshots, vite.config.ts).
  if (alsoFor) {
    await page.screenshot({ path: `public/screenshots/${alsoFor}.png`, animations: "disabled" });
  }
};

/** The open mail is drawn: its text, and the thumbnails of its attachments (pdf.js takes a moment). */
export const mailShown = async (page: Page) => {
  await expect(page.frameLocator("iframe").getByText("Viele Grüße")).toBeVisible();
  const attachments = page.getByRole("list", { name: en("mail_attachments") });
  if (await attachments.count()) await expect(attachments.locator("img").first()).toBeVisible();
};

export const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());

/** The English app in a desktop browser of its own (dark, or beside another context). */
export const desktopContext = (browser: Browser, options: { colorScheme?: "dark" } = {}) =>
  browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "en-GB",
    timezoneId: "Europe/Berlin",
    ...options,
  });

/** A phone as in the docs' phone pictures: 390 × 844 at twice the pixels, with touch. */
export const phoneContext = (browser: Browser) =>
  browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "en-GB",
    timezoneId: "Europe/Berlin",
  });
