import { expect, type Page, test } from "@playwright/test";
import { appPolicy } from "../server/headers";
import { messageIn, newChannel, write } from "./chat-helpers";
import { login, unique } from "./helpers";
import { giveKey, PASSPHRASE } from "./pgp-key";

const quick = (page: Page) => page.getByRole("dialog", { name: "Reagieren" });
const title = (page: Page) => page.getByRole("heading", { name: /^# lager/ });
const react = (page: Page, text: string) =>
  messageIn(page, text).getByRole("button", { name: "Reagieren" });

const oneMessage = async (page: Page) => {
  await login(page);
  await newChannel(page, ["Max Becker"]);
  const text = unique("Estrich ist trocken");
  await write(page, text);
  await expect(messageIn(page, text)).toBeVisible();
  // Nichts hat den Fokus, wie nach einem Klick auf eine leere Stelle.
  await title(page).click();
  await expect(page.locator("body")).toBeFocused();
  return text;
};

/** Über die Nachricht auf „Reagieren“, bis die Reihe steht. */
const hoverReact = async (page: Page, text: string) => {
  await messageIn(page, text).hover();
  await react(page, text).hover();
  await expect(quick(page)).toBeVisible();
};

test.describe("Reagieren beim Überfahren", () => {
  test("geht die Reihe wieder zu, nimmt sie den Fokus nicht", async ({ page }) => {
    const text = await oneMessage(page);
    await hoverReact(page, text);
    await title(page).hover();
    await expect(quick(page)).toHaveCount(0);
    await page.waitForTimeout(200);
    await expect(page.locator("body")).toBeFocused({ timeout: 500 });
  });

  test("von einer Nachricht zur nächsten geht deren Reihe auf", async ({ page }) => {
    const first = await oneMessage(page);
    const second = unique("Fliesen kommen morgen");
    await write(page, second);
    await expect(messageIn(page, second)).toBeVisible();
    await title(page).click();
    await hoverReact(page, first);
    await react(page, second).hover();
    await page.waitForTimeout(800);
    await expect(quick(page)).toHaveCount(1, { timeout: 500 });
  });

  test("nach dem Wegfahren bleibt kein Hinweis stehen", async ({ page }) => {
    const text = await oneMessage(page);
    await hoverReact(page, text);
    await page.waitForTimeout(800); // länger als die Wartezeit des Hinweises
    await title(page).hover();
    await expect(quick(page)).toHaveCount(0);
    await page.waitForTimeout(500);
    await expect(page.getByRole("tooltip")).toHaveCount(0, { timeout: 500 });
  });

  test("ein Klick hält die Reihe offen, ohne Hinweis darüber; ein Escape schließt sie", async ({
    page,
  }) => {
    const text = await oneMessage(page);
    await hoverReact(page, text);
    await page.waitForTimeout(800);
    await react(page, text).click();
    await page.waitForTimeout(300);
    await expect.soft(page.getByRole("tooltip")).toHaveCount(0, { timeout: 500 });
    await page.keyboard.press("Escape");
    await expect(quick(page)).toHaveCount(0, { timeout: 1000 });
  });

  test("über dem offenen „…“-Menü klappt keine Reihe auf", async ({ page }) => {
    const text = await oneMessage(page);
    await messageIn(page, text).hover();
    await messageIn(page, text).getByRole("button", { name: "Aktionen zur Nachricht" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await react(page, text).hover();
    await page.waitForTimeout(600);
    const layers = (await page.getByRole("menu").count()) + (await quick(page).count());
    expect(layers).toBe(1);
  });
});

test.describe("Fokus nach den Emojis", () => {
  test("mit der Tastatur geöffnet, gibt Escape ihn an „Reagieren“ zurück", async ({ page }) => {
    const text = await oneMessage(page);
    await react(page, text).focus();
    await page.keyboard.press("Enter");
    await expect(quick(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(quick(page)).toHaveCount(0);
    await expect(react(page, text)).toBeFocused({ timeout: 1000 });
  });

  test("ein Klick daneben auf eine leere Stelle schickt ihn nicht auf „…“", async ({ page }) => {
    const text = await oneMessage(page);
    await messageIn(page, text).hover();
    await react(page, text).click();
    await expect(quick(page)).toBeVisible();
    await title(page).click();
    await expect(quick(page)).toHaveCount(0);
    await page.waitForTimeout(200);
    await expect(
      messageIn(page, text).getByRole("button", { name: "Aktionen zur Nachricht" }),
    ).not.toBeFocused({ timeout: 500 });
  });
});

test("unter 768 px (Zoom) stehen alle Emojis nach dem Rechtsklick bei der Nachricht", async ({
  page,
}) => {
  const text = await oneMessage(page);
  await page.setViewportSize({ width: 720, height: 800 });
  await messageIn(page, text)
    .getByText(text)
    .click({ button: "right", position: { x: 4, y: 8 } });
  await page.getByRole("menuitem", { name: "Weitere Emojis" }).click();
  await expect(quick(page)).toBeVisible();
  const emojis = (await quick(page).boundingBox())!;
  const message = (await messageIn(page, text).boundingBox())!;
  const gap = Math.max(
    message.y - (emojis.y + emojis.height),
    emojis.y - (message.y + message.height),
  );
  expect(gap).toBeLessThan(60);
});

test("in erzwungenen Farben ist die eigene Reaktion im Menü gerahmt", async ({ page }) => {
  const text = await oneMessage(page);
  await hoverReact(page, text);
  await quick(page).getByRole("button", { name: "Mit 🎉 party reagieren" }).click();
  await expect(messageIn(page, text).getByRole("button", { name: /^🎉 1/ })).toBeVisible();
  await page.emulateMedia({ forcedColors: "active" });
  await messageIn(page, text)
    .getByText(text)
    .click({ button: "right", position: { x: 4, y: 8 } });
  const own = page.getByRole("menuitemcheckbox", { name: "Mit 🎉 party reagieren" });
  await expect(own).toBeChecked();
  await expect(own).toHaveCSS("outline-style", "solid", { timeout: 1000 });
});

test("ein vertrauliches Foto lässt sich unter der CSP des Servers speichern und kopieren", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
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
  await page.getByLabel("Passphrase Ihres Schlüssels").fill(PASSPHRASE);
  await page.getByRole("button", { name: "Entsperren" }).click();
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

  // Vite schickt keine CSP; hier gilt ab jetzt die des Servers (server/headers.ts), ohne
  // frame-ancestors, das ein <meta> nicht kennt.
  await page.evaluate(
    (policy) => {
      const meta = document.createElement("meta");
      meta.httpEquiv = "Content-Security-Policy";
      meta.content = policy;
      document.head.append(meta);
    },
    appPolicy().replace("; frame-ancestors 'self'", ""),
  );

  await photo.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Bild kopieren" }).click();
  await expect.soft(page.getByText("Bild kopiert")).toBeVisible({ timeout: 3000 });
  const download = page.waitForEvent("download", { timeout: 5000 });
  await photo.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Bild speichern" }).click();
  expect((await download).suggestedFilename()).toBe("lohn.png");
});

test("vom Hinweis an „…“ hinüber zu „Reagieren“: danach bleibt kein Hinweis stehen", async ({
  page,
}) => {
  const text = await oneMessage(page);
  const message = messageIn(page, text);
  await message.hover();
  // Steht der Hinweis an „…“, zeigt der nächste seinen sofort, noch vor der Reihe.
  await message.getByRole("button", { name: "Aktionen zur Nachricht" }).first().hover();
  await expect(page.getByRole("tooltip")).toHaveCount(1);
  await react(page, text).hover();
  await expect(quick(page)).toBeVisible();
  await title(page).hover();
  await expect(quick(page)).toHaveCount(0);
  await page.waitForTimeout(500);
  await expect(page.getByRole("tooltip")).toHaveCount(0, { timeout: 500 });
});

test("„+“ in der überfahrenen Reihe: was man dann tippt, landet in der Suche, nicht im Entwurf", async ({
  page,
}) => {
  const text = await oneMessage(page);
  const message = messageIn(page, text);
  const field = page.getByRole("textbox", { name: "Nachricht" });
  await field.fill("Ich fange morgen");
  await message.hover();
  await react(page, text).hover();
  await quick(page).getByRole("button", { name: "Weitere Emojis" }).click();
  await expect(quick(page).getByRole("searchbox")).toBeVisible();
  await page.keyboard.type("rohr");
  await expect.soft(field).toHaveText("Ich fange morgen", { timeout: 1000 });
  await expect(quick(page).getByRole("searchbox")).toBeFocused({ timeout: 1000 });
});

test("„+“ mit der Tastatur geht in die Suche", async ({ page }) => {
  const text = await oneMessage(page);
  await react(page, text).focus();
  await page.keyboard.press("Enter");
  await quick(page).getByRole("button", { name: "Weitere Emojis" }).focus();
  await page.keyboard.press("Enter");
  await expect(quick(page).getByRole("searchbox")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(react(page, text)).toBeFocused();
});
