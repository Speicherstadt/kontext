/**
 * Anmeldung über Firmenkonto (SSO) and SCIM. The CI's Stalwart has no license (Community), so the
 * section must stay hidden there; the Enterprise view is checked with Kontext's own answers
 * (/api/company/edition, /api/company/sso) given in the page.
 */
import { expect, type Page, test } from "@playwright/test";
import { DEV_DOMAIN } from "../dev/config";
import { login } from "./helpers";

const ENTRY = "Anmeldung über Firmenkonto (SSO)";

const view = {
  enterprise: true,
  known: true,
  directory: {
    issuerUrl: "https://login.microsoftonline.com/tenant-1/v2.0",
    claimUsername: "preferred_username",
    usernameDomain: "",
    claimName: "name",
    claimGroups: "",
    audience: "kontext-app",
    tokenCheck: "jwt",
  },
  client: { clientId: "kontext-app", scopes: "openid email offline_access", hasSecret: true },
  domains: [{ id: "d1", name: DEV_DOMAIN, sso: true, otherDirectory: false, scim: true }],
  redirectUri: "https://kontext.example/api/auth/sso/callback",
  scimUrl: "https://kontext.example/scim/v2",
  scimKey: null,
};

/**
 * Ein Tausch des SCIM-Tokens, bei dem Stalwart das alte erst beim zweiten Versuch löscht; das neue
 * steht trotzdem da, und der Hinweis verschwindet, sobald nur noch ein Token gilt.
 */
const renewsAtSecondTry = async (page: Page) => {
  await page.route("**/api/company/sso", (route) =>
    route.fulfill({ json: { ...view, scimKey: { createdAt: "2026-11-01T10:00:00Z" } } }),
  );
  const answers = [
    { secret: "API_scim_erstes", canDelete: true, oldKept: "Keine Antwort" },
    { secret: "API_scim_zweites", canDelete: true, oldKept: null },
  ];
  await page.route("**/api/company/sso/scim-token", (route) =>
    route.fulfill({ json: answers.shift() }),
  );
  await page.goto("/settings?section=company-sso");
  const card = page.getByRole("region", { name: "Konten über SCIM" });
  const renew = async () => {
    await card.getByRole("button", { name: "Neues Token" }).click();
    await card.getByRole("button", { name: "Ja, weiter" }).click();
  };
  await renew();
  await expect(page.getByTestId("scim-token")).toHaveText("API_scim_erstes");
  await expect(card.getByRole("alert")).toContainText("Das alte Token gilt vermutlich weiter");
  await expect(card.getByRole("alert")).toContainText("Keine Antwort");
  await expectNoSidewaysScroll(page);
  await renew();
  await expect(page.getByTestId("scim-token")).toHaveText("API_scim_zweites");
  await expect(card.getByRole("alert")).toHaveCount(0);
};

const expectNoSidewaysScroll = async (page: Page) => {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
};

/** Kontext answers as if Stalwart had a license and the provider were set up. */
const asEnterprise = async (page: Page) => {
  await page.route("**/api/company/edition", (route) =>
    route.fulfill({ json: { edition: "enterprise" } }),
  );
  await page.route("**/api/company/sso", (route) =>
    route.request().method() === "GET" ? route.fulfill({ json: view }) : route.fallback(),
  );
  await page.route("**/api/company/sso/scim-token", (route) =>
    route.fulfill({ json: { secret: "API_scim_einmal", canDelete: false, oldKept: null } }),
  );
};

test.describe("Anmeldung über Firmenkonto", () => {
  test("bleibt ohne Stalwart Enterprise verborgen", async ({ page }) => {
    await login(page);
    await page.goto("/settings");
    await expect(page.getByRole("link", { name: "Mitarbeiter" })).toBeVisible();
    await expect(page.getByRole("link", { name: ENTRY })).toHaveCount(0);
    await page.goto("/settings?section=company-sso");
    await expect(page.getByTestId("sso-enterprise-only")).toBeVisible();
    await page.goto("/settings?section=employees");
    await expect(page.getByText("SCIM", { exact: true })).toHaveCount(0);
  });

  test("mit Enterprise: Anbieter, Domains, SCIM-Token und markierte Mitarbeiter", async ({
    page,
  }) => {
    await asEnterprise(page);
    await login(page);
    await page.goto("/settings");
    await page.getByRole("link", { name: ENTRY }).click();
    await expect(page.getByTestId("sso-redirect")).toHaveText(view.redirectUri);
    await expect(page.getByLabel("Aussteller-URL (Issuer)")).toHaveValue(view.directory.issuerUrl);
    await expect(page.getByRole("textbox", { name: "Client-ID", exact: true })).toHaveValue(
      "kontext-app",
    );
    await expect(page.getByLabel(`${DEV_DOMAIN}: Anmeldung über Firmenkonto`)).toBeChecked();
    await expect(page.getByLabel(`${DEV_DOMAIN}: Konten über SCIM`)).toBeChecked();
    await expect(page.getByTestId("scim-url")).toHaveText(view.scimUrl);
    await page.getByRole("button", { name: "Token erzeugen" }).click();
    await expect(page.getByTestId("scim-token")).toHaveText("API_scim_einmal");

    await page.goto("/settings?section=employees");
    const list = page.getByRole("list").filter({ hasText: `anna@${DEV_DOMAIN}` });
    await expect(list.getByText("SCIM", { exact: true }).first()).toBeVisible();
    await list.getByText(`anna@${DEV_DOMAIN}`).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("verwaltet dieses Konto über SCIM")).toBeVisible();
    await expect(dialog.getByLabel("Name", { exact: true })).toBeDisabled();
    await expect(dialog.getByRole("button", { name: "Passwort zurücksetzen" })).toHaveCount(0);
  });

  test("warnt nach dem Tausch, wenn das alte SCIM-Token weiter gilt", async ({ page }) => {
    await asEnterprise(page);
    await login(page);
    await renewsAtSecondTry(page);
  });

  test("die Anmeldeseite führt zum Firmenkonto statt nach dem Passwort zu fragen", async ({
    page,
  }) => {
    await page.route("**/api/auth/sign-in/sso/check", (route) =>
      route.fulfill({ json: { sso: true } }),
    );
    await page.goto("/login");
    await page.getByLabel("E-Mail-Adresse").fill(`anna@${DEV_DOMAIN}`);
    await page.getByLabel("E-Mail-Adresse").blur();
    await expect(page.getByTestId("login-sso")).toBeVisible();
    await expect(page.getByLabel("Passwort")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Weiter mit Firmenkonto" })).toBeVisible();
  });

  test("sagt nach dem Rückweg, was nicht geklappt hat", async ({ page }) => {
    await page.goto("/login?sso=failed");
    await expect(page.getByRole("alert")).toContainText("Firmenkonto hat nicht geklappt");
  });
});

test.describe("Anmeldung über Firmenkonto am Handy @phone", () => {
  test("zeigt Anbieter und SCIM ohne seitliches Scrollen @phone", async ({ page }) => {
    await asEnterprise(page);
    await login(page);
    await page.goto("/settings?section=company-sso");
    await expect(page.getByRole("region", { name: "Anbieter" })).toBeVisible();
    await expect(page.getByTestId("scim-url")).toBeVisible();
    await expectNoSidewaysScroll(page);
  });

  test("warnt nach dem Tausch, wenn das alte SCIM-Token weiter gilt @phone", async ({ page }) => {
    await asEnterprise(page);
    await login(page);
    await renewsAtSecondTry(page);
  });
});
