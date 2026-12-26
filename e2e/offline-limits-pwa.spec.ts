/** Grenzen des Lesens ohne Netz (#421): was verschwindet, was gesperrt bleibt und was die App nicht weiß. */
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { signInWith } from "./company-helpers";
import { addMail, address, landsOnStart, login, removeMails, unique } from "./helpers";
import { APP } from "./lane";
import {
  bar,
  everythingStored,
  install,
  mailText,
  onDevice,
  row,
  workerReady,
} from "./offline-helpers";
import { createPerson, setDeadline } from "./second-step-helpers";

test.use({ baseURL: APP });
test.setTimeout(120_000);

const signInButton = (page: Page) => page.getByRole("button", { name: "Anmelden", exact: true });

const signOut = async (page: Page) => {
  await page.getByRole("button", { name: address("jonas"), exact: true }).click();
  await page.getByRole("menuitem", { name: "Abmelden" }).click();
};

/** Angemeldet, installiert, und die Mail liegt auf dem Gerät. */
const withCopy = async (page: Page, context: BrowserContext, subject: string) => {
  await install(context);
  await login(page);
  await workerReady(page);
  await row(page, subject).first().click();
  await expect.poll(() => onDevice(page), { timeout: 20_000 }).toContain('"bodyValues"');
};

