import { expect, type Page, test } from "@playwright/test";
import { createJmapClient } from "../src/jmap/client";
import { newEmployee, signInWith, stamp } from "./company-helpers";
import {
  address,
  choose,
  goOnToMail,
  inboxMails,
  jmapAs,
  landsOnStart,
  login,
  loginAt,
  personalAccountId,
  recentMails,
  STALWART,
  unique,
} from "./helpers";
import { SCHREIBZEUG } from "./lane";
import { deliverMail } from "./protocols";
import { mailboxHeading, openMailbox } from "./sidebar";

/**
 * Stalwart Enterprise for this page only: the CI's Stalwart has no license, so the app's two
 * questions are answered here (server/company/edition.ts, server/company/license.ts).
 */
const withLicense = async (page: Page) => {
  const license = {
    used: 23,
    limit: 25,
    validTo: new Date(Date.now() + 10 * 24 * 60 * 60_000).toISOString(),
    domain: "weber-haustechnik.test",
  };
  await page.route("**/api/company/edition", (route) =>
    route.fulfill({ json: { edition: "enterprise" } }),
  );
  await page.route("**/api/company/license", (route) => route.fulfill({ json: { license } }));
};

const expectLicenseShown = async (page: Page) => {
  const details = page.getByTestId("stalwart-license");
  await expect(details).toContainText("23 von 25 Postfächern belegt");
  await expect(details).toContainText("Lizenziert für weber-haustechnik.test");
  await expect(details.getByRole("status")).toHaveCount(2);
  await expect(details.getByRole("status").first()).toContainText("noch 2 Postfächer frei");
  await expect(details.getByRole("status").last()).toContainText("Die Lizenz endet am");
};

