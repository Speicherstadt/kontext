/** Ein vertrauliches Gespräch, ein Foto darin und die CSP des Servers, unter der man es benutzt. */
import { type Browser, expect, type Page } from "@playwright/test";
import { appPolicy } from "../server/headers";
import { login } from "./helpers";
import { giveKey, PASSPHRASE } from "./pgp-key";

export const unlock = async (page: Page) => {
  await page.getByLabel("Passphrase Ihres Schlüssels").fill(PASSPHRASE);
  await page.getByRole("button", { name: "Entsperren" }).click();
};

/** Anna beginnt ein vertrauliches Gespräch mit Max, ihr Schlüssel ist entsperrt. */
export const confidentialChat = async (page: Page, browser: Browser) => {
  await login(page, "anna");
  await giveKey(page, "anna");
  const max = await (await browser.newContext()).newPage();
  await login(max, "max");
  await giveKey(max, "max");
  await max.context().close();
  await page.getByRole("link", { name: /^Chat/ }).first().click();
  await page.getByRole("button", { name: "Neue Nachricht" }).click();
  const dialog = page.getByRole("dialog", { name: "Neue Nachricht" });
  await dialog.getByText("Max Becker").click();
  await dialog.getByLabel(/Vertraulich – Ende-zu-Ende verschlüsselt/).check();
  await dialog.getByRole("button", { name: "Chat beginnen" }).click();
  await unlock(page);
};

/** Anna schickt Max „lohn.png“ vertraulich; zurück kommt der Knopf des Fotos, schon entschlüsselt. */
export const confidentialPhoto = async (page: Page, browser: Browser) => {
  await confidentialChat(page, browser);
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 300;
    canvas.height = 200;
    canvas.getContext("2d")?.fillRect(0, 0, 300, 200);
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
  await page.locator('input[type="file"][multiple]').setInputFiles({
    name: "lohn.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  const tray = page.getByRole("region", { name: "Angehängt" });
  await expect(tray.getByRole("img", { name: "lohn.png" })).toBeVisible();
  await expect(tray.getByRole("status")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Nachricht" }).press("Enter");
  const photo = page.getByRole("button", { name: "Foto lohn.png groß zeigen" });
  await expect(photo.locator("img")).toHaveAttribute("src", /^blob:/);
  return photo;
};

/**
 * Vite schickt keine CSP; ab hier gilt auf der Seite die des Servers (server/headers.ts), ohne
 * frame-ancestors, das ein <meta> nicht kennt.
 */
export const underServerPolicy = (page: Page) =>
  page.evaluate(
    (policy) => {
      const meta = document.createElement("meta");
      meta.httpEquiv = "Content-Security-Policy";
      meta.content = policy;
      document.head.append(meta);
    },
    appPolicy().replace("; frame-ancestors 'self'", ""),
  );
