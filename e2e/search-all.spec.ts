import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { addMail, login, loginAt, unique } from "./helpers";
import { atRest } from "./motion";

/** Strg+K: ein Suchfeld für Mails, Kontakte, Termine, Aufgaben, Einstellungen und Bereiche (#742). */
const dialog = (page: Page) => page.getByRole("dialog", { name: "Alles durchsuchen" });
const field = (page: Page) => page.getByRole("combobox", { name: "Alles durchsuchen" });
const group = (page: Page, name: string) => dialog(page).getByRole("group", { name, exact: true });

const openWithKey = async (page: Page) => {
  // Erst wenn die App steht, hört sie auf die Taste.
  await expect(page.getByRole("navigation", { name: "Apps" }).first()).toBeAttached();
  await page.keyboard.press("Control+k");
  await expect(field(page)).toBeFocused();
};

const violations = async (page: Page) => {
  await atRest(page);
  return (
    await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze()
  ).violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.html).join(", ")}`);
};

test.describe("Suche über alles", () => {
  test("Strg+K öffnet sie überall, Esc schließt sie und gibt den Fokus zurück", async ({
    page,
  }) => {
    await login(page);
    for (const path of ["/mail", "/calendar", "/contacts", "/tasks", "/chat", "/settings"]) {
      await page.goto(path);
      const button = page.getByRole("button", { name: "Alles durchsuchen" });
      await button.focus();
      await openWithKey(page);
      await page.keyboard.press("Escape");
      await expect(dialog(page)).toHaveCount(0);
      await expect(button).toBeFocused();
    }
  });

  test("Strg+K geht auch beim Schreiben und in einer gelesenen Mail", async ({ page }) => {
    const subject = unique("Tastatur im Rahmen");
    await addMail("jonas", "jonas", subject, undefined, "<p>Hier klicken</p>");
    await loginAt(page, "/mail?compose=new");
    const text = page.getByRole("textbox", { name: "Ihre Nachricht …" });
    await text.click();
    await page.keyboard.type("Hallo");
    await openWithKey(page);
    await page.keyboard.press("Escape");
    await expect(text).toBeFocused();
    await expect(text).toHaveText(/Hallo/);

    await page.goto("/mail");
    await page.getByRole("link", { name: new RegExp(subject) }).click();
    await page.frameLocator("iframe").getByText("Hier klicken").click();
    await openWithKey(page);
  });

  test("behält beim Schreiben den Entwurf, wenn man einen Treffer öffnet", async ({ page }) => {
    const subject = unique("Entwurf vor der Suche");
    await loginAt(page, "/mail?compose=new");
    await page.getByRole("textbox", { name: "Ihre Nachricht …" }).click();
    await page.keyboard.type("Angefangen");
    // Gleich weiter, bevor der Entwurf von selbst gespeichert ist.
    await page.getByRole("textbox", { name: "Betreff" }).fill(subject);
    await openWithKey(page);
    await page.keyboard.type("petra keller");
    await expect(group(page, "Kontakte").getByRole("option", { selected: true })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Petra Keller" })).toBeVisible();
    await page
      .getByRole("navigation", { name: "Apps" })
      .getByRole("link", { name: /^Mail/ })
      .click();
    await page.getByRole("link", { name: "Entwürfe" }).first().click();
    await page.getByRole("list", { name: "Entwürfe" }).getByText(subject).click();
    await expect(page.getByRole("textbox", { name: "Ihre Nachricht …" })).toHaveText(/Angefangen/);
  });

  test("öffnet Kontakt, Mail, Termin, Aufgabe, Einstellung und Bereich", async ({ page }) => {
    const word = `Fundstelle${Date.now() % 1_000_000}`;
    await addMail("jonas", "jonas", `Zettel ${word}`);
    await loginAt(page, "/tasks");
    await page.getByRole("textbox", { name: "Neue Aufgabe" }).fill(`Rückruf ${word}`);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("link", { name: new RegExp(word) })).toBeVisible();

    await openWithKey(page);
    await page.keyboard.type(word.toLowerCase());
    // Der Index von Stalwart nimmt eine neue Mail kurz nach ihrer Ankunft auf.
    await expect(async () => {
      await field(page).fill(`${word} `);
      await field(page).fill(word);
      await expect(group(page, "Mail").getByRole("option", { name: new RegExp(word) })).toBeVisible(
        {
          timeout: 2_000,
        },
      );
    }).toPass();
    await group(page, "Aufgaben")
      .getByRole("option", { name: new RegExp(word) })
      .click();
    await expect(page.getByRole("article", { name: `Rückruf ${word}` })).toBeVisible();

    await openWithKey(page);
    await page.keyboard.type(word);
    await group(page, "Mail")
      .getByRole("option", { name: new RegExp(word) })
      .click();
    await expect(page.getByRole("main").getByText(`Zettel ${word}`).first()).toBeVisible();

    await openWithKey(page);
    await page.keyboard.type("wartung halle");
    await group(page, "Kalender")
      .getByRole("option", { name: /Wartung Halle 2/ })
      .click();
    await expect(page.getByRole("dialog", { name: /Wartung Halle 2/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await openWithKey(page);
    await page.keyboard.type("petra keller");
    await expect(group(page, "Kontakte").getByRole("option", { selected: true })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/contacts\?id=/);
    await expect(page.getByRole("heading", { name: "Petra Keller" })).toBeVisible();
    // Weiter geht es mit der Tastatur im Treffer, nicht am Anfang der Seite.
    await expect(page.getByRole("main")).toBeFocused();

    await openWithKey(page);
    await page.keyboard.type("passkey");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/section=security/);

    await openWithKey(page);
    await page.keyboard.type("kalender");
    await group(page, "Bereiche").getByRole("option", { name: "Kalender" }).click();
    await expect(page).toHaveURL(/\/calendar/);
  });

  test("findet eine Mail schon am Anfang des Namens in der Adresse", async ({ page }) => {
    await login(page);
    await openWithKey(page);
    // Nicht „kell“: Das ist schon der Wortstamm von „Keller“, den Stalwart auch ohne Anfang findet.
    await page.keyboard.type("hoffm");
    await expect(
      group(page, "Mail")
        .getByRole("option", { name: /Markus Hoffmann/ })
        .first(),
    ).toBeVisible();
  });

  test("führt mit allen Treffern in den Bereich", async ({ page }) => {
    await loginAt(page, "/contacts");
    await openWithKey(page);
    // In jeder Adresse der Testdaten, also mehr Treffer, als die Suche zeigt.
    await page.keyboard.type("test");
    await dialog(page).getByRole("option", { name: "Alle Treffer in „Kontakte“" }).click();
    await expect(page.getByRole("searchbox", { name: "Kontakte suchen" })).toHaveValue("test");
    await expect(page).toHaveURL(/\/contacts$/);
    await openWithKey(page);
    await page.keyboard.type("weber");
    await dialog(page).getByRole("option", { name: "Alle Treffer in „Mail“" }).click();
    await expect(page).toHaveURL(/\/mail\/all\/search\?q=weber/);
  });

  test("zeigt Einstellungen der Firma nur, wer sie sehen darf", async ({ page }) => {
    await login(page, "anna");
    await openWithKey(page);
    await page.keyboard.type("Darstellung");
    await expect(group(page, "Einstellungen").getByRole("option")).toHaveCount(1);
    await field(page).fill("Mitarbeiter");
    await expect(dialog(page).getByRole("status")).not.toHaveText("Suche läuft …");
    await expect(group(page, "Einstellungen")).toHaveCount(0);
    await expect(group(page, "Verwaltung")).toHaveCount(0);
  });

  test("führt mit dem Recht in die Verwaltung und ihre Bereiche", async ({ page }) => {
    await loginAt(page, "/contacts", "jonas");
    await openWithKey(page);
    await page.keyboard.type("Mitarbeiter");
    await group(page, "Verwaltung").getByRole("option", { name: "Mitarbeiter" }).first().click();
    await expect(page).toHaveURL(/\/admin\?section=employees$/);
    await openWithKey(page);
    await page.keyboard.type("Verwaltung");
    await group(page, "Bereiche").getByRole("option", { name: "Verwaltung" }).click();
    await expect(page).toHaveURL(/\/admin$/);
  });

  test("zeigt die übrigen Treffer mit Hinweis, wenn Mail und Kalender nicht antworten", async ({
    page,
  }) => {
    await loginAt(page, "/contacts");
    await expect(page.getByRole("link", { name: /Petra Keller/ })).toBeVisible();
    await openWithKey(page);
    await page.route(
      (url) => url.pathname.startsWith("/jmap"),
      (route) => route.fulfill({ status: 502, body: "" }),
    );
    await page.keyboard.type("keller");
    await expect(
      group(page, "Kontakte").getByRole("option", { name: /Petra Keller/ }),
    ).toBeVisible();
    await expect(dialog(page).getByRole("status")).toContainText(
      "Keine Antwort von: Mail, Kalender.",
    );
  });

  for (const theme of ["light", "dark"] as const) {
    test(`hält WCAG 2.2 AA ein (${theme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await login(page);
      await openWithKey(page);
      await page.keyboard.type("keller");
      await expect(group(page, "Kontakte")).toBeVisible();
      await expect(dialog(page).getByRole("status")).toContainText("Treffer");
      expect(await violations(page)).toEqual([]);
    });
  }
});