test.describe("Firmenverwaltung", () => {
  test("nur mit dem Recht sichtbar", async ({ page }) => {
    await loginAt(page, "/settings", "anna");
    await expect(page.getByRole("link", { name: "Darstellung" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Mitarbeiter" })).toHaveCount(0);
    await page.goto("/admin?section=employees");
    await expect(page.getByText("nur für Konten mit dem Recht")).toBeVisible();
    await expect(page.getByTestId("stalwart-edition")).toHaveCount(0);
  });

  test("zeigt die Stalwart-Ausgabe: ohne Lizenz Community", async ({ page }) => {
    await loginAt(page, "/admin?section=employees");
    await expect(page.getByTestId("stalwart-edition")).toHaveText("Community (kostenlos)");
    await expect(page.getByTestId("stalwart-license")).toHaveCount(0);
    expect(await (await page.request.get("/api/company/license")).json()).toEqual({
      license: null,
    });
  });

  test("zeigt mit Enterprise-Lizenz, wie viele Postfächer belegt sind, und warnt", async ({
    page,
  }) => {
    await withLicense(page);
    await loginAt(page, "/admin?section=employees");
    await expect(page.getByTestId("stalwart-edition")).toHaveText("Enterprise (Lizenz aktiv)");
    await expectLicenseShown(page);
  });

  test("zeigt die Lizenz auch am Handy @phone", async ({ page }) => {
    await withLicense(page);
    await loginAt(page, "/admin", "jonas");
    await page.getByRole("link", { name: "Mitarbeiter" }).click();
    await expectLicenseShown(page);
  });

  test("legt einen Mitarbeiter an, der sich anmeldet, und sperrt ihn wieder", async ({
    page,
    browser,
  }) => {
    test.setTimeout(60_000);
    const local = `azubi-${stamp()}`;
    await login(page, "jonas");
    const password = await newEmployee(page, local, "Paul Azubi", "info");
    expect(password).toMatch(/^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/);
    await expect(page.getByRole("button", { name: /Paul Azubi/ })).toBeVisible();

    const paul = await (await browser.newContext()).newPage();
    await signInWith(paul, address(local), password);
    await goOnToMail(paul);
    await expect(mailboxHeading(paul, "info")).toBeVisible();
    // In Dokumente too (the stand-in for Schreibzeug, dev/fake-schreibzeug.ts).
    await paul.goto("/documents");
    await expect(paul.frameLocator("iframe[title=Dokumente]").locator("#who")).toContainText(
      "Angemeldet als",
    );
    const sessionsInDocuments = async () =>
      (await paul.request.get(`${SCHREIBZEUG}/e2e/sessions/${address(local)}`)).json();
    expect(await sessionsInDocuments()).toBe(1);

    await page.getByRole("button", { name: /Paul Azubi/ }).click();
    const dialog = page.getByRole("dialog", { name: "Mitarbeiter bearbeiten" });
    await dialog.getByRole("button", { name: "Zugang sperren" }).click();
    await dialog.getByRole("button", { name: "Ja, weiter" }).click();
    await expect(page.getByRole("status").filter({ hasText: "ist gesperrt" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Paul Azubi.*Gesperrt/ })).toBeVisible();

    // signed out everywhere, Dokumente included, and no new sign-in
    await expect.poll(sessionsInDocuments).toBe(0);
    await paul.reload();
    await expect(paul).toHaveURL(/\/login/);
    await signInWith(paul, address(local), password);
    await expect(paul.getByRole("alert")).toBeVisible();
  });

  test("gemeinsames Postfach mit Mitgliedern und weiterer Adresse", async ({ page }) => {
    const local = `service-${stamp()}`;
    await loginAt(page, "/admin?section=mailboxes", "jonas");
    await page.getByRole("button", { name: "Postfach anlegen" }).click();
    let dialog = page.getByRole("dialog", { name: "Postfach anlegen" });
    await dialog.getByLabel("Name vor dem @").fill(local);
    await dialog.getByLabel("Bezeichnung").fill("Kundendienst");
    await choose(dialog.getByLabel("Zugriff für Sandra Klein"), "Lesen und senden");
    await choose(dialog.getByLabel("Zugriff für Max Becker"), "Lesen und senden");
    await dialog.getByRole("button", { name: "Anlegen" }).click();
    const row = page.getByRole("button", { name: new RegExp(`^${local}@`) });
    await expect(row).toContainText("Max, Sandra");

    await row.click();
    dialog = page.getByRole("dialog", { name: "Postfach bearbeiten" });
    await dialog
      .getByLabel("Adresse hinzufügen")
      .first()
      .fill(`kd-${local}@weber-haustechnik.test`);
    await dialog.getByLabel("Adresse hinzufügen").first().press("Enter");
    await choose(dialog.getByLabel("Zugriff für Max Becker"), "Kein Zugriff");
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(row).toContainText("Sandra");
    await expect(row).not.toContainText("Max");

    // a foreign domain is refused with the server's reason
    await row.click();
    await dialog.getByLabel("Adresse hinzufügen").first().fill("kd@gmail.com");
    await dialog.getByLabel("Adresse hinzufügen").first().press("Enter");
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(dialog.getByRole("alert")).toContainText("gmail.com");
  });

  test("setzt am Handy ein Passwort zurück @phone", async ({ page, browser }) => {
    test.setTimeout(60_000);
    const local = `aushilfe-${stamp()}`;
    await login(page, "jonas");
    await newEmployee(page, local, "Lisa Aushilfe");
    await page.goto("/admin");
    await page.getByRole("link", { name: "Mitarbeiter" }).click();
    // By the address: every run (and --repeat-each) adds another "Lisa Aushilfe".
    await page.getByRole("button", { name: new RegExp(address(local)) }).click();
    const dialog = page.getByRole("dialog", { name: "Mitarbeiter bearbeiten" });
    await dialog.getByRole("button", { name: "Passwort zurücksetzen" }).click();
    await dialog.getByRole("button", { name: "Ja, weiter" }).click();
    const password = (await dialog.getByTestId("new-password").textContent()) ?? "";

    const lisa = await (await browser.newContext()).newPage();
    await signInWith(lisa, address(local), password);
    await landsOnStart(lisa);
  });

  for (const where of ["", " am Handy @phone"])
    test(`führt beim eigenen Passwort zu „Passwort und Sicherheit“${where}`, async ({ page }) => {
      await loginAt(page, "/admin?section=employees", "jonas");
      await page
        .getByRole("listitem")
        .filter({ hasText: address("jonas") })
        .getByRole("button")
        .click();
      const dialog = page.getByRole("dialog", { name: "Mitarbeiter bearbeiten" });
      await expect(dialog.getByText("setzt es ein anderer Admin zurück")).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Passwort zurücksetzen" })).toHaveCount(0);
      // Auch an der Oberfläche vorbei: abgelehnt, und die Anmeldung gilt weiter.
      const { selfId } = await (await page.request.get("/api/company")).json();
      const refused = await page.request.post(`/api/company/employees/${selfId}/password`);
      expect(refused.status()).toBe(400);
      const change = dialog.getByRole("link", { name: "Passwort ändern" });
      expect((await change.boundingBox())!.height).toBeGreaterThanOrEqual(36);
      await change.click();
      await expect(page.getByRole("heading", { name: "Passwort und Sicherheit" })).toBeVisible();
      await expect(page.getByLabel("Aktuelles Passwort").first()).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

  test("zeigt am Handy die Postfächer einer Person ganz im Dialog @phone", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await loginAt(page, "/admin?section=employees", "jonas");
    await page.getByRole("button", { name: new RegExp(address("anna")) }).click();
    const dialog = page.getByRole("dialog", { name: "Mitarbeiter bearbeiten" });
    const name = await dialog.getByLabel("Name", { exact: true }).boundingBox();
    for (const text of [address("rechnung"), "Allgemeine Anfragen", "Rechnungseingang"]) {
      const shown = dialog.getByText(text, { exact: true });
      const box = await shown.boundingBox();
      expect(box!.x + box!.width).toBeLessThanOrEqual(name!.x + name!.width);
      // Ganz zu lesen, nicht abgeschnitten.
      expect(await shown.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    }
  });

  test("gibt ein gemeinsames Postfach nur zum Lesen frei", async ({ page, browser }) => {
    await loginAt(page, "/admin?section=mailboxes", "jonas");
    await page.getByRole("button", { name: /^rechnung@/ }).click();
    const dialog = page.getByRole("dialog", { name: "Postfach bearbeiten" });
    await choose(dialog.getByLabel("Zugriff für Max Becker"), "Nur lesen");
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByRole("button", { name: /^rechnung@/ })).toContainText("nur lesen: Max");

    const max = await (await browser.newContext()).newPage();
    await login(max, "max");
    await openMailbox(max, "rechnung");
    await max
      .getByRole("list", { name: "Posteingang" })
      .getByText("Rechnung 2026-117")
      .first()
      .click();
    await expect(max.getByRole("heading", { name: "Rechnung 2026-117" })).toBeVisible();
    await expect(max.getByRole("button", { name: "Löschen" })).toHaveCount(0);

    // and back, so the other tests see Max without rechnung@
    await page.getByRole("button", { name: /^rechnung@/ }).click();
    await choose(dialog.getByLabel("Zugriff für Max Becker"), "Kein Zugriff");
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByRole("button", { name: /^rechnung@/ })).not.toContainText("Max");
  });

  test("trägt die Abwesenheit eines Kollegen mit Vertretung ein", async ({ page }) => {
    const local = `krank-${stamp()}`;
    await login(page, "jonas");
    await newEmployee(page, local, "Tom Krank");
    await page.getByRole("button", { name: /Tom Krank/ }).click();
    await page.getByRole("button", { name: "Abwesenheit eintragen" }).click();
    const dialog = page.getByRole("dialog", { name: "Abwesenheit von Tom Krank" });
    await dialog.getByLabel("Abwesenheitsnotiz einschalten").check();
    await choose(dialog.getByLabel("Vertretung"), "Anna Weber");
    await dialog.getByLabel("Betreff").fill("Nicht im Büro");
    const save = dialog.getByRole("button", { name: "Speichern" });
    const [sheet, button] = [(await dialog.boundingBox())!, (await save.boundingBox())!];
    // Ganz rechts: 20 px Innenabstand und 1 px Rahmen.
    expect(Math.round(sheet.x + sheet.width - button.x - button.width)).toBe(21);
    await save.click();
    await expect(
      page.getByRole("status").filter({ hasText: "Abwesenheit gespeichert" }),
    ).toBeVisible();

    const id = (await page.request.get("/api/company").then((r) => r.json())).employees.find(
      (e: { email: string }) => e.email === address(local),
    ).id;
    const vacation = await page.request
      .get(`/api/company/employees/${id}/vacation`)
      .then((r) => r.json());
    expect(vacation).toMatchObject({ isEnabled: true, subject: "Nicht im Büro" });
    expect(vacation.textBody).toContain("Anna Weber (anna@weber-haustechnik.test)");
  });

  test("Firmen-Signatur für alle, mit den Angaben jeder Person", async ({ page, browser }) => {
    await loginAt(page, "/admin?section=company-signature", "jonas");
    const editor = page.getByRole("textbox", { name: "Firmen-Signatur" });
    await editor.click();
    await page.keyboard.type("[Name] · Weber Haustechnik · [E-Mail]");
    await page.keyboard.press("Enter");
    await page.keyboard.type("[Position], Tel. [Telefon]");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Mobil [Mobil]");
    await page.getByRole("button", { name: "Speichern und für alle übernehmen" }).click();
    await page.getByRole("button", { name: "Ja, weiter" }).click();
    await expect(page.getByRole("status").filter({ hasText: "übernommen" })).toBeVisible();

    const sandra = jmapAs("sandra");
    const signatures = async () =>
      (
        await sandra.call<{ list: { email: string; textSignature: string }[] }>(
          "Identity/get",
          { accountId: await personalAccountId("sandra") },
          [
            "urn:ietf:params:jmap:core",
            "urn:ietf:params:jmap:mail",
            "urn:ietf:params:jmap:submission",
          ],
        )
      ).list;
    const own = async () =>
      (await signatures()).find((i) => i.email === address("sandra"))?.textSignature;
    // Without her details, their lines are left out.
    const before = await own();
    expect(before).toContain(`Sandra Klein · Weber Haustechnik · ${address("sandra")}`);
    expect(before).not.toContain("Tel.");
    expect(before).not.toContain("Mobil");
    expect((await signatures()).find((i) => i.email === address("info"))?.textSignature).toContain(
      address("info"),
    );

    // Sandra enters hers once; her signature has them at once, the empty mobile stays out.
    const her = await (await browser.newContext()).newPage();
    await loginAt(her, "/settings?section=profile", "sandra");
    const card = her.getByRole("region", { name: "Angaben für die Signatur" });
    await card.getByLabel("Position").fill("Kundendienst");
    await card.getByLabel("Telefon").fill("07223 4711-30");
    await card.getByRole("button", { name: "Speichern" }).click();
    await expect(her.getByRole("status")).toHaveText("Gespeichert, die Signatur ist aktualisiert");
    await expect.poll(own).toContain("Kundendienst, Tel. 07223 4711-30");
    expect(await own()).not.toContain("Mobil");
    // Empty again for the other tests.
    await her.request.put("/api/signature-details", {
      data: { phone: "", mobile: "", position: "", department: "" },
    });

    // empty again, so the other tests start without signatures
    await editor.click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Delete");
    await page.getByRole("button", { name: "Speichern und für alle übernehmen" }).click();
    await page.getByRole("button", { name: "Ja, weiter" }).click();
    await expect(page.getByRole("status").filter({ hasText: "übernommen" }).last()).toBeVisible();
  });

  test("Austritt: sperrt, übergibt das Postfach, leitet weiter und antwortet", async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    const local = `geht-${stamp()}`;
    await login(page, "jonas");
    const password = await newEmployee(page, local, "Karl Geht");
    // By the address: a retry or --repeat-each leaves another "Karl Geht" in the list.
    const karlRow = page.getByRole("button", { name: new RegExp(address(local)) });
    await karlRow.click();
    await page.getByRole("dialog").getByRole("button", { name: "Austritt" }).click();
    const dialog = page.getByRole("dialog", { name: "Austritt von Karl Geht" });
    await choose(dialog.getByLabel("Postfach übergeben an"), "Sandra Klein");
    await choose(dialog.getByLabel("Neue Mails weiterleiten an"), "Anna Weber");
    await expect(dialog.getByLabel("Nachricht")).toHaveValue(/Anna Weber \(anna@/);
    await dialog.getByRole("button", { name: "Austritt durchführen" }).click();
    await page
      .getByRole("alertdialog", { name: /^Karl Geht wird gesperrt/ })
      .getByRole("button", { name: "Austritt durchführen" })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: "Austritt von Karl Geht" }),
    ).toBeVisible();
    await expect(karlRow).toContainText("Gesperrt");

    const sandra = await (await browser.newContext()).newPage();
    await login(sandra, "sandra");
    await expect(mailboxHeading(sandra, local)).toBeVisible();

    const max = await (await browser.newContext()).newPage();
    await login(max, "max");
    const subject = unique("Frage an Karl");
    await max.getByRole("link", { name: "Neue Mail" }).first().click();
    await max.getByRole("combobox", { name: "An" }).fill(address(local));
    await max.keyboard.press("Enter");
    await max.getByLabel("Betreff").fill(subject);
    await max.getByRole("textbox", { name: "Ihre Nachricht …" }).fill("Sind Sie noch da?");
    // Counted: Max keeps the replies of earlier runs (a retry, --repeat-each).
    const replies = async () =>
      (await inboxMails("max")).filter(
        (mail) => mail.subject === "Karl Geht ist nicht mehr bei uns",
      ).length;
    const repliesBefore = await replies();
    await max.getByRole("button", { name: "Senden", exact: true }).click();
    await expect
      .poll(async () => (await inboxMails("anna")).some((mail) => mail.subject === subject), {
        timeout: 30_000,
      })
      .toBe(true);
    await expect.poll(replies, { timeout: 30_000 }).toBe(repliesBefore + 1);

    // While Karl is gone, an out-of-office reply would not switch the offboarding off.
    await karlRow.click();
    await page.getByRole("dialog").getByRole("button", { name: "Abwesenheit eintragen" }).click();
    await expect(page.getByRole("dialog", { name: "Abwesenheit von Karl Geht" })).toContainText(
      "Karl ist ausgetreten",
    );
    await page.keyboard.press("Escape");

    // Back again: mail stays with Karl, no more forwarding.
    await karlRow.click();
    await page.getByRole("dialog").getByRole("button", { name: "Zugang wieder freigeben" }).click();
    // The notice comes once the server is done, the offboarding script switched off with it
    // (PATCH /api/company/employees/:id, server/company/employees.ts). Stalwart drops its cached
    // active script before SieveScript/set answers (crates/jmap/src/sieve/set.rs), so a mail
    // after it is no longer redirected. While the dialog is open, the list is hidden from the
    // accessibility tree, so the row alone would not wait for that.
    await expect(
      page.getByRole("status").filter({ hasText: "Karl Geht kann sich wieder anmelden." }),
    ).toBeVisible();
    await expect(karlRow).not.toContainText("Gesperrt");
    const back = unique("Karl wieder da");
    await deliverMail({
      from: "kunde@beispiel.example",
      fromName: "Ein Kunde",
      to: address(local),
      subject: back,
      body: "Willkommen zurück.",
    });
    const karl = createJmapClient({
      origin: STALWART,
      credentials: { username: address(local), password },
    });
    const karlHas = async () => {
      // His own account by name: a session may list shared mailboxes too, in no set order.
      const { accounts } = await karl.getSession();
      const accountId = Object.entries(accounts).find(
        ([, account]) => account.name === address(local),
      )![0];
      const mails = await recentMails<{ subject: string }>(karl, accountId, ["subject"]);
      return mails.filter((mail) => mail.subject === back).length;
    };
    // Through SMTP and Karl's filters, like the mails above: as long as they may take.
    await expect.poll(karlHas, { timeout: 30_000 }).toBe(1);
    await page.waitForTimeout(2_000);
    expect((await inboxMails("anna")).some((mail) => mail.subject === back)).toBe(false);
  });
});
