/** What the screenshot files (screenshots.spec.ts, start-page-screenshots.spec.ts) share. */
import { readdirSync, readFileSync } from "node:fs";
import { type Browser, expect, type Page } from "@playwright/test";
import { PICTURE_LANGUAGE, PICTURE_LOCALE, ui } from "./ui-text";

/** What the German pages of the website link to (docs/de/*.md): only that is taken in German. */
const germanPictures = new Set(
  readdirSync("docs/de")
    .filter((file) => file.endsWith(".md"))
    .flatMap((file) => [
      ...readFileSync(`docs/de/${file}`, "utf-8").matchAll(/screenshots\/de\/([\w-]+)\.png/g),
    ])
    .map((match) => match[1]),
);

/** Where this run keeps the picture; undefined: not in this language. */
const pictureFile = (name: string) => {
  if (PICTURE_LANGUAGE === "en") return `docs/screenshots/${name}.png`;
  return germanPictures.has(name) ? `docs/screenshots/de/${name}.png` : undefined;
};

/**
 * Saves a picture for the README and the docs. The pointer goes to an empty corner first, so no
 * row shows its hover state (the box to pick it).
 */
export const shot = async (page: Page, name: string, alsoFor?: "wide" | "narrow") => {
  const size = page.viewportSize();
  if (size) await page.mouse.move(size.width - 2, size.height - 2);
  const path = pictureFile(name);
  if (path) await page.screenshot({ path, animations: "disabled" });
  // The same picture for the app's install dialog (manifest screenshots, vite.config.ts), in English.
  if (alsoFor && PICTURE_LANGUAGE === "en") {
    await page.screenshot({ path: `public/screenshots/${alsoFor}.png`, animations: "disabled" });
  }
};

/** The open mail is drawn: its text, and the thumbnails of its attachments (pdf.js takes a moment). */
export const mailShown = async (page: Page) => {
  await expect(page.frameLocator("iframe").getByText("Viele Grüße")).toBeVisible();
  const attachments = page.getByRole("list", { name: ui("mail_attachments") });
  if (await attachments.count()) await expect(attachments.locator("img").first()).toBeVisible();
};

/** The pictured app in a desktop browser of its own (dark, or beside another context). */
export const desktopContext = (browser: Browser, options: { colorScheme?: "dark" } = {}) =>
  browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: PICTURE_LOCALE,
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
    locale: PICTURE_LOCALE,
    timezoneId: "Europe/Berlin",
  });
