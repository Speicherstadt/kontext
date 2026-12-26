import { type Browser, expect, type Page, test } from "@playwright/test";
import {
  addMail,
  address,
  findMails,
  login,
  loginAt,
  mailboxAccountId,
  removeMails,
  removeSnippet,
  unique,
} from "./helpers";
import { mailboxNav, openMailbox } from "./sidebar";

const signedIn = async (browser: Browser, user: string) => {
  const page = await (await browser.newContext()).newPage();
  await login(page, user);
  return page;
};

const categoriesOf = (page: Page) =>
  page.getByRole("navigation", { name: `Kategorien von ${address("info")}` });

const editCategories = async (page: Page) => {
  await categoriesOf(page).getByRole("button", { name: "Kategorien bearbeiten …" }).click();
  return page.getByRole("dialog", { name: `Kategorien von ${address("info")}` });
};

const saveCategories = async (page: Page) => {
  const dialog = page.getByRole("dialog", { name: /^Kategorien von/ });
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(dialog).toBeHidden();
};

const addCategory = async (page: Page, name: string) => {
  const dialog = await editCategories(page);
  await dialog.getByLabel("Neue Kategorie").fill(name);
  await dialog.getByRole("button", { name: "Hinzufügen" }).click();
  await saveCategories(page);
};

const removeCategory = async (page: Page, name: string) => {
  const dialog = await editCategories(page);
  await dialog.getByRole("button", { name: `„${name}“ entfernen` }).click();
  await saveCategories(page);
};

const snippetsOf = (page: Page) =>
  page.getByRole("region").filter({ has: page.getByRole("heading", { name: "info@" }) });

/** Schreibt mit, was der Server dieser Person über die Live-Verbindung meldet. */
const listen = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const heard: string[] = [];
        Object.assign(window, { heard });
        const source = new EventSource("/api/live");
        source.onopen = () => resolve();
        for (const type of ["categories", "snippets", "snoozes", "photos"]) {
          source.addEventListener(type, (event) => heard.push(event.data));
        }
      }),
  );
const heardBy = (page: Page) =>
  page.evaluate(() => (window as unknown as { heard: string[] }).heard);

