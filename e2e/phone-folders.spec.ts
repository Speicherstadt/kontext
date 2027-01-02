/**
 * Der Ordner-Bildschirm am Handy: Er steht im Gerüst der Mailliste, damit beim Öffnen und Schließen
 * nichts springt, und „Ordner filtern“ findet Ordner aus allen Postfächern.
 */
import { expect, type Locator, type Page, test } from "@playwright/test";
import { address, login, personalAccountId } from "./helpers";
import { atRest } from "./motion";
import { mailboxHeading, mailboxNav } from "./sidebar";

const OPEN = 'a[href*="folders=true"]';
const filter = (page: Page) => page.getByRole("searchbox", { name: "Ordner filtern" });
const hits = (page: Page) => page.getByRole("navigation", { name: "Ordner", exact: true });
const back = (page: Page) => page.getByRole("link", { name: /^Zurück / });

const boxOf = async (part: Locator) => {
  await expect(part).toBeVisible();
  return (await part.boundingBox())!;
};

/** Was auf beiden Bildschirmen gleich bleibt; vom Titel nicht die Breite, sein Text ist ein anderer. */
const frameOf = async (page: Page, pill: Locator, field: Locator) => {
  await atRest(page);
  const { width: _, ...title } = await boxOf(page.getByRole("heading", { level: 1 }));
  return {
    pill: await boxOf(pill),
    search: await boxOf(page.getByRole("button", { name: "Alles durchsuchen" })),
    compose: await boxOf(page.getByRole("link", { name: "Neue Mail" })),
    title,
    // Das gezeichnete Feld ist der Rahmen um Symbol und Eingabe.
    field: await boxOf(field.locator("xpath=ancestor::label")),
    tabs: await boxOf(page.getByRole("navigation", { name: "Apps" })),
  };
};