test.describe("Nach dem Abmelden bleibt nirgends etwas", () => {
  test("bei hängendem Server und mit einem zweiten Fenster, das weiter lädt", async ({
    page,
    context,
  }) => {
    const subject = unique("Kalkulation Anbau");
    await addMail("jonas", "jonas", subject);
    try {
      await withCopy(page, context, subject);
      const other = await context.newPage();
      await other.goto("/mail");
      await expect(row(other, subject).first()).toBeVisible();
      await context.route("**/api/auth/sign-out", () => new Promise(() => {}));
      await other.evaluate(() => {
        const again = () => window.dispatchEvent(new Event("pagehide"));
        setInterval(again, 5);
      });
      await signOut(page);
      await expect(signInButton(page)).toBeVisible({ timeout: 40_000 });
      await expect(signInButton(other)).toBeVisible({ timeout: 40_000 });
      expect(await everythingStored(page)).not.toContain(subject);
    } finally {
      await context.unrouteAll({ behavior: "ignoreErrors" });
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("wenn das Fenster gleich nach dem Klick ohne Netz zugeht", async ({ page, context }) => {
    const subject = unique("Mahnung Fliesen");
    await addMail("jonas", "jonas", subject);
    try {
      await withCopy(page, context, subject);
      await context.setOffline(true);
      await expect(bar(page)).toBeVisible();
      await signOut(page);
      await page.close();
      const next = await context.newPage();
      await next.goto("/mail");
      await expect(signInButton(next)).toBeVisible({ timeout: 20_000 });
      await expect.poll(() => everythingStored(next)).not.toContain(subject);
    } finally {
      await context.setOffline(false);
      await removeMails("jonas", "jonas", [subject]);
    }
  });
});

test.describe("Zweite Stufe als Pflicht", () => {
  test.afterEach(() => setDeadline(null));

  /** Eine neue Person in der installierten App, nur mit dem Passwort angemeldet. */
  const installedPerson = async (page: Page, context: BrowserContext, name: string) => {
    await login(page, "jonas");
    const person = await createPerson(page, name);
    await install(context);
    // Erst weg von der App: Ohne Sitzung liefe sie selbst nach /login und bräche page.goto ab.
    await page.goto("about:blank");
    await context.clearCookies();
    await signInWith(page, person.email, person.password);
    await landsOnStart(page);
    await workerReady(page);
    await expect.poll(() => onDevice(page), { timeout: 20_000 }).toContain('"locked":false');
    await expect.poll(() => onDevice(page), { timeout: 20_000 }).toContain(person.email);
    return person;
  };

  test("nach der Sperre liest auch ohne Netz niemand mehr etwas", async ({ page, context }) => {
    const { email } = await installedPerson(page, context, "Gesa Gesperrt");
    // Keine Anfrage mehr unterwegs: Eine, die den Stichtag gerade verpasst, führt zur Anmeldung.
    await page.goto("about:blank");
    setDeadline("2020-01-01T00:00:00.000Z");
    await page.goto("/mail");
    await expect(page.getByRole("heading", { name: "Zweite Stufe einrichten" })).toBeVisible();
    await expect.poll(() => onDevice(page)).not.toContain(`"username":"${email}"`);
    await context.setOffline(true);
    await page.goto("/mail");
    await expect(signInButton(page)).toBeVisible({ timeout: 20_000 });
    await context.setOffline(false);
  });

  test("die Seite zum Einrichten sagt ohne Netz, woran es liegt", async ({ page, context }) => {
    await installedPerson(page, context, "Nora Netzlos");
    await context.setOffline(true);
    await page.goto("/second-step");
    await expect(page.getByText(/^Keine Verbindung\./)).toBeVisible({ timeout: 20_000 });
    await context.setOffline(false);
  });
});

test("eine Mail kann ohne Netz nicht mehr als mit: kein Skript, kein Bild von außen", async ({
  page,
  context,
}) => {
  const subject = unique("Prospekt Dämmung");
  const html = `<p>Neue Dämmung ab Lager.</p>
    <script>top.document.title = "übernommen"</script>
    <img src="https://bilder.example.test/a.png" onerror="top.document.title = 'übernommen'">
    <div style="background:url(https://bilder.example.test/b.png)">Hintergrund</div>`;
  await addMail("jonas", "jonas", subject, { name: "Prospekt", email: "p@example.test" }, html);
  const asked: string[] = [];
  context.on("request", (request) => asked.push(decodeURIComponent(request.url())));
  try {
    await withCopy(page, context, subject);
    await context.setOffline(true);
    await page.goto("/mail");
    await row(page, subject).first().click();
    await expect(mailText(page, "Neue Dämmung ab Lager.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Laden", exact: true })).toBeVisible();
    await page.waitForTimeout(1_000);
    expect(asked.filter((url) => url.includes("bilder.example.test"))).toEqual([]);
    expect(await page.title()).not.toContain("übernommen");
    const frame = page.locator("article iframe").first();
    expect(await frame.getAttribute("sandbox")).not.toContain("allow-scripts");
  } finally {
    await context.setOffline(false);
    await removeMails("jonas", "jonas", [subject]);
  }
});

test("behauptet ohne Netz nirgends, es gebe etwas nicht", async ({ page, context }) => {
  await install(context);
  await login(page);
  await workerReady(page);
  await expect.poll(() => onDevice(page), { timeout: 20_000 }).toContain("Petra Keller");
  await context.setOffline(true);
  const shown = page.getByRole("main").last();
  const unknown = "Ohne Netz nicht zu sehen.";
  for (const path of [
    "/documents",
    "/phone",
    "/contacts?manage=other",
    ...["access", "accounts", "agents", "encryption", "employees", "security", "rules"].map(
      (section) => `/settings?section=${section}`,
    ),
  ]) {
    await page.goto(path);
    await expect(shown, path).toContainText(unknown);
    await expect(shown, path).not.toContainText(
      /Keine\.|Noch kein|Ausgeschaltet|nicht (eingerichtet|freigeschaltet)/,
    );
  }
  // Was nur auf diesem Gerät gilt, geht auch ohne Netz.
  await page.goto("/settings?section=appearance");
  await expect(shown).toContainText("Farbschema");

  await page.goto("/calendar");
  await page.getByPlaceholder("Termine suchen").first().fill("Zahnarzt");
  await expect(shown).toContainText(unknown);
  await page.goto("/contacts?q=Petra");
  await page.getByText("Petra Keller").first().click();
  await expect(page.getByText(/^Noch keine Mails mit|^Keine (anstehenden|offenen)/)).toHaveCount(0);
  await expect(page.getByText(unknown).first()).toBeVisible();
  await context.setOffline(false);
});