test.describe("Geteiltes in info@, ohne neu zu laden", () => {
  test("Kategorien: angelegt, geändert und gelöscht bei Anna, Max erfährt nichts", async ({
    page,
    browser,
  }) => {
    const [name, renamed] = [unique("Angebot"), unique("Auftrag")];
    await login(page, "jonas");
    const [anna, max] = [await signedIn(browser, "anna"), await signedIn(browser, "max")];
    await listen(max);
    await openMailbox(page, "info");
    await openMailbox(anna, "info");
    await expect(categoriesOf(anna)).toContainText("Erledigt");

    await addCategory(page, name);
    await expect(categoriesOf(anna)).toContainText(name);

    // Annas offener Dialog behält, was sie gerade tippt, während Jonas speichert.
    const typing = await editCategories(anna);
    await typing.getByLabel("Neue Kategorie").fill("Halb getippt");
    const dialog = await editCategories(page);
    await dialog.getByLabel(`Name von „${name}“`).fill(renamed);
    await saveCategories(page);
    await expect(anna.getByText(renamed, { exact: true })).toBeAttached();
    await expect(typing.getByLabel("Neue Kategorie")).toHaveValue("Halb getippt");
    await typing.getByRole("button", { name: "Abbrechen" }).click();

    await removeCategory(page, renamed);
    await expect(categoriesOf(anna)).not.toContainText(renamed);
    expect(await heardBy(max)).toEqual([]);
  });

  test("Kategorien: Annas Speichern lässt stehen, was Jonas bei offenem Dialog geändert hat", async ({
    page,
    browser,
  }) => {
    const [gone, his, hers, both] = ["Weg", "Jonas", "Anna", "Beide"].map(unique) as [
      string,
      string,
      string,
      string,
    ];
    await login(page, "jonas");
    const anna = await signedIn(browser, "anna");
    await openMailbox(page, "info");
    await openMailbox(anna, "info");
    await addCategory(page, gone);
    await expect(categoriesOf(anna)).toContainText(gone);

    const dialog = await editCategories(anna);
    await expect(dialog.getByLabel(`Name von „${gone}“`)).toBeVisible();
    await removeCategory(page, gone);
    await addCategory(page, his);
    await addCategory(page, both);
    for (const name of [hers, both]) {
      await dialog.getByLabel("Neue Kategorie").fill(name);
      await dialog.getByRole("button", { name: "Hinzufügen" }).click();
    }
    await saveCategories(anna);

    // Frisch vom Server, nicht aus dem, was die Tabs schon zeigen.
    for (const one of [page, anna]) {
      await one.reload();
      for (const name of [his, hers, both]) {
        await expect(categoriesOf(one).getByText(name, { exact: true })).toHaveCount(1);
      }
      await expect(categoriesOf(one)).toContainText("Erledigt");
      await expect(categoriesOf(one)).not.toContainText(gone);
    }
    for (const name of [his, hers, both]) await removeCategory(page, name);
  });

  test("Textbausteine: angelegt, geändert und gelöscht bei Anna, Max erfährt nichts", async ({
    page,
    browser,
  }) => {
    const [title, changed] = [unique("Termin"), unique("Zusage")];
    await login(page, "jonas");
    const [anna, max] = [await signedIn(browser, "anna"), await signedIn(browser, "max")];
    await listen(max);
    try {
      for (const one of [page, anna]) await one.goto("/settings?section=snippets");
      await expect(snippetsOf(anna)).toBeVisible();

      const jonas = snippetsOf(page);
      await jonas.getByRole("button", { name: "Neuer Textbaustein" }).click();
      await jonas.getByLabel("Titel").fill(title);
      await jonas.getByLabel("Text").fill("Wir kommen am Dienstag.");
      await jonas.getByRole("button", { name: "Speichern" }).click();
      await expect(snippetsOf(anna)).toContainText(title);

      await jonas.getByRole("button", { name: `${title} bearbeiten` }).click();
      await jonas.getByLabel("Titel").fill(changed);
      await jonas.getByRole("button", { name: "Speichern" }).click();
      await expect(snippetsOf(anna)).toContainText(changed);
      await expect(snippetsOf(anna)).not.toContainText(title);

      await removeSnippet(page, changed);
      await expect(snippetsOf(anna)).not.toContainText(changed);
      expect(await heardBy(max)).toEqual([]);
    } finally {
      for (const one of [title, changed]) await removeSnippet(page, one);
    }
  });

  test("nach einer Unterbrechung der Verbindung holt die App den Stand nach", async ({
    page,
    browser,
  }) => {
    const name = unique("Verpasst");
    await login(page, "jonas");
    const anna = await signedIn(browser, "anna");
    // Annas Live-Verbindung kommt nicht durch; alles andere geht weiter.
    await anna.context().route("**/api/live", (route) => route.abort());
    await anna.reload();
    await openMailbox(anna, "info");
    await expect(categoriesOf(anna)).toContainText("Erledigt");
    await openMailbox(page, "info");
    await addCategory(page, name);
    try {
      await anna.waitForTimeout(1000);
      await expect(categoriesOf(anna)).not.toContainText(name);
      await anna.context().unroute("**/api/live");
      await expect(categoriesOf(anna)).toContainText(name, { timeout: 15_000 });
    } finally {
      await removeCategory(page, name);
    }
  });

  test("ein neuer Zeitpunkt einer Mail auf Wiedervorlage erscheint bei Anna", async ({
    page,
    browser,
  }) => {
    const subject = unique("Nachfassen");
    await addMail("jonas", "info", subject);
    try {
      await login(page, "jonas");
      const anna = await signedIn(browser, "anna");
      await openMailbox(page, "info");
      await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
      await page.getByRole("button", { name: "Wiedervorlage", exact: true }).click();
      await page.getByRole("menuitem", { name: /^Morgen 08:00/ }).click();

      await openMailbox(anna, "info");
      await mailboxNav(anna, "info")
        .getByRole("link", { name: /^Wiedervorlage/ })
        .click();
      const row = anna
        .getByRole("list", { name: "Wiedervorlage" })
        .getByRole("link", { name: new RegExp(subject) });
      await expect(row).toContainText(/Kommt .* 08:00 wieder/);

      const [mail] = await findMails("jonas", "info", [subject]);
      const until = new Date(Date.now() + 3 * 24 * 60 * 60_000);
      until.setUTCHours(12, 34, 0, 0);
      const response = await page.request.put("/api/snoozes", {
        data: { accountId: mail!.accountId, emailIds: [mail!.id], until: until.toISOString() },
      });
      expect(response.ok()).toBe(true);
      await expect(row).toContainText(/Kommt .* 1[34]:34 wieder/);
    } finally {
      await removeMails("jonas", "info", [subject]);
    }
  });

  test("ein neues Profilfoto von Max erscheint bei Anna", async ({ page, browser }) => {
    await login(page, "max");
    const anna = await signedIn(browser, "anna");
    await anna.goto("/chat");
    await anna.getByRole("button", { name: "Neue Nachricht" }).click();
    const photo = anna
      .getByRole("dialog", { name: "Neue Nachricht" })
      .getByRole("checkbox", { name: "Max Becker" })
      .locator("..")
      .locator('img[src^="/api/photos/"]');
    await expect(photo).toHaveCount(0);
    try {
      const jpeg = await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 8;
        canvas.getContext("2d")!.fillRect(0, 0, 8, 8);
        return canvas.toDataURL("image/jpeg").split(",")[1]!;
      });
      const response = await page.request.put("/api/photos", { data: Buffer.from(jpeg, "base64") });
      expect(response.ok()).toBe(true);
      await expect(photo).toBeVisible();
    } finally {
      await page.request.delete("/api/photos");
    }
    await expect(photo).toHaveCount(0);
  });
});

test.describe("Geteiltes in info@ am Handy @phone", () => {
  test("ein Textbaustein von Jonas erscheint bei Anna @phone", async ({ page, browser }) => {
    const title = unique("Unterwegs");
    await loginAt(page, "/settings?section=snippets", "anna");
    await expect(snippetsOf(page)).toBeVisible();
    const jonas = await signedIn(browser, "jonas");
    const accountId = await mailboxAccountId("jonas", "info");
    try {
      const response = await jonas.request.post("/api/snippets", {
        data: { accountId, title, body: "Bis gleich." },
      });
      expect(response.ok()).toBe(true);
      await expect(snippetsOf(page)).toContainText(title);
    } finally {
      await removeSnippet(jonas, title);
    }
    await expect(snippetsOf(page)).not.toContainText(title);
  });
});
