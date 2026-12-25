import { expect, type Page, test } from "@playwright/test";
import { DEV_PASSWORD } from "../dev/config";
import packageJson from "../package.json" with { type: "json" };
import { totp } from "../src/lib/totp";
import { address, choose, inboxMails, jmapAs, login, unique } from "./helpers";

/** Die Übersicht: Gruppen mit Namen, und kein Eintrag ragt in den nächsten. */
const overviewInGroups = async (page: Page) => {
  await login(page, "jonas");
  await page.goto("/settings");
  const nav = page.getByRole("navigation", { name: "Einstellungen" });
  const group = (name: string) => nav.getByRole("list", { name, exact: true });
  await expect(group("Mail").getByRole("link", { name: "Signatur" })).toBeAttached();
  await expect(group("Sicherheit").getByRole("link", { name: "Zugänge" })).toBeAttached();
  await expect(
    group("Firma Personen und Postfächer").getByRole("link", { name: "Mitarbeiter" }),
  ).toBeAttached();
  await expect(group("Firma Sicherheit").getByRole("link", { name: "Protokoll" })).toBeAttached();

  // „Aufgaben in anderen Apps“ braucht zwei Zeilen: Sein Text bleibt im eigenen Eintrag.
  const outside = await nav.getByRole("listitem").evaluateAll((items) =>
    items
      .filter((item) => {
        const text = document.createRange();
        text.selectNodeContents(item.querySelector("a > span")!);
        const [inner, outer] = [text.getBoundingClientRect(), item.getBoundingClientRect()];
        return inner.top < outer.top || inner.bottom > outer.bottom || inner.right > outer.right;
      })
      .map((item) => item.textContent),
  );
  expect(outside).toEqual([]);
};

