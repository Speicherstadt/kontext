/** Die zweite Stufe als Pflicht ab einem Stichtag, am echten Stalwart (server/second-step-duty). */
import { type Browser, expect, type Page, test } from "@playwright/test";
import { totp } from "../src/lib/totp";
import { signInWith } from "./company-helpers";
import { landsOnStart, login } from "./helpers";
import { withAuthenticator } from "./passkey-helpers";
import {
  createPerson,
  liftDuty,
  type Person,
  setDeadline,
  setupsRemembered,
  turnOnCode,
} from "./second-step-helpers";

const PAST = "2020-01-01T00:00:00.000Z";
const FUTURE = "2099-01-15T12:00:00.000Z";

test.afterEach(liftDuty);

const ownBrowser = async (browser: Browser) => (await browser.newContext()).newPage();
const heading = (page: Page) => page.getByRole("heading", { name: "Zweite Stufe einrichten" });

/** Eine neue Person, in einem eigenen Browser nur mit dem Passwort angemeldet. */
const signedInPerson = async (page: Page, browser: Browser, name: string) => {
  await login(page, "jonas");
  const person = await createPerson(page, name);
  const own = await ownBrowser(browser);
  await signInWith(own, person.email, person.password);
  await landsOnStart(own);
  return { person, own };
};

const signInWithCode = async (page: Page, person: Person, secret: string) => {
  await signInWith(page, person.email, person.password);
  await page.getByLabel("Bestätigungscode").fill(await totp(secret));
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await landsOnStart(page);
};

/** Richtet auf der Seite einen Code ein; zurück kommt das Geheimnis. */
const setUpCode = async (page: Page, { password }: Person) => {
  await page.getByRole("button", { name: /Code aus einer Authenticator-App/ }).click();
  const secret = (await page.getByTestId("totp-secret").textContent()) ?? "";
  await page.getByLabel("Ihr Passwort").fill(password);
  await page.getByLabel("Bestätigungscode").fill(await totp(secret));
  await page.getByRole("button", { name: "Einrichten und anmelden" }).click();
  return secret;
};

