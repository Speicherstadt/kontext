/**
 * Firma → Protokoll am echten Stalwart: Was in der Firmenverwaltung geschieht, steht mit Person, Konto und
 * Zeit da, lässt sich filtern und als CSV speichern; niemand sonst sieht es, niemand ändert es.
 */
import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { STALWART_ADMIN } from "../dev/config";
import { assertSetOk, CAPABILITIES, createJmapClient } from "../src/jmap/client";
import { newEmployee, stamp } from "./company-helpers";
import { address, choose, login, STALWART } from "./helpers";

const openAudit = async (page: Page) => {
  await page.goto("/settings?section=company-audit");
  await expect(page.getByRole("status").filter({ hasText: /Eintr/ })).toBeVisible();
};

const entries = (page: Page) => page.getByRole("list", { name: "Protokoll" }).getByRole("listitem");

/** Löscht das Konto in Stalwart selbst, mit dessen eigenem Zugang. */
const deleteAccount = async (id: string) => {
  const { user, password } = STALWART_ADMIN;
  const stalwart = createJmapClient({
    origin: STALWART,
    credentials: { username: user, password },
  });
  const using = [CAPABILITIES.core, CAPABILITIES.stalwart];
  assertSetOk(await stalwart.call("x:Account/set", { destroy: [id] }, using), "Account");
};

/** Legt eine Person an und vergibt ihr ein neues Passwort; beide Passwörter zum Suchen. */
const createPerson = async (page: Page, local: string, name: string) => {
  const first = await newEmployee(page, local, name);
  const { employees } = (await (await page.request.get("/api/company")).json()) as {
    employees: { id: string; email: string }[];
  };
  const { id } = employees.find(({ email }) => email === address(local))!;
  const reset = await page.request.post(`/api/company/employees/${id}/password`);
  const { password } = (await reset.json()) as { password: string };
  return { id, passwords: [first, password] };
};

