/**
 * Firma → Mitarbeiter: wer eine zweite Stufe hat (Code, Passkey, Firmenkonto), und das Zurücksetzen nach
 * einem verlorenen Handy am echten Stalwart: was danach noch gilt und was nicht.
 */
import { type Browser, expect, type Page, test } from "@playwright/test";
import { DEV_DOMAIN } from "../dev/config";
import { createJmapClient } from "../src/jmap/client";
import { enableTwoFactor } from "../src/jmap/settings";
import { newSecret, otpauthUrl, totp } from "../src/lib/totp";
import { signInWith, stamp } from "./company-helpers";
import { address, login, STALWART } from "./helpers";
import { addPasskey, withAuthenticator } from "./passkey-helpers";

type Person = { email: string; name: string; password: string };

const basic = ({ email, password }: Pick<Person, "email" | "password">) => ({
  authorization: `Basic ${Buffer.from(`${email}:${password}`).toString("base64")}`,
});

/** Legt eine Person an, ohne Dialog; `page` ist in der Firmenverwaltung angemeldet. */
const createPerson = async (page: Page, name: string, admin = false): Promise<Person> => {
  const email = address(`handy-${stamp()}`);
  const created = await page.request.post("/api/company/employees", {
    data: { email, fullName: name, admin, mailboxIds: [] },
  });
  return { email, name, password: (await created.json()).password };
};

const signedIn = async (browser: Browser, { email, password }: Person) => {
  const page = await (await browser.newContext()).newPage();
  await withAuthenticator(page);
  await signInWith(page, email, password);
  await expect(page).toHaveURL(/\/mail\//);
  return page;
};

const turnOnCode = async ({ email, password }: Person) => {
  const secret = newSecret();
  const client = createJmapClient({
    origin: STALWART,
    credentials: { username: email, password },
  });
  const url = otpauthUrl(secret, email);
  expect(await enableTwoFactor(client, password, url, await totp(secret))).toBe("ok");
};

const rowOf = (page: Page, { email }: Pick<Person, "email">) =>
  page.getByRole("listitem").filter({ hasText: email });

const openReset = async (page: Page, person: Person) => {
  await rowOf(page, person).getByRole("button").click();
  await page.getByRole("button", { name: "Zweite Stufe zurücksetzen" }).click();
  return page.getByRole("dialog", { name: /Zweite Stufe.*zurücksetzen/ });
};

const expectNoSidewaysScroll = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);