test.describe("Zweite Stufe als Pflicht", () => {
  test("die Firmenverwaltung schreibt sie vor und schaltet sie aus", async ({ page, browser }) => {
    test.setTimeout(90_000);
    await login(page, "jonas");
    const boss = await createPerson(page, "Berta Chefin", true);
    await page.goto("/settings?section=employees");
    const card = page.getByRole("region", { name: "Zweite Stufe für alle" });
    await card.getByRole("button", { name: "Vorschreiben" }).click();
    const dialog = page.getByRole("dialog", { name: "Zweite Stufe vorschreiben" });
    await expect(dialog).toContainText("Sie sind selbst ohne zweite Stufe angemeldet");
    await expect(dialog.getByRole("button", { name: "Vorschreiben" })).toBeDisabled();

    const own = await ownBrowser(browser);
    await signInWithCode(own, boss, await turnOnCode(boss));
    await own.goto("/settings?section=employees");
    const ownCard = own.getByRole("region", { name: "Zweite Stufe für alle" });
    await ownCard.getByRole("button", { name: "Vorschreiben" }).click();
    const ownDialog = own.getByRole("dialog", { name: "Zweite Stufe vorschreiben" });
    await expect(ownDialog).toContainText(/\d+ ohne zweite Stufe: /);
    await expect(ownDialog).toContainText(
      "Outlook, Apple Mail und Handys brauchen dann ein App-Passwort",
    );
    await ownDialog.getByRole("button", { name: "Vorschreiben" }).click();
    await expect(ownCard).toContainText("Pflicht ab dem");

    // Wer sie nicht hat, sieht den Hinweis; wer sie hat, nicht.
    await page.goto("/mail");
    const notice = page.getByRole("complementary", { name: "Hinweis zur zweiten Stufe" });
    await expect(notice).toContainText("verlangt Ihre Firma bei der Anmeldung eine zweite Stufe");
    await own.goto("/mail");
    await expect(own.getByRole("navigation", { name: "Apps" }).first()).toBeVisible();
    await expect(own.getByRole("complementary", { name: /zweiten Stufe/ })).toHaveCount(0);
    await notice.getByRole("button", { name: "Hinweis bis morgen schließen" }).click();
    await expect(notice).toHaveCount(0);

    await own.goto("/settings?section=employees");
    await ownCard.getByRole("button", { name: "Ausschalten" }).click();
    await ownCard.getByRole("button", { name: "Ja, weiter" }).click();
    await expect(ownCard).toContainText("Noch freiwillig");
    await own.goto("/settings?section=company-audit");
    await expect(own.getByText("Pflicht zur zweiten Stufe geändert").first()).toBeVisible();
  });

  test("ab dem Stichtag geht nur das Einrichten, danach alles", async ({ page, browser }) => {
    test.setTimeout(90_000);
    const { person, own } = await signedInPerson(page, browser, "Emil Einrichter");
    setDeadline(PAST);

    for (const path of ["/jmap/session", "/api/access/sessions", "/api/mcp-keys", "/api/chat"])
      expect((await own.request.get(path)).status(), path).toBe(403);
    // The open page notices the deadline by itself and may just be loading anew.
    await expect(() => own.goto("/calendar")).toPass();
    await expect(heading(own)).toBeVisible();
    // Eine direkte Adresse des Servers, im Browser geöffnet, führt ebenso dorthin.
    await own.goto("/jmap/session");
    await expect(heading(own)).toBeVisible();

    await own.goto("/calendar");
    await expect(heading(own)).toBeVisible();
    const secret = await setUpCode(own, person);
    await expect(own).toHaveURL(/\/calendar/);
    await expect(own.getByRole("navigation", { name: "Apps" }).first()).toBeVisible();
    await own.goto("/mail");
    await expect(own.getByText("Zweite Stufe für Ihr Konto eingerichtet").first()).toBeVisible();
    // Die Sitzung von vorher ist weg, sie wäre ein zweites Gerät ohne zweite Stufe.
    const { devices } = await (await own.request.get("/api/access/sessions")).json();
    expect(devices).toHaveLength(1);

    // Den Code gibt es nicht mehr: Der Vermerk der Sitzung gilt dann auch nicht mehr.
    await own.goto("/settings?section=security");
    const card = own.getByRole("region", { name: "Anmeldung mit Code" });
    await card.getByRole("button", { name: "Ausschalten" }).click();
    await card.getByLabel("Aktuelles Passwort").fill(person.password);
    await card.getByLabel("Bestätigungscode").fill(await totp(secret));
    await card.getByRole("button", { name: "Ausschalten" }).click();
    await expect
      .poll(async () => (await own.request.get("/jmap/session")).status(), { timeout: 15_000 })
      .toBe(403);
  });

  test("ein Passkey reicht @phone", async ({ page, browser }) => {
    test.setTimeout(90_000);
    const { person, own } = await signedInPerson(page, browser, "Pia Passkey");
    await withAuthenticator(own);
    setDeadline(PAST);
    await own.goto("/mail");
    await expect(heading(own)).toBeVisible();
    await own.getByRole("button", { name: /^Passkey/ }).click();
    await own.getByLabel("Name").fill("Handy");
    await own.getByLabel("Ihr Passwort").fill(person.password);
    await own.getByRole("button", { name: "Passkey anlegen" }).click();
    await expect(own.getByRole("status").filter({ hasText: "Eingerichtet." })).toBeVisible();
    // Eingerichtet ist noch nicht angemeldet.
    expect((await own.request.get("/jmap/session")).status()).toBe(403);
    await own.getByRole("button", { name: "Mit Passkey anmelden" }).click();
    await expect(own).toHaveURL(/\/mail\//);
    expect((await own.request.get("/jmap/session")).status()).toBe(200);
  });

  test("eine neue Person richtet sie bei der ersten Anmeldung ein", async ({ page, browser }) => {
    await login(page, "jonas");
    const person = await createPerson(page, "Nele Neu");
    setDeadline(PAST);
    const own = await ownBrowser(browser);
    await signInWith(own, person.email, person.password);
    await expect(heading(own)).toBeVisible();
    await setUpCode(own, person);
    await landsOnStart(own);
  });

  test("die Anmeldung für einen Agenten geht nach dem Einrichten weiter", async ({
    page,
    browser,
    playwright,
    baseURL,
  }) => {
    await login(page, "jonas");
    const person = await createPerson(page, "Otto Auftrag");
    const callback = "http://127.0.0.1:9999/callback";
    const outside = await playwright.request.newContext({ baseURL });
    const registered = await outside.post("/api/auth/oauth2/register", {
      data: {
        client_name: "Pflicht-Agent",
        redirect_uris: [callback],
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
        scope: "openid offline_access read",
      },
    });
    const { client_id } = await registered.json();
    setDeadline(PAST);
    const own = await ownBrowser(browser);
    const query = new URLSearchParams({
      response_type: "code",
      client_id,
      redirect_uri: callback,
      scope: "openid offline_access read",
      state: "st",
      code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
      code_challenge_method: "S256",
      resource: `${baseURL}/mcp`,
    });
    await own.goto(`/api/auth/oauth2/authorize?${query}`);
    await own.getByLabel("E-Mail-Adresse").fill(person.email);
    await own.getByLabel("Passwort").fill(person.password);
    await own.getByRole("button", { name: "Anmelden", exact: true }).click();
    await expect(heading(own)).toBeVisible();
    await setUpCode(own, person);
    await expect(
      own.getByRole("heading", { name: "Pflicht-Agent möchte mit Kontext arbeiten" }),
    ).toBeVisible();
    await outside.dispose();
  });

  test("Agent, App-Passwort und Hauptpasswort kommen ohne sie nicht mehr hinein", async ({
    page,
    browser,
    playwright,
    baseURL,
  }) => {
    const { person, own } = await signedInPerson(page, browser, "Agnes Agent");
    const data = { name: "Ohne", password: person.password };
    const { key } = await (await own.request.post("/api/mcp-keys", { data })).json();
    const app = await (await own.request.post("/api/app-passwords", { data })).json();
    const outside = await playwright.request.newContext({ baseURL });
    const agent = async () =>
      (
        await outside.post("/mcp", {
          headers: {
            authorization: `Bearer ${key}`,
            accept: "application/json, text/event-stream",
          },
          data: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
        })
      ).status();
    const tasks = async (password: string) =>
      (
        await outside.fetch("/dav/tasks/", {
          method: "PROPFIND",
          headers: {
            authorization: `Basic ${Buffer.from(`${person.email}:${password}`).toString("base64")}`,
          },
        })
      ).status();
    const all = async () => [
      await agent(),
      await tasks(app.password),
      await tasks(person.password),
    ];
    expect(await all()).toEqual([200, 207, 207]);

    setDeadline(FUTURE);
    expect(await all()).toEqual([200, 207, 207]);
    await own.goto("/settings?section=agents");
    await expect(own.getByText("gilt ab dem 15.01.2099 nicht mehr")).toBeVisible();

    setDeadline(PAST);
    expect(await all()).toEqual([403, 401, 401]);
    await outside.dispose();
  });

  test("offene Verbindungen enden, und die offene App geht zur Einrichtung", async ({
    page,
    browser,
  }) => {
    test.setTimeout(60_000);
    const { own } = await signedInPerson(page, browser, "Olga Offen");
    // Aus einem Tab ohne die App: Nur er hält diese Verbindung, und er bleibt stehen.
    const quiet = await own.context().newPage();
    await quiet.goto("/manifest.webmanifest");
    const stream = await quiet.evaluateHandle(() =>
      fetch("/api/live", { signal: AbortSignal.timeout(25_000) }),
    );
    expect(await stream.evaluate(({ status }) => status)).toBe(200);
    setDeadline(PAST);
    // Liest bis zum Ende; bliebe die Verbindung offen, bräche das Zeitlimit ab.
    await stream.evaluate((response) => response.text());
    // Lädt die App gerade nichts, merkt sie es an ihrem eigenen Strom: Den prüft der Server alle zehn
    // Sekunden (CHECK_EVERY_MS in server/second-step-duty/middleware.ts), eine Sekunde später fragt sie neu.
    await expect(heading(own)).toBeVisible({ timeout: 15_000 });
  });

  test("wer am Stichtag gerade schreibt, findet den Text in den Entwürfen", async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    const { own } = await signedInPerson(page, browser, "Tilda Tippt");
    setDeadline(new Date(Date.now() + 20_000).toISOString());
    await own.goto("/mail?compose=new");
    await expect(own.getByRole("complementary", { name: /zweiten Stufe/ })).toBeVisible();
    await own.getByLabel("Betreff").fill("Stichtagsmail");
    await own.getByRole("textbox", { name: "Nachricht" }).click();
    // Ohne Pause: Das Speichern zwei Sekunden nach der letzten Änderung kommt nie dran.
    const typed = async (count: number): Promise<number> => {
      if (own.url().includes("/second-step") || count > 300) return count;
      const ok = await own.keyboard.type(`w${count} `, { delay: 40 }).then(
        () => true,
        () => false,
      );
      return ok ? typed(count + 1) : count;
    };
    expect(await typed(0)).toBeGreaterThan(10);
    await expect(heading(own)).toBeVisible();
    await liftDuty();
    await own.goto("/mail");
    await own
      .getByRole("link", { name: /Entwürfe/ })
      .first()
      .click();
    await expect(own.getByText("Stichtagsmail").first()).toBeVisible();
    await expect(own.getByText(/w0 w1 w2 w3/).first()).toBeVisible();
  });

  test("ein Code, der nicht auf dieser Seite entstand, wird auch gemeldet", async ({
    page,
    browser,
  }) => {
    test.setTimeout(60_000);
    const { person, own } = await signedInPerson(page, browser, "Gerd Gestohlen");
    setDeadline(FUTURE);
    await setupsRemembered();
    // Direkt bei Stalwart, wie es die Einstellungen tun und wie es ein Fremder täte.
    await turnOnCode(person);
    await expect(own.getByText("Zweite Stufe für Ihr Konto eingerichtet").first()).toBeVisible({
      timeout: 20_000,
    });
  });
});
