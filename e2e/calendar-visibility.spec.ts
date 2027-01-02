import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";
import { jmapAs, loginAt, personalAccountId, unique } from "./helpers";

const USING = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:calendars"];

/** A calendar of Jonas's, shared with `reader` to read only; its name. */
const sharedToRead = async (reader: string) => {
  const name = unique("Baustellen");
  const jonas = jmapAs("jonas");
  const accountId = await personalAccountId("jonas");
  const readerId = await personalAccountId(reader);
  const result = await jonas.call<{ created: Record<string, { id: string }> }>(
    "Calendar/set",
    {
      accountId,
      create: {
        c: { name, shareWith: { [readerId]: { mayReadItems: true, mayReadFreeBusy: true } } },
      },
    },
    USING,
  );
  return { name, accountId, calendarId: result.created.c!.id };
};

/** Whether `user` has the calendar shown, as the server keeps it. */
const visibleFor = async (user: string, accountId: string, calendarId: string) => {
  const { list } = await jmapAs(user).call<{ list: { isVisible?: boolean }[] }>(
    "Calendar/get",
    { accountId, ids: [calendarId], properties: ["isVisible"] },
    USING,
  );
  return list[0]?.isVisible !== false;
};

const device = async (browser: Browser, user: string): Promise<Page> => {
  const page = await (
    await browser.newContext({ locale: "de-DE", timezoneId: "Europe/Berlin" })
  ).newPage();
  await loginAt(page, "/calendar", user);
  return page;
};

test.describe("Ausgeblendete Kalender", () => {
  test("gelten auf jedem Gerät, auch für einen Kalender, den man nur lesen darf", async ({
    browser,
  }) => {
    const { name, accountId, calendarId } = await sharedToRead("anna");
    const laptop = await device(browser, "anna");
    await laptop.getByLabel(`${name} anzeigen`).uncheck();
    await expect.poll(() => visibleFor("anna", accountId, calendarId)).toBe(false);

    // Another device: still hidden; for Jonas, whose calendar it is, still shown.
    const phone = await device(browser, "anna");
    await expect(phone.getByLabel(`${name} anzeigen`)).not.toBeChecked();
    expect(await visibleFor("jonas", accountId, calendarId)).toBe(true);

    await phone.getByLabel(`${name} anzeigen`).check();
    await expect.poll(() => visibleFor("anna", accountId, calendarId)).toBe(true);
  });

  test("übernimmt, was ein Gerät früher selbst ausgeblendet hatte", async ({ browser }) => {
    const { name, accountId, calendarId } = await sharedToRead("sandra");
    const context = await browser.newContext({ locale: "de-DE", timezoneId: "Europe/Berlin" });
    await context.addInitScript((key) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem("kontext.hiddenCalendars", JSON.stringify([key, "birthdays"]));
        sessionStorage.setItem("seeded", "1");
      }
    }, `${accountId}:${calendarId}`);
    const page = await context.newPage();
    await loginAt(page, "/calendar", "sandra");
    await expect(page.getByLabel(`${name} anzeigen`)).not.toBeChecked();
    await expect.poll(() => visibleFor("sandra", accountId, calendarId)).toBe(false);
    // Moved: the device keeps only its own rows (birthdays).
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("kontext.hiddenCalendars")))
      .toBe(JSON.stringify(["birthdays"]));
  });
});

test.describe("Klickzeiger", () => {
  const cursor = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).cursor);

  // Ein Klick auf den Text eines Labels schaltet seine Checkbox; der Zeiger zeigt das dort auch.
  test("steht über dem Text eines Labels mit aktiver Checkbox, nicht bei deaktivierter", async ({
    page,
  }) => {
    await loginAt(page, "/calendar?event=new");
    const label = page.getByRole("dialog").locator("label").filter({ hasText: "Ganztägig" });
    await expect.poll(() => cursor(label)).toBe("pointer");

    await page.evaluate(() => {
      const off = document.createElement("label");
      off.id = "e2e-disabled";
      off.innerHTML = '<input type="checkbox" disabled> Gesperrt';
      document.body.append(off);
    });
    expect(await cursor(page.locator("#e2e-disabled"))).not.toBe("pointer");
  });

  /** Über dem Label einer aktiven Auswahl der Klickzeiger, über dem derselben deaktivierten nicht. */
  const expectPointerWhileEnabled = async (label: Locator, select: Locator) => {
    await expect.poll(() => cursor(label)).toBe("pointer");
    await select.evaluate((el: HTMLButtonElement) => {
      el.disabled = true;
    });
    expect(await cursor(label)).not.toBe("pointer");
  };

  test("steht über einem Label um eine aktive Auswahl, nicht um ein Textfeld", async ({ page }) => {
    await loginAt(page, "/calendar?event=new");
    const dialog = page.getByRole("dialog");
    const label = (text: string) => dialog.locator("label").filter({ hasText: text });
    await expectPointerWhileEnabled(
      label("Anzeigen als"),
      dialog.getByRole("combobox", { name: "Anzeigen als" }),
    );
    expect(await cursor(label("Titel"))).not.toBe("pointer");
  });

  test("steht über einem Label vor einer aktiven Auswahl", async ({ page }) => {
    await loginAt(page, "/settings?section=appearance");
    await expectPointerWhileEnabled(
      page.locator("label").filter({ hasText: /^Sprache$/ }),
      page.getByRole("combobox", { name: "Sprache" }),
    );
  });

  test("steht nicht über dem Label eines Datums- oder Zeitfelds", async ({ page }) => {
    const title = unique("Zeiger prüfen");
    await loginAt(page, "/tasks");
    await page.getByRole("textbox", { name: "Neue Aufgabe" }).fill(`${title} morgen`);
    await page.keyboard.press("Enter");
    await page.getByRole("link", { name: new RegExp(title) }).click();
    const detail = page.getByRole("article", { name: title });
    const label = (text: string) => detail.locator("label").filter({ hasText: text });
    // Dieselbe Ansicht zeigt ihn über der Auswahl; sonst wäre der Test auch ohne Regel grün.
    await expect.poll(() => cursor(label("Zuständig"))).toBe("pointer");
    expect(await cursor(label("Fällig"))).not.toBe("pointer");
    expect(await cursor(label("Uhrzeit"))).not.toBe("pointer");
  });
});
