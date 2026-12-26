/**
 * Das neue Passwort gibt es nur einmal: Es bleibt stehen, auch wenn die Firma danach nicht neu lädt
 * (src/features/company/gate.tsx).
 */
import { expect, type Page, test } from "@playwright/test";
import { stamp } from "./company-helpers";
import { loginAt } from "./helpers";

/** Ab hier antwortet /api/company mit 502, bis die zurückgegebene Funktion es wieder freigibt. */
const companyDown = async (page: Page) => {
  await page.route("**/api/company", (route) =>
    route.fulfill({ status: 502, body: "Bad Gateway" }),
  );
  return () => page.unroute("**/api/company");
};

const staleNotice = (page: Page) => page.getByRole("status").filter({ hasText: "veraltet" });

const createsWhileDown = async (page: Page) => {
  const name = `Mia Lehrling ${stamp()}`;
  await loginAt(page, "/settings?section=employees");
  await page.getByRole("button", { name: "Mitarbeiter anlegen" }).click();
  const companyBack = await companyDown(page);
  const dialog = page.getByRole("dialog", { name: "Mitarbeiter anlegen" });
  await dialog.getByLabel("Name", { exact: true }).fill(name);
  await dialog.getByLabel("Name vor dem @").fill(`mia-${stamp()}`);
  await dialog.getByRole("button", { name: "Anlegen" }).click();

  await expect(dialog.getByTestId("new-password")).toHaveText(/^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/);
  // Hinter dem Dialog, aber für Screenreader schon da.
  await expect(staleNotice(page)).toContainText("502");
  await dialog.getByRole("button", { name: "Fertig" }).click();
  await expect(staleNotice(page)).toBeInViewport();
  await expect(page.getByRole("button", { name })).toHaveCount(0);

  await companyBack();
  await staleNotice(page).getByRole("button", { name: "Neu laden" }).press("Enter");
  await expect(page.getByRole("button", { name })).toBeVisible();
  await expect(staleNotice(page)).toHaveCount(0);
  // Der Knopf ist weg: Mit der Tastatur geht es im Inhalt weiter.
  await expect(page.getByRole("main")).toBeFocused();
};

test.describe("Firma lädt nach einer Änderung nicht neu", () => {
  test("nach dem Anlegen bleibt das Passwort, „Neu laden“ holt die Liste nach", async ({
    page,
  }) => {
    await createsWhileDown(page);
  });

  test("nach dem Anlegen bleibt das Passwort, auch am Handy @phone", async ({ page }) => {
    await createsWhileDown(page);
  });
});