test.describe("Ordner-Bildschirm am Handy @phone", () => {
  test.beforeEach(async ({ page }) => login(page));

  for (const [name, path] of [
    ["im Posteingang", null],
    ["in „Alle Markierten“", "/mail/all/flagged"],
    ["in der Suche", "/mail/all/search?q=Angebot"],
  ] as const)
    test(`steht im Gerüst der Liste, nichts springt: ${name}`, async ({ page }) => {
      await page.goto(path ?? `/mail/${await personalAccountId("jonas")}/inbox`);
      const list = () =>
        frameOf(
          page,
          page.locator(OPEN),
          page.getByRole("combobox", { name: "Suchen", exact: true }),
        );
      await expect(page.locator(OPEN)).not.toHaveText("");
      const before = await list();

      await page.locator(OPEN).click();
      await expect(page.getByRole("heading", { level: 1, name: "Ordner" })).toBeVisible();
      await expect(back(page)).toHaveAttribute("aria-expanded", "true");
      expect(await frameOf(page, back(page), filter(page))).toEqual(before);
      // Ohne Tippen keine Tastatur; und die Einführung findet nur einen Knopf für eine neue Mail.
      await expect(filter(page)).not.toBeFocused();
      await expect(page.locator('[data-tour="compose"]:visible')).toHaveCount(1);

      await back(page).click();
      await expect(filter(page)).toBeHidden();
      expect(await list()).toEqual(before);
    });

  test("die Ordner scrollen, die Tab-Leiste bleibt", async ({ page }) => {
    await page.locator(OPEN).click();
    const tabs = page.getByRole("navigation", { name: "Apps" });
    const before = await boxOf(tabs);
    // Ganz unten stehen die Kategorien.
    const end = page.getByRole("link", { name: /^Mails mit „/ }).last();
    await end.scrollIntoViewIfNeeded();
    await expect(end).toBeInViewport({ ratio: 1 });
    expect((await boxOf(end)).y).toBeLessThan(before.y);
    expect(await boxOf(tabs)).toEqual(before);
  });

  test("„Zurück“ behält den Filter „Ungelesen“ der Liste", async ({ page }) => {
    await page.goto(`/mail/${await personalAccountId("jonas")}/inbox?unread=true`);
    await page.locator(OPEN).click();
    await back(page).click();
    await expect(page).toHaveURL(/\/inbox\?unread=true$/);
  });

  test("„Ordner filtern“ findet Ordner aus zugeklappten Postfächern und öffnet sie", async ({
    page,
  }) => {
    await page.locator(OPEN).click();
    await expect(mailboxHeading(page, "info")).toHaveAttribute("aria-expanded", "false");
    await filter(page).fill("erled");
    // Statt der Bäume nur die Treffer, mit dem Postfach dahinter.
    await expect(mailboxNav(page, "jonas")).toHaveCount(0);
    const hit = hits(page).getByRole("link", { name: `Erledigt ${address("info")}` });
    await hit.click();
    await expect(page.getByRole("heading", { level: 1, name: /^Erledigt/ })).toContainText(
      address("info"),
    );

    // Beim nächsten Öffnen stehen wieder alle Ordner da.
    await page.locator(OPEN).click();
    await expect(filter(page)).toHaveValue("");
    await expect(mailboxNav(page, "jonas")).toBeVisible();
  });

  test("„Ordner filtern“ nennt dieselben Zahlen, sagt „kein Treffer“ und lässt sich leeren", async ({
    page,
  }) => {
    await page.locator(OPEN).click();
    const inTree = mailboxNav(page, "jonas").getByRole("link", { name: /^Posteingang/ });
    const text = (await inTree.textContent())!;
    // Schon vor dem ersten Buchstaben da und dasselbe Element: Sonst läse ein Vorleser sie nicht vor.
    const status = page.locator('[data-screens] p[role="status"]');
    await expect(status).toHaveText("");
    await filter(page).fill("posteing");
    const inbox = hits(page).getByRole("link", { name: /^Posteingang/ });
    // Der eigene steht vorn und ohne Postfach; markiert ist er auch hier.
    await expect(inbox.first()).toHaveText(text);
    await expect(inbox.first()).toHaveAttribute("aria-current", "page");
    await expect(hits(page).getByRole("link", { name: /^Alle Posteingänge/ })).toBeVisible();

    await filter(page).fill("gibtesnicht");
    await expect(status).toHaveText("Kein Ordner passt zu „gibtesnicht“.");
    await page.getByRole("button", { name: "Filter leeren" }).click();
    await expect(filter(page)).toHaveValue("");
    await expect(filter(page)).toBeFocused();
    await expect(inTree).toBeVisible();

    await filter(page).fill("kund");
    await expect(inTree).toHaveCount(0);
    await filter(page).press("Escape");
    await expect(filter(page)).toHaveValue("");
    await expect(inTree).toBeVisible();
  });

  test("„Ordner filtern“ findet Kategorien des offenen Postfachs", async ({ page }) => {
    await page.locator(OPEN).click();
    await filter(page).fill("In Bearbeitung");
    await hits(page)
      .getByRole("link", { name: /^In Bearbeitung/ })
      .click();
    await expect(page).toHaveURL(/\/mail\/all\/search\?q=/);
    await expect(page.getByRole("combobox", { name: "Suchen", exact: true })).toHaveValue(
      `in:${address("jonas")} kategorie:"In Bearbeitung"`,
    );
  });
});

test("bei großer Schrift im Browser hat der Ordner-Bildschirm Kopf und Tab-Leiste", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 800 });
  // Breiten in `rem` folgen der Schriftgröße des Browsers: 900 px sind damit schmaler als `md`.
  const browser = await page.context().newCDPSession(page);
  await browser.send("Page.setFontSizes", { fontSizes: { standard: 24 } });
  await login(page);
  await page.locator(OPEN).click();
  await expect(filter(page)).toBeVisible();
  await expect(page.locator("nav[data-app-bar]:visible")).toBeVisible();
});

test("ab 768 px bleibt die Seitenleiste mit breitem „Neue Mail“, ohne Filter und Tab-Leiste", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await login(page);
  await page.goto(`/mail/${await personalAccountId("jonas")}/inbox?folders=true`);
  await expect(mailboxNav(page, "jonas")).toBeVisible();
  const compose = await boxOf(page.getByRole("link", { name: "Neue Mail" }));
  expect(compose.width).toBeGreaterThan(200);
  await expect(filter(page)).toHaveCount(0);
  await expect(back(page)).toHaveCount(0);
  await expect(page.locator("nav[data-app-bar]:visible").getByText("Mehr")).toHaveCount(0);
});