test.describe("Zweite Stufe in der Firmenverwaltung", () => {
  test("setzt Code und Passkey zurück und meldet die Person in Kontext überall ab", async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    await login(page, "jonas");
    const paula = await createPerson(page, "Paula Handy");
    const phone = await signedIn(browser, paula);
    await addPasskey(phone, "Verlorenes Handy", paula.password);

    // Was sie sonst noch verbunden hat: einen Agenten, ein App-Passwort aus Kontext und eins des Mailservers.
    const credentials = { name: "Verloren", password: paula.password };
    const { key } = await (await phone.request.post("/api/mcp-keys", { data: credentials })).json();
    const own = await phone.request.post("/api/app-passwords", { data: credentials });
    const { password: appPassword } = await own.json();
    const stalwart = createJmapClient({
      origin: STALWART,
      credentials: { username: paula.email, password: paula.password },
    });
    const { created } = await stalwart.call<{ created: { a: { secret: string } } }>(
      "x:AppPassword/set",
      {
        create: {
          a: { description: "IMAP", permissions: { "@type": "Inherit" }, allowedIps: {} },
        },
      },
      ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"],
    );
    await turnOnCode(paula);

    const agent = async () =>
      (
        await page.request.post("/mcp", {
          headers: {
            authorization: `Bearer ${key}`,
            accept: "application/json, text/event-stream",
          },
          data: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
        })
      ).status();
    const tasks = async () =>
      (
        await page.request.fetch("/dav/tasks/", {
          method: "PROPFIND",
          headers: basic({ email: paula.email, password: appPassword }),
        })
      ).status();
    const mailserver = async (password: string) =>
      (
        await page.request.get(`${STALWART}/jmap/session`, {
          headers: basic({ email: paula.email, password }),
        })
      ).status();
    expect([await agent(), await tasks()]).toEqual([200, 207]);
    expect(await mailserver(created.a.secret)).toBe(200);
    expect(await mailserver(paula.password)).toBe(402);

    await page.goto("/settings?section=employees");
    await expect(rowOf(page, paula)).toContainText("Code und Passkey");
    const summary = page.getByTestId("second-step-summary");
    const before = Number((await summary.textContent())?.match(/\d+/)?.[0]);

    const dialog = await openReset(page, paula);
    await expect(dialog).toContainText("Code und alle Passkeys");
    await expect(dialog).toContainText("KI-Agenten");
    await dialog.getByRole("button", { name: "Zurücksetzen", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "zurückgesetzt" })).toBeVisible();
    await expect(rowOf(page, paula)).toContainText("Keine zweite Stufe");
    await expect(summary).toContainText(new RegExp(`\\b${before - 1} von`));

    // In Kontext gilt nichts mehr davon; am Mailserver gelten App-Passwort und Passwort.
    await phone.reload();
    await expect(phone).toHaveURL(/\/login/);
    expect([await agent(), await tasks()]).toEqual([401, 401]);
    expect(await mailserver(created.a.secret)).toBe(200);
    expect(await mailserver(paula.password)).toBe(200);

    await phone.getByRole("button", { name: "Mit Passkey anmelden" }).click();
    await expect(phone.getByRole("alert")).toContainText("Dieser Passkey ist hier nicht bekannt");
    await signInWith(phone, paula.email, paula.password);
    await expect(phone).toHaveURL(/\/mail\//);
  });

  test("sagt beim eigenen Konto, dass man abgemeldet wird, und sperrt nicht aus", async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    await login(page, "jonas");
    const chef = await createPerson(page, "Petra Chefin", true);
    const own = await signedIn(browser, chef);
    await turnOnCode(chef);
    await own.goto("/settings?section=employees");
    const dialog = await openReset(own, chef);
    await expect(dialog).toContainText("auch hier");
    await expect(dialog).toContainText("ändern Sie es danach unter Einstellungen");
    await dialog.getByRole("button", { name: "Zurücksetzen", exact: true }).click();
    await expect(own).toHaveURL(/\/login/);
    await signInWith(own, chef.email, chef.password);
    await expect(own).toHaveURL(/\/mail\//);
  });

  test("zeigt beim Firmenkonto keine fehlende zweite Stufe", async ({ page }) => {
    await page.route("**/api/company/edition", (route) =>
      route.fulfill({ json: { edition: "enterprise" } }),
    );
    await page.route("**/api/company/sso", (route) =>
      route.fulfill({
        json: {
          domains: [{ id: "d1", name: DEV_DOMAIN, sso: true, otherDirectory: false, scim: false }],
        },
      }),
    );
    await login(page, "jonas");
    await page.goto("/settings?section=employees");
    const anna = { email: address("anna") };
    await expect(rowOf(page, anna)).toContainText("Über Firmenkonto");
    await expect(page.getByText("Keine zweite Stufe")).toHaveCount(0);
  });
});

test.describe("Zweite Stufe am Handy @phone", () => {
  test("setzt nur einen Passkey zurück @phone", async ({ page, browser }) => {
    test.setTimeout(90_000);
    await login(page, "jonas");
    const paul = await createPerson(page, "Paul Handy");
    const phone = await signedIn(browser, paul);
    await addPasskey(phone, "Verlorenes Handy", paul.password);
    await page.goto("/settings");
    await page.getByRole("link", { name: "Mitarbeiter" }).click();
    await expect(rowOf(page, paul)).toContainText("Passkey");
    await expectNoSidewaysScroll(page);
    const dialog = await openReset(page, paul);
    await expect(dialog).toContainText("Alle Passkeys werden entfernt");
    await expectNoSidewaysScroll(page);
    await dialog.getByRole("button", { name: "Zurücksetzen", exact: true }).click();
    await expect(rowOf(page, paul)).toContainText("Keine zweite Stufe");
    await phone.reload();
    await expect(phone).toHaveURL(/\/login/);
  });
});