test.describe("Protokoll der Firmenverwaltung", () => {
  test("zeigt, wer wann was an wem geändert hat, auch nach dem Löschen des Kontos", async ({
    page,
  }) => {
    await login(page);
    const local = `protokoll-${stamp()}`;
    const name = `Pia Protokoll ${stamp()}`;
    const { id, passwords } = await createPerson(page, local, name);
    // Abgelehnt: Die Adresse gibt es schon. Davon steht nichts da.
    const again = { email: address(local), fullName: name, admin: false, mailboxIds: [] };
    expect((await page.request.post("/api/company/employees", { data: again })).status()).toBe(400);
    // Der Schlüssel der Tests darf keine Konten löschen: Stalwart lehnt ab, auch davon steht nichts da.
    expect((await page.request.delete(`/api/company/employees/${id}`)).status()).toBe(403);
    await deleteAccount(id);

    await openAudit(page);
    await choose(page.getByLabel("Person oder Konto"), name);
    await expect(entries(page)).toHaveCount(2);
    await expect(entries(page).nth(0)).toContainText("Neues Passwort vergeben");
    await expect(entries(page).nth(1)).toContainText("Person angelegt");
    for (const entry of await entries(page).all()) {
      await expect(entry).toContainText(name);
      await expect(entry).toContainText(address(local));
      await expect(entry).toContainText(/von \S/);
      await expect(entry.locator("time")).toHaveAttribute("datetime", /^20\d\d-/);
    }

    await choose(page.getByLabel("Art"), "Zugang");
    await expect(entries(page)).toHaveCount(1);
    await expect(page.getByRole("status").filter({ hasText: "1 Eintrag" })).toBeVisible();

    const saved = page.waitForEvent("download");
    await page.getByRole("button", { name: "Als CSV exportieren" }).click();
    const file = await saved;
    expect(file.suggestedFilename()).toMatch(/^protokoll-\d{4}-\d\d-\d\d\.csv$/);
    const csv = await readFile(await file.path(), "utf8");
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.trim().split("\r\n")).toHaveLength(2);
    expect(csv).toContain(`"Neues Passwort vergeben";"${name}";"${address(local)}"`);

    const stored = await (await page.request.get("/api/company/audit?limit=500")).text();
    for (const password of passwords) {
      expect(csv).not.toContain(password);
      expect(stored).not.toContain(password);
    }
  });

  test("blättert weiter und stellt den Fokus auf den ersten neuen Eintrag", async ({ page }) => {
    await login(page);
    for (const _ of Array.from({ length: 51 })) {
      const saved = await page.request.put("/api/company/legal-footer", { data: { text: "" } });
      expect(saved.ok()).toBe(true);
    }
    await openAudit(page);
    await choose(page.getByLabel("Art"), "Vorlagen und Aussehen");
    await expect(page.getByText("Die neuesten 50 Einträge")).toBeVisible();
    await expect(entries(page)).toHaveCount(50);
    await page.getByRole("button", { name: "Weitere anzeigen" }).press("Enter");
    await expect(entries(page).nth(50)).toBeFocused();
    // Derselbe Ring wie überall (DESIGN.md), nicht nur ein anderer Hintergrund.
    await expect(entries(page).nth(50)).toHaveCSS("outline-style", "solid");
    await expect(entries(page).nth(50)).toHaveCSS("outline-width", "2px");
  });

  test("behält die Liste, wenn die nächste Seite nicht kommt, und holt sie auf Wunsch", async ({
    page,
  }) => {
    await login(page);
    for (const _ of Array.from({ length: 51 })) {
      await page.request.put("/api/company/legal-footer", { data: { text: "" } });
    }
    const nextPage = "**/api/company/audit?*before=*";
    await page.route(nextPage, (route) => route.abort());
    await openAudit(page);
    await expect(entries(page)).toHaveCount(50);
    const more = page.getByRole("button", { name: "Weitere anzeigen" });
    await more.click();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(entries(page)).toHaveCount(50);
    await page.unroute(nextPage);
    await more.click();
    await expect(entries(page).nth(50)).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("zeigt eine Änderung gleich, auch wenn die Liste eben noch offen war", async ({ page }) => {
    await login(page);
    await page.request.put("/api/company/legal-footer", { data: { text: "" } });
    await openAudit(page);
    await expect(entries(page).first()).toContainText("Pflichtangaben geändert");
    const sections = page.getByRole("navigation", { name: "Einstellungen" });
    await sections.getByText("Team-Chat", { exact: true }).click();
    await expect(entries(page)).toHaveCount(0);
    const other = await page.request.put("/api/company/idle-logout", { data: { minutes: 0 } });
    expect(other.ok()).toBe(true);
    await sections.getByText("Protokoll", { exact: true }).click();
    await expect(entries(page).first()).toContainText("Abmelden bei Inaktivität geändert");
  });

  test("hält auch die Änderung seiner Aufbewahrung fest und fragt vor dem Kürzen", async ({
    page,
  }) => {
    await login(page);
    await page.request.put("/api/company/audit/retention", { data: { days: 365 } });
    await openAudit(page);
    const card = page.getByRole("region", { name: "Aufbewahrung" });
    await choose(card.getByLabel("Einträge aufbewahren"), "6 Monate");
    await card.getByRole("button", { name: "Speichern" }).click();
    const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    await expect(dialog).toContainText("6 Monate");
    await dialog.getByRole("button", { name: "Löschen" }).click();
    const newest = entries(page).first();
    await expect(newest).toContainText("Aufbewahrung des Protokolls geändert");
    await expect(newest).toContainText("Aufbewahrung: 6 Monate");
    await page.request.put("/api/company/audit/retention", { data: { days: 365 } });
  });

  test("bleibt der Firmenverwaltung vorbehalten und lässt sich nicht ändern", async ({ page }) => {
    await login(page);
    const url = "/api/company/audit";
    const before = await (await page.request.get(`${url}?limit=1`)).text();
    const [{ id }] = (JSON.parse(before) as { entries: [{ id: number }] }).entries;
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      for (const path of [url, `${url}/${id}`]) {
        expect((await page.request.fetch(path, { method, data: {} })).status()).toBe(404);
      }
    }
    expect(await (await page.request.get(`${url}?limit=1`)).text()).toBe(before);

    await page.context().clearCookies();
    await login(page, "anna");
    expect((await page.request.get(url)).status()).toBe(403);
    await page.goto("/settings?section=company-audit");
    await expect(page.getByText("nur für Konten mit dem Recht")).toBeVisible();
  });

  test("passt am Handy ohne seitliches Scrollen @phone", async ({ page }) => {
    await login(page);
    await page.request.put("/api/company/legal-footer", { data: { text: "" } });
    await openAudit(page);
    await expect(entries(page).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Als CSV exportieren" })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
});
