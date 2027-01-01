import { expect, type Page, test } from "@playwright/test";
import { confidentialPhoto, underServerPolicy } from "./chat-confidential-helpers";

type Shared = { name: string; type: string; width: number };

/**
 * Chromium gibt sich als Safari auf dem iPhone aus (use-shared-file.ts); statt das Teilen-Blatt zu
 * öffnen, hält es fest, was geteilt würde.
 */
const asIPhone = (page: Page) =>
  page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS) as (...args: string[]) => boolean;
    CSS.supports = (...args: string[]) =>
      args[0] === "-webkit-touch-callout: none" || supports(...args);
    const shared: Shared[] = [];
    Object.assign(window, { shared });
    navigator.canShare = () => true;
    navigator.share = async (data) => {
      const file = data!.files![0]!;
      const { width } = await createImageBitmap(file);
      shared.push({ name: file.name, type: file.type, width });
    };
  });

const sharedOn = (page: Page) =>
  page.evaluate(() => (window as unknown as { shared: Shared[] }).shared);

test("ein vertrauliches Foto lässt sich auf dem iPhone unter der CSP des Servers teilen @phone", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  await asIPhone(page);
  const photo = await confidentialPhoto(page, browser);
  await underServerPolicy(page);

  await photo.click();
  const save = page.getByRole("dialog").getByRole("link", { name: "Herunterladen" });
  // Die Datei liegt erst kurz nach dem Öffnen bereit; bis dahin lädt der Link herunter.
  await expect(async () => {
    await save.click();
    expect(await sharedOn(page)).not.toHaveLength(0);
  }).toPass({ timeout: 8_000 });
  expect((await sharedOn(page))[0]).toEqual({ name: "lohn.png", type: "image/png", width: 300 });
});