test.describe("Einstellungen", () => {
  test("die Übersicht ist in Gruppen geordnet", async ({ page }) => {
    await overviewInGroups(page);
  });

  test("ein direkter Link zeigt seinen Eintrag in der Übersicht, ein Klick verschiebt sie nicht", async ({
    page,
  }) => {
    // Mit Lizenz kommen Firmenlogo und Firmenanmeldung dazu, hier erst nach den übrigen Einträgen.
    await page.route("**/api/company/edition", async (route) => {
      await expect(page.getByRole("link", { name: "Datensicherung" })).toBeAttached();
      await route.fulfill({ json: { edition: "enterprise" } });
    });
    await login(page, "jonas");
    await page.goto("/settings?section=company-backup");
    const nav = page.getByRole("navigation", { name: "Einstellungen" });
    await expect(nav.getByRole("link", { name: "Serverzustand" })).toBeAttached();
    await expect(nav.locator("[aria-current='page']")).toHaveText("Datensicherung");
    await expect(nav.locator("[aria-current='page']")).toBeInViewport({ ratio: 1 });

    const other = nav.getByRole("link", { name: "Team-Chat" });
    const before = await other.boundingBox();
    await other.click();
    await expect(other).toHaveAttribute("aria-current", "page");
    expect(await other.boundingBox()).toEqual(before);
  });

  test("Signatur erscheint in neuen Mails", async ({ page }) => {
    await login(page, "sandra");
    await page.goto("/settings?section=signature");
    const editor = page.getByRole("textbox", { name: `Signatur ${address("sandra")}` });
    await editor.click();
    await page.keyboard.type("Sandra Klein · Weber Haustechnik");
    await page.getByRole("button", { name: "Speichern" }).first().click();
    await expect(page.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible();

    await page
      .getByRole("link", { name: /^Mail($|, )/ })
      .first()
      .click();
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await expect(page.getByRole("textbox", { name: "Ihre Nachricht …" })).toContainText(
      "Sandra Klein · Weber Haustechnik",
    );
  });

  test("Abwesenheitsnotiz antwortet automatisch", async ({ page, browser }) => {
    await login(page, "max");
    await page.goto("/settings?section=vacation");
    await page.getByLabel("Abwesenheitsnotiz einschalten").check();
    await page.getByLabel("Betreff").fill("Bin im Urlaub");
    await page.getByLabel("Nachricht", { exact: true }).fill("Ab Montag wieder da.");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByRole("status").filter({ hasText: "eingeschaltet" })).toBeVisible();

    const anna = await (await browser.newContext()).newPage();
    await login(anna, "anna");
    const subject = unique("Frage Lager");
    await anna.getByRole("link", { name: "Neue Mail" }).first().click();
    await anna.getByRole("combobox", { name: "An" }).fill(address("max"));
    await anna.keyboard.press("Enter");
    await anna.getByLabel("Betreff").fill(subject);
    await anna.getByRole("textbox", { name: "Ihre Nachricht …" }).fill("Ist das Lager auf?");
    await anna.getByRole("button", { name: "Senden", exact: true }).click();
    await expect
      .poll(
        async () => (await inboxMails("anna")).some((mail) => mail.subject === "Bin im Urlaub"),
        {
          timeout: 20_000,
        },
      )
      .toBe(true);
  });

  test("Sprache wechseln: Englisch und zurück zu wie das Gerät", async ({ page }) => {
    await login(page, "anna");
    await page.goto("/settings?section=appearance");
    await choose(page.getByRole("combobox", { name: "Sprache", exact: true }), "English");
    // Paraglide reloads the page in the new language.
    await expect(page.getByRole("combobox", { name: "Language", exact: true })).toContainText(
      "English",
    );
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { name: "Appearance" }).first()).toBeVisible();

    await choose(page.getByRole("combobox", { name: "Language", exact: true }), /^Same as device/);
    await expect(page.getByRole("combobox", { name: "Sprache", exact: true })).toContainText(
      "Wie das Gerät",
    );
    await expect(page.locator("html")).toHaveAttribute("lang", "de");
  });

  test("App auf diesem Gerät: installieren und als Mailprogramm verwenden", async ({ page }) => {
    await login(page, "anna");
    await page.goto("/settings?section=appearance");
    const card = page.locator("section").filter({ hasText: "App auf diesem Gerät" });
    // Headless Chromium offers no install prompt: the card says how to install instead.
    await expect(card).toContainText("App installieren");
    await card.getByRole("button", { name: "Als Mailprogramm verwenden" }).click();
    await expect(card).toContainText("Der Browser fragt jetzt nach");
  });

  test("ändert das Passwort", async ({ page }) => {
    const next = "werkbank-kaffee-neues-passwort";
    await login(page, "max");
    await page.goto("/settings?section=security");
    await page.getByLabel("Aktuelles Passwort").first().fill("falsch-falsch-falsch");
    await page.getByLabel("Neues Passwort", { exact: true }).fill(next);
    await page.getByLabel("Neues Passwort wiederholen").fill(next);
    await page.getByRole("button", { name: "Passwort ändern" }).click();
    await expect(page.getByRole("alert")).toHaveText("Das aktuelle Passwort stimmt nicht.");

    const changed = page.getByRole("status").filter({ hasText: "Passwort geändert" });
    await page.getByLabel("Aktuelles Passwort").first().fill(DEV_PASSWORD);
    await page.getByRole("button", { name: "Passwort ändern" }).click();
    await expect(changed).toBeVisible();
    // The next change's message must not be mistaken for this one.
    await expect(changed).toBeHidden({ timeout: 10_000 });

    // still signed in with the new password; and back, so the other tests can sign in as Max
    await page.getByLabel("Aktuelles Passwort").first().fill(next);
    await page.getByLabel("Neues Passwort", { exact: true }).fill(DEV_PASSWORD);
    await page.getByLabel("Neues Passwort wiederholen").fill(DEV_PASSWORD);
    await page.getByRole("button", { name: "Passwort ändern" }).click();
    await expect(changed).toBeVisible();
    await expect
      .poll(() =>
        jmapAs("max")
          .getSession()
          .then(
            () => true,
            () => false,
          ),
      )
      .toBe(true);
  });

  test("richtet die Anmeldung mit Code ein und meldet damit an", async ({ page }) => {
    test.setTimeout(60_000);
    await login(page, "sandra");
    await page.goto("/settings?section=security");
    await page.getByRole("button", { name: "Einrichten" }).click();
    const secret = (await page.getByTestId("totp-secret").textContent()) ?? "";
    await page.getByLabel("Bestätigungscode").fill("000000");
    await page.getByLabel("Aktuelles Passwort").nth(1).fill(DEV_PASSWORD);
    await page.getByRole("button", { name: "Einschalten" }).click();
    await expect(page.getByRole("alert").last()).toContainText("Der Code stimmt nicht");
    await page.getByLabel("Bestätigungscode").fill(await totp(secret));
    await page.getByRole("button", { name: "Einschalten" }).click();
    await expect(page.getByRole("status").filter({ hasText: "eingeschaltet" })).toBeVisible();

    await page
      .getByRole("button", { name: address("sandra") })
      .first()
      .click();
    await page.getByRole("menuitem", { name: "Abmelden" }).click();
    await page.getByLabel("E-Mail-Adresse").fill(address("sandra"));
    await page.getByLabel("Passwort").fill(DEV_PASSWORD);
    await page.getByRole("button", { name: "Anmelden", exact: true }).click();
    await page.getByLabel("Bestätigungscode").fill(await totp(secret));
    await page.getByRole("button", { name: "Anmelden", exact: true }).click();
    // back where Sandra was before signing out
    await expect(page.getByRole("heading", { name: "Passwort und Sicherheit" })).toBeVisible();

    await page.goto("/settings?section=security");
    // switched on: only the state and the button, the fields come on asking to switch off
    await expect(page.getByText("Eingeschaltet", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Aktuelles Passwort")).toHaveCount(1);
    await page.getByRole("button", { name: "Ausschalten" }).click();
    await page.getByLabel("Aktuelles Passwort").nth(1).fill(DEV_PASSWORD);
    await page
      .getByLabel("Bestätigungscode")
      .nth(1)
      .fill(await totp(secret));
    await page.getByRole("button", { name: "Ausschalten" }).click();
    await expect(page.getByRole("status").filter({ hasText: "ausgeschaltet" })).toBeVisible();
  });
});