test.describe("Suche über alles am Handy @phone", () => {
  test("öffnet sich über den Knopf in der Mail und über „Mehr“ @phone", async ({ page }) => {
    await login(page);
    const button = page.getByRole("button", { name: "Alles durchsuchen" });
    await button.click();
    await field(page).fill("keller");
    await group(page, "Kontakte")
      .getByRole("option", { name: /Petra Keller/ })
      .click();
    await expect(page.getByRole("heading", { name: "Petra Keller" })).toBeVisible();

    await page.goto("/tasks");
    const more = page.getByRole("button", { name: /^Mehr/ });
    await more.click();
    await page.getByRole("menuitem", { name: "Alles durchsuchen" }).click();
    await expect(field(page)).toBeFocused();
    expect(await violations(page)).toEqual([]);
    await dialog(page).getByRole("button", { name: "Schließen" }).click();
    await expect(more).toBeFocused();
  });

  test("rahmt die Ansicht hinter einem Treffer nicht ein @phone", async ({ page }) => {
    await login(page);
    for (const [name, words] of [
      ["Mail", "keller"],
      ["Kontakte", "petra keller"],
      ["Bereiche", "kalender"],
    ] as const) {
      await page.goto("/mail");
      await page.getByRole("button", { name: "Alles durchsuchen" }).click();
      // Getippt, nicht `fill`: Erst nach einer Taste zeigt der Browser den Ring.
      await expect(field(page)).toBeFocused();
      await page.keyboard.type(words);
      await group(page, name).getByRole("option").first().click();
      const main = page.getByRole("main");
      await expect(main).toBeFocused();
      await expect(main).toHaveCSS("outline-style", "none");
    }
  });

  test("steht still, während die Tastatur aufgeht, und endet über ihr @phone", async ({ page }) => {
    await login(page);
    await page.getByRole("button", { name: "Alles durchsuchen" }).click();
    await expect(group(page, "Bereiche")).toBeVisible();
    await atRest(page);
    const before = await dialog(page).boundingBox();
    // iPhone: Die Tastatur verkleinert nur den sichtbaren Ausschnitt (use-visible-height.ts).
    const visible = await page.evaluate(() => {
      const height = window.innerHeight - 320;
      Object.defineProperty(window.visualViewport!, "height", { value: height });
      window.visualViewport!.dispatchEvent(new Event("resize"));
      return height;
    });
    const list = dialog(page).getByRole("listbox");
    await expect
      .poll(async () => {
        const box = (await list.boundingBox())!;
        return box.y + box.height;
      })
      .toBeLessThanOrEqual(visible);
    expect(await dialog(page).boundingBox()).toEqual(before);
  });

  test("lässt „Neue Mail“ auch auf 320 px ganz im Rand @phone", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await login(page);
    const compose = page.getByRole("link", { name: "Neue Mail" });
    await expect(compose).toBeVisible();
    const box = await compose.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(320 - 16);
  });
});
