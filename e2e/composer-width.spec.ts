import { expect, type Page, test } from "@playwright/test";
import { login, switchOn } from "./helpers";

/** Vom Tablet hochkant bis zum großen Fenster, dazu Breiten, in denen die Zeile gerade noch passt. */
const WIDTHS = [
  768, 900, 960, 976, 1024, 1184, 1200, 1280, 1376, 1404, 1420, 1440, 1476, 1536, 1556, 1576, 1588,
  1612,
];

/** Ein eigener Schlüssel nur in diesem Browser: „Unterschreiben“ steht dann mit in der Zeile. */
const withOwnKey = (page: Page) =>
  page.route("**/api/pgp/me", (route) =>
    route.fulfill({
      json: {
        key: {
          email: "jonas@weber-haustechnik.test",
          fingerprint: "AB",
          publicKey: "x",
          privateKey: "x",
          recoveryKey: "x",
          passkeys: [],
        },
      },
    }),
  );

const openComposer = async (page: Page) => {
  await withOwnKey(page);
  await login(page);
  await page.goto("/compose");
  const form = page.getByRole("form", { name: "Neue Mail" });
  await page.setViewportSize({ width: 1600, height: 800 });
  // Die längste Zeile: mit dem Knopf aus Dokumente und „Unterschreiben“.
  await expect(form.getByRole("button", { name: "Unterschreiben" })).toBeVisible();
  await expect(form.getByRole("button", { name: /Dokument/ })).toBeVisible();
  return form;
};

/** Senden steht ganz im Bild und in einer Zeile mit „Verwerfen“, in jeder Fensterbreite. */
const expectOneRow = async (page: Page) => {
  const form = page.getByRole("form", { name: "Neue Mail" });
  const send = form.locator("button[type=submit]");
  const discard = form.getByRole("button", { name: "Verwerfen" });
  const later = form.getByRole("button", { name: "Später senden" });
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    for (const button of [send, later, discard])
      await expect(button, `bei ${width} px`).toBeInViewport({ ratio: 1 });
    const top = async (button: typeof send) => (await button.boundingBox())?.y;
    expect(await top(send), `Zeile bei ${width} px`).toBe(await top(discard));
  }
};

test("„Senden“ bleibt in jeder Fensterbreite zu sehen, in der Zeile der übrigen Knöpfe", async ({
  page,
}) => {
  const form = await openComposer(page);
  await expectOneRow(page);

  await page.setViewportSize({ width: 1600, height: 800 });
  await switchOn(page, "Erinnern, wenn keine Antwort kommt");
  await expectOneRow(page);

  // Über den Knöpfen steht dabei, wofür die Zeit ist; sonst liest sie sich wie „Später senden“.
  await page.setViewportSize({ width: 1024, height: 800 });
  await expect(form.getByText("Erinnerung:")).toBeVisible();
});

test("„Senden“ bleibt in der Zeile, wenn Frist und Erinnerung zusammen stehen", async ({
  page,
}) => {
  const form = await openComposer(page);
  await form.getByRole("combobox", { name: "An", exact: true }).fill("kunde@anderswo.test");
  await page.keyboard.press(",");
  await form.getByRole("button", { name: "Vertraulich senden" }).click();
  await form.getByRole("button", { name: "Per Link mit Code senden" }).click();
  await switchOn(page, "Erinnern, wenn keine Antwort kommt");
  await expect(form.getByRole("combobox", { name: "Wie lange der Link gilt" })).toBeVisible();
  await expectOneRow(page);
});

test("Anhängen und Vertraulich tragen ihre Namen, wo alles in die Zeile passt", async ({
  page,
}) => {
  const form = await openComposer(page);
  await expect(form.getByText("Anhängen", { exact: true })).toBeVisible();
  await expect(form.getByText("Vertraulich", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 800 });
  await expect(form.getByText("Anhängen", { exact: true })).toBeHidden();
  await expect(form.getByRole("button", { name: "Datei anhängen" })).toBeVisible();
});

test("„Senden“ springt beim Absenden nicht in eine neue Zeile", async ({ page }) => {
  const form = await openComposer(page);
  await form.getByRole("combobox", { name: "An", exact: true }).fill("anna@weber-haustechnik.test");
  await page.keyboard.press(",");
  await form.getByLabel("Betreff").fill("Termin");
  await form.getByRole("textbox", { name: "Ihre Nachricht …" }).fill("Passt Donnerstag?");
  // Der Versand hängt, wie bei langsamem Netz.
  await page.route(/\/jmap/, () => new Promise<void>(() => {}));
  await form.getByRole("button", { name: "Senden", exact: true }).click();
  await expect(form.getByRole("button", { name: "Sendet …" })).toBeVisible();
  await expectOneRow(page);

  // Die Mail ist unterwegs: „Verwerfen“ hielte sie nicht mehr auf.
  for (const name of ["Verwerfen", "Datei anhängen", "Als Entwurf speichern"])
    await expect(form.getByRole("button", { name })).toBeDisabled();
});