test.describe("Darstellung", () => {
  test("wechselt auf dunkel und bleibt dabei", async ({ page }) => {
    await login(page);
    await page.goto("/settings?section=appearance");
    await page.getByText("Dunkel", { exact: true }).click();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await page.getByText("Hell", { exact: true }).click();
    await expect(page.locator("html")).toHaveClass(/\blight\b/);
    await page.getByText("Wie das Gerät", { exact: true }).click();
  });

  test("zeigt die Version unter „Über Kontext“ und sagt, wenn der Server schon weiter ist", async ({
    page,
    request,
  }) => {
    expect(await (await request.get("/api/version")).json()).toEqual({
      version: packageJson.version,
    });
    await login(page);
    await page.goto("/settings?section=about");
    const card = page.locator("section").filter({ hasText: "Version" }).first();
    await expect(card).toContainText("App auf diesem Gerät");
    await expect(card).toContainText(packageJson.version);
    await expect(card).not.toContainText("Auf dem Server");

    // An update on the server while the device still runs the app it loaded before.
    await page.route("/api/version", (route) => route.fulfill({ json: { version: "99.0.0" } }));
    await page.reload();
    await expect(card).toContainText("Auf dem Server läuft schon 99.0.0.");
  });

  test("führt aus dem Konto-Menü zu „Über Kontext“", async ({ page }) => {
    await login(page);
    await page
      .getByRole("button", { name: address("jonas") })
      .first()
      .click();
    await page.getByRole("menuitem", { name: `Kontext ${packageJson.version}` }).click();
    await expect(page).toHaveURL(/section=about/);
    await expect(page.getByRole("heading", { name: "Über Kontext", level: 2 })).toBeVisible();
  });
});

