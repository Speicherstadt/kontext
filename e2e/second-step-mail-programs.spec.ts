/**
 * Die Pflicht zur zweiten Stufe für Programme, die sich direkt beim Mailserver anmelden, am echten Stalwart
 * (server/second-step-duty/expiry.ts).
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { STALWART_ADMIN } from "../dev/config";
import { createMailAppPassword } from "../src/jmap/app-passwords";
import { createJmapClient } from "../src/jmap/client";
import { changePassword } from "../src/jmap/settings";
import { totp } from "../src/lib/totp";
import { signInWith } from "./company-helpers";
import { inboxSubjects, landsOnStart, login, STALWART } from "./helpers";
import { DATABASE } from "./lane";
import { EVERYWHERE, openWith } from "./mail-programs";
import { withAuthenticator } from "./passkey-helpers";
import {
  createPerson,
  expiredPeople,
  liftDuty,
  type Person,
  setDeadline,
  setupsRemembered,
} from "./second-step-helpers";

const PAST = "2020-01-01T00:00:00.000Z";
const FUTURE = "2099-01-15T12:00:00.000Z";
const LONG = { timeout: 15_000 };

test.afterEach(liftDuty);

const heading = (page: Page) => page.getByRole("heading", { name: "Zweite Stufe einrichten" });

const newPerson = async (page: Page, browser: Browser, name: string) => {
  await login(page, "jonas");
  const person = await createPerson(page, name);
  const own = await (await browser.newContext()).newPage();
  await signInWith(own, person.email, person.password);
  return { person, own };
};

const reaches = (person: Person, password: string, where: string[]) =>
  expect.poll(() => openWith(person.email, password), LONG).toEqual(where);

test.describe("Mailprogramme mit der Pflicht zur zweiten Stufe", () => {
  test("das Passwort endet am Stichtag, ein App-Passwort gilt weiter @phone", async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    const { person, own } = await newPerson(page, browser, "Ole Outlook");
    await landsOnStart(own);
    setDeadline(FUTURE);
    await own.goto("/mail");
    // Der Hinweis führt dorthin, wo es das App-Passwort gibt.
    await own.getByRole("link", { name: "App-Passwort anlegen" }).click();
    const card = own.getByRole("region", { name: "Mailprogramme und Handys" });
    await expect(card.getByRole("button", { name: "App-Passwort anlegen" })).toBeInViewport();
    await card.getByRole("button", { name: "App-Passwort anlegen" }).click();
    await card.getByLabel("Name").fill("Outlook");
    await card.getByRole("button", { name: "App-Passwort erstellen" }).click();
    const app = (await card.getByTestId("app-password").textContent())?.match(/app_\w+/)?.[0] ?? "";
    await card.getByRole("button", { name: "Fertig" }).click();
    expect(await openWith(person.email, app)).toEqual(EVERYWHERE);
    expect(await openWith(person.email, person.password)).toEqual(EVERYWHERE);

    setDeadline(PAST);
    await reaches(person, person.password, []);
    expect(await openWith(person.email, app)).toEqual(EVERYWHERE);

    // Ohne Pflicht ist alles wie vorher.
    await liftDuty();
    expect(await openWith(person.email, person.password)).toEqual(EVERYWHERE);
    expect(await openWith(person.email, app)).toEqual(EVERYWHERE);

    await own.goto("/settings?section=access");
    const list = own.getByRole("region", { name: "Mailprogramme und Handys" });
    await list.getByRole("button", { name: "Widerrufen" }).click();
    await list.getByRole("button", { name: "Ja, weiter" }).click();
    await reaches(person, app, []);
  });

  test("nach dem Ablauf lässt sich ein Passkey einrichten, das Passwort gilt dann wieder", async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    const { person, own } = await newPerson(page, browser, "Paula Passkey");
    setDeadline(PAST);
    await landsOnStart(own);
    await withAuthenticator(own);
    await reaches(person, person.password, []);
    await own.goto("/mail");
    await own.getByRole("button", { name: /^Passkey/ }).click();
    await own.getByLabel("Name").fill("Handy");
    await own.getByLabel("Ihr Passwort").fill("falsch-falsch");
    await own.getByRole("button", { name: "Passkey anlegen" }).click();
    await expect(own.getByText("Das aktuelle Passwort stimmt nicht.")).toBeVisible();
    // Bis zuletzt zu: Auch zwischen den Schritten kommt niemand mit dem Passwort hinein.
    expect(await openWith(person.email, person.password)).toEqual([]);
    await own.getByLabel("Ihr Passwort").fill(person.password);
    await own.getByRole("button", { name: "Passkey anlegen" }).click();
    await own.getByRole("button", { name: "Mit Passkey anmelden" }).click();
    await expect(own).toHaveURL(/\/mail\//);
    expect((await own.request.get("/jmap/session")).status()).toBe(200);
    expect(await openWith(person.email, person.password)).toEqual(EVERYWHERE);
  });

  test("eine neue Person meldet sich mit abgelaufenem Passwort an und richtet einen Code ein", async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    const { person, own } = await newPerson(page, browser, "Nora Neu");
    setDeadline(PAST);
    await reaches(person, person.password, []);
    // Erst weg von der App: Ohne Sitzung liefe sie selbst nach /login und bräche page.goto ab.
    await own.goto("about:blank");
    await own.context().clearCookies();
    await signInWith(own, person.email, person.password);
    await expect(heading(own)).toBeVisible();
    await own.getByRole("button", { name: /Code aus einer Authenticator-App/ }).click();
    const secret = (await own.getByTestId("totp-secret").textContent()) ?? "";
    await own.getByLabel("Ihr Passwort").fill(person.password);
    await own.getByLabel("Bestätigungscode").fill(await totp(secret));
    await own.getByRole("button", { name: "Einrichten und anmelden" }).click();
    await landsOnStart(own);
    expect(await expiredPeople()).not.toContain(person.email);
    expect((await own.request.get("/jmap/session")).status()).toBe(200);
    // Mit Code verlangt Stalwart ihn überall; das Passwort allein reicht weiterhin nicht.
    expect(await openWith(person.email, person.password)).toEqual([]);
  });

  test("der Notausgang gibt alle Passwörter frei und nennt mit --show die Personen", async ({
    page,
    browser,
  }) => {
    test.setTimeout(60_000);
    const { person } = await newPerson(page, browser, "Nils Notausgang");
    setDeadline(PAST);
    await reaches(person, person.password, []);
    const run = async (...args: string[]) =>
      (
        await promisify(execFile)("bun", ["server/second-step-off.ts", ...args], {
          env: {
            ...process.env,
            DATABASE_PATH: DATABASE,
            STALWART_URL: STALWART,
            STALWART_ADMIN_KEY: `${STALWART_ADMIN.user}:${STALWART_ADMIN.password}`,
          },
        })
      ).stdout;
    expect(await run("--show")).toContain(person.email);
    expect(await openWith(person.email, person.password)).toEqual([]);
    expect(await run()).toContain(person.email);
    expect(await openWith(person.email, person.password)).toEqual(EVERYWHERE);
    expect(await expiredPeople()).toEqual([]);
  });

  test("ein App-Passwort, das jemand nach dem Stichtag direkt am Mailserver anlegt, fällt auf", async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    const { person } = await newPerson(page, browser, "Gudrun Geklaut");
    setDeadline(PAST);
    await setupsRemembered();
    await reaches(person, person.password, []);
    const at = (password: string) =>
      createJmapClient({
        origin: STALWART,
        credentials: { username: person.email, password },
      });
    // Angriff: Ein neues Passwort hebt den Ablauf auf, bis der Abgleich ihn neu setzt. Bis dahin
    // entsteht ein App-Passwort, dann kommt das alte Passwort zurück, damit niemand etwas merkt.
    const other = "geklaut-werkbank-kontext";
    // Schreibt der Abgleich gerade dasselbe Konto, lehnt Stalwart mit „serverUnavailable“ ab und ändert
    // nichts. Jeder Wechsel wiederholt sich darum für sich: Bliebe das Zurücksetzen aus, gälte weiter
    // `other`, und jeder neue Versuch käme mit dem falschen Passwort.
    const change = (from: string, to: string) =>
      expect(async () => {
        expect(await changePassword(at(from), from, to)).toBe("ok");
      }).toPass(LONG);
    await expect(async () => {
      await change(person.password, other);
      try {
        await createMailAppPassword(at(other), "Fremdes Handy");
      } finally {
        await change(other, person.password);
      }
    }).toPass(LONG);
    await reaches(person, person.password, []);
    await liftDuty();
    await expect
      .poll(() => inboxSubjects("jonas"), LONG)
      .toContain("Neues App-Passwort für Gudrun Geklaut ohne zweite Stufe");
  });

  test("der Hinweis führt bis zur Karte für Mailprogramme", async ({ page, browser }) => {
    const { own } = await newPerson(page, browser, "Hilde Hinweis");
    await landsOnStart(own);
    setDeadline(FUTURE);
    await own.goto("/mail");
    await own.getByRole("link", { name: "App-Passwort anlegen" }).click();
    await expect(own.getByRole("button", { name: "App-Passwort anlegen" })).toBeInViewport();
  });
});