test.describe("Tab-Leiste am Handy @phone", () => {
  test("legt Kontakte in die Tab-Leiste und setzt sie zurück @phone", async ({ page }) => {
    await login(page);
    const tabBar = page.getByRole("navigation", { name: "Apps" });
    await page.goto("/settings?section=appearance");
    const card = page.locator("section").filter({ hasText: "Tab-Leiste am Handy" });
    await choose(card.getByLabel("Tab-Leiste, Platz 4"), "Kontakte");
    await expect(card).toContainText("Unter „Mehr“: Aufgaben");

    await page.goto("/mail");
    await expect(tabBar.getByRole("link", { name: "Kontakte" })).toBeVisible();
    await expect(tabBar.getByRole("link", { name: "Aufgaben" })).toHaveCount(0);
    await tabBar.getByRole("button", { name: "Mehr" }).click();
    await expect(page.getByRole("menuitem", { name: "Aufgaben" })).toBeVisible();
    await page.keyboard.press("Escape");
    await tabBar.getByRole("link", { name: "Kontakte" }).click();
    await expect(page.getByRole("searchbox", { name: "Kontakte suchen" })).toBeVisible();

    // Picking an app that already has a place swaps the two.
    await page.goto("/settings?section=appearance");
    await choose(card.getByLabel("Tab-Leiste, Platz 1"), "Kontakte");
    await expect(card.getByLabel("Tab-Leiste, Platz 4")).toContainText("Mail");

    await card.getByRole("button", { name: "Zurücksetzen" }).click();
    await expect(card.getByLabel("Tab-Leiste, Platz 1")).toContainText("Mail");
    await expect(card.getByLabel("Tab-Leiste, Platz 4")).toContainText("Aufgaben");
    await page.goto("/mail");
    await expect(tabBar.getByRole("link", { name: "Aufgaben" })).toBeVisible();
  });
});

test.describe("Schalter mit erzwungenen Farben (#750)", () => {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`sind zu sehen, an und aus verschieden (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, forcedColors: "active" });
      await login(page, "jonas");
      await page.goto("/settings?section=appearance");
      const toggle = page.getByRole("switch", { name: "Mails als Unterhaltungen gruppieren" });
      const colors = () =>
        toggle
          .locator(":scope > span")
          .last()
          .evaluate((track) => ({
            track: getComputedStyle(track).backgroundColor,
            knob: getComputedStyle(track.firstElementChild!).backgroundColor,
          }));
      const before = await colors();
      expect(before.knob).not.toBe(before.track);
      const checked = await toggle.getAttribute("aria-checked");
      await toggle.click();
      await expect(toggle).not.toHaveAttribute("aria-checked", checked!);
      // Die Spur wechselt mit einem kurzen Übergang.
      await expect.poll(async () => (await colors()).track).not.toBe(before.track);
      const after = await colors();
      expect(after.knob).not.toBe(after.track);
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-checked", checked!);
    });
  }
});

test.describe("Einstellungen am Handy @phone", () => {
  test("die Übersicht ist in Gruppen geordnet @phone", async ({ page }) => {
    await overviewInGroups(page);
  });

  test("die Übersicht lässt sich bis zum letzten Eintrag scrollen @phone", async ({ page }) => {
    await login(page, "jonas");
    await page.goto("/settings");
    const last = page.getByRole("link", { name: "Umzug" });
    // The Firmenverwaltung shows once the admin check answers; only then is the list full length.
    await expect(last).toBeAttached();
    await expect(last).not.toBeInViewport();
    // Scrolled as a finger would, not programmatically: that also moves a clipped container.
    const first = page.getByRole("link", { name: "Profil" });
    const box = (await first.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 2000);
    await expect(last).toBeInViewport();
    await last.click();
    await expect(page.getByRole("heading", { name: "Umzug", level: 2 })).toBeVisible();
  });
});

test.describe("Angaben für die Signatur am Handy @phone", () => {
  test("stehen im Profil", async ({ page }) => {
    await login(page, "max");
    await page.goto("/settings?section=profile");
    const card = page.getByRole("region", { name: "Angaben für die Signatur" });
    for (const field of ["Position", "Abteilung", "Telefon", "Mobil"]) {
      await expect(card.getByLabel(field)).toBeVisible();
    }
  });
});
