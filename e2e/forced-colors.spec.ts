import { expect, type Locator, type Page, test } from "@playwright/test";
import { CATEGORY_COLORS } from "../server/categories/categories";
import { CALENDAR_COLORS } from "../src/features/calendar/calendar-colors";
import { listCalendars } from "../src/jmap/calendar";
import { createEvent, deleteEvent } from "../src/jmap/calendar-write";
import { berlinDay } from "./berlin";
import { address, formatWith, jmapAs, login, personalAccountId, unique } from "./helpers";

/**
 * Kontrastdesigns von Windows (forced-colors) nehmen jedem Element seine Hintergrundfarbe. Was nur
 * aus Fläche besteht, muss dann in Systemfarben dastehen. docs/accessibility.md.
 */
const background = (element: Locator) =>
  element.evaluate(async (node) => {
    // Mitten im Übergang hätte ein Schalter noch die Farbe von vorher.
    await Promise.allSettled(node.getAnimations().map(({ finished }) => finished));
    return getComputedStyle(node).backgroundColor;
  });

/** Ob ein Element diese Farbe wirklich zeigt: Chromium meldet sie auch, wenn es noch die alte malt. */
const paints = async (element: Locator, color: string) => {
  const shot = (await element.screenshot()).toString("base64");
  return element.evaluate(
    async (_, { shot, color }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${shot}`;
      await image.decode();
      const canvas = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
      canvas.drawImage(image, 0, 0);
      const { data } = canvas.getImageData(0, 0, image.width, image.height);
      return Array.from({ length: data.length / 4 }, (_, at) => at * 4).some(
        (at) => `rgb(${data.slice(at, at + 3).join(", ")})` === color,
      );
    },
    { shot, color },
  );
};

/** Was der Browser für eine Systemfarbe einsetzt, als rgb(). */
const systemColor = (page: Page, name: "GrayText" | "Highlight") =>
  page.evaluate((color) => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.color = color;
    const { color: shown } = getComputedStyle(probe);
    probe.remove();
    return shown;
  }, name);

/** Ob ein Element den Rahmen für Ausgewähltes und Hervorgehobenes trägt. */
const expectFramed = async (page: Page, element: Locator) => {
  await expect(element).toHaveCSS("outline-style", "solid");
  await expect(element).toHaveCSS("outline-color", await systemColor(page, "Highlight"));
  await expect(element).toHaveCSS("outline-offset", "-2px");
};
const expectPlain = (element: Locator) => expect(element).toHaveCSS("outline-style", "none");

/** Eine Farbauswahl zeigt jede Farbe, und nur die gewählte hat den Rahmen, keinen zweiten. */
const showsColors = async (page: Page, picker: Locator, count: number, ground: string) => {
  const chosen = picker.getByRole("button", { pressed: true });
  const others = picker.getByRole("button", { pressed: false });
  await expect(chosen).toHaveCount(1);
  await expect(others).toHaveCount(count - 1);
  const dots = await picker.locator("button[aria-pressed] > span").all();
  const shown = await Promise.all(dots.map(background));
  expect(new Set([ground, ...shown]).size).toBe(count + 1);
  await expectFramed(page, chosen);
  await expect(chosen).toHaveCSS("border-top-width", "0px");
  for (const other of await others.all()) await expectPlain(other);
  // Der Tastaturfokus liegt außen, an der gewählten Farbe ist der Rahmen doppelt.
  await page.keyboard.press("Tab");
  await others.last().focus();
  await expect(others.last()).toHaveCSS("outline-style", "solid");
  await expect(others.last()).toHaveCSS("outline-offset", "2px");
  await chosen.focus();
  await expect(chosen).toHaveCSS("outline-style", "double");
};

const sharedAccountId = async (mailbox: string) => {
  const { accounts } = await jmapAs("jonas").getSession();
  return Object.entries(accounts).find(([, { name }]) => name === address(mailbox))![0];
};

for (const colorScheme of ["light", "dark"] as const)
  test.describe(`Mit erzwungenen Farben (${colorScheme})`, () => {
    test.use({ colorScheme });
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme, forcedColors: "active" });
      await login(page, "max");
    });

    test("ist an einem Schalter zu sehen, ob er an ist", async ({ page }) => {
      await page.goto("/settings?section=appearance");
      const looks = async (on: boolean) => {
        const control = page.getByRole("switch", { checked: on }).first();
        const track = control.locator(":scope > span[aria-hidden]");
        await expect(track).toBeVisible();
        const [ground, bar, knob] = await Promise.all([
          background(page.locator("body")),
          background(track),
          background(track.locator("span")),
        ]);
        expect(knob).not.toBe(bar);
        await expect(track).toHaveCSS("outline-style", "solid");
        return { ground, bar };
      };
      await page.getByRole("switch").first().click();
      const on = await looks(true);
      await page.getByRole("switch", { checked: true }).first().click();
      const off = await looks(false);
      expect(on.bar).not.toBe(on.ground);
      expect(on.bar).not.toBe(off.bar);
    });

    test("hat ein deaktivierter Schalter die Systemfarbe dafür, an wie aus", async ({ page }) => {
      await page.goto("/settings?section=appearance");
      const control = page.getByRole("switch").first();
      const track = control.locator(":scope > span[aria-hidden]");
      // Echte Schalter sind meist nur deaktiviert, während sie speichern: zu kurz zum Messen.
      const disable = (disabled: boolean) =>
        control.evaluate((node: HTMLButtonElement, value) => {
          node.disabled = value;
        }, disabled);
      const gray = await systemColor(page, "GrayText");
      const grayed = async () => {
        await disable(true);
        await expect(control).toHaveCSS("opacity", "1");
        await expect(track).toHaveCSS("outline-color", gray);
        const on = (await control.getAttribute("aria-checked")) === "true";
        await expect(on ? track : track.locator("span")).toHaveCSS("background-color", gray);
        expect(await background(track.locator("span"))).not.toBe(await background(track));
        await expect.poll(() => paints(control.locator(":scope > span").first(), gray)).toBe(true);
        await disable(false);
        return on;
      };
      const before = await grayed();
      await control.click();
      await expect(control).toHaveAttribute("aria-checked", String(!before));
      await grayed();
    });

    test("ist zu sehen, was in Navigation, Filter, Auswahlfeld und Farbschema gewählt ist", async ({
      page,
    }) => {
      const framed = (element: Locator) => expectFramed(page, element);
      await page.getByRole("link", { name: /^Mail/ }).first().click();
      const filter = page.getByRole("navigation", { name: "Filter" });
      const all = filter.getByRole("link", { name: "Alle", exact: true });
      const unread = filter.getByRole("link", { name: "Ungelesen", exact: true });
      await framed(all);
      await expectPlain(unread);
      await unread.click();
      await expect(unread).toHaveAttribute("aria-current", "page");
      await expect(all).not.toHaveAttribute("aria-current");
      await expectPlain(all);

      await page.goto("/settings?section=appearance");
      const nav = page.getByRole("link", { name: "Darstellung", exact: true });
      await framed(nav);
      await expectPlain(page.getByRole("link", { name: "Profil", exact: true }));
      const theme = (name: string) => page.locator("label", { hasText: name }).first();
      await framed(theme("Wie das Gerät"));
      await expectPlain(theme("Dunkel"));

      await page.getByRole("combobox", { name: "Sprache" }).click();
      const options = page.getByRole("option");
      await expect(options.nth(0)).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await framed(options.nth(1));
      await expectPlain(options.nth(0));
    });

    test("ist im Menü nur der Eintrag gerahmt, den die Eingabetaste auslöst", async ({ page }) => {
      await page.goto("/settings?section=appearance");
      await page.getByRole("button", { name: address("max") }).click();
      const entry = (name: string) => page.getByRole("menuitem", { name });
      await entry("Einführung").hover();
      await expectFramed(page, entry("Einführung"));
      // Die Seite ist offen, der Router setzt dort aria-current.
      await expect(entry("Einstellungen")).toHaveAttribute("aria-current", "page");
      await expectPlain(entry("Einstellungen"));
    });

    test("ist im Kalenderblatt der gewählte Tag gerahmt, nicht heute", async ({ page }) => {
      await page.goto("/calendar?event=new");
      // Im selben Monat, damit beide Tage im Blatt stehen.
      const chosen = berlinDay(berlinDay(0).endsWith("-01") ? 1 : -1);
      await page.getByLabel("Beginn Datum").fill(chosen);
      await page.getByRole("button", { name: "Kalender öffnen" }).first().click();
      const sheet = page.getByRole("dialog", { name: "Datum wählen" });
      await expectFramed(page, sheet.getByRole("gridcell", { selected: true }));
      const today = sheet.locator(`[data-day="${berlinDay(0)}"]`);
      await expect(today).toHaveAttribute("aria-current", "date");
      await expectPlain(today);
    });

    test("ist im kleinen Monat der gewählte Tag gerahmt, nicht heute", async ({ page }) => {
      const chosen = berlinDay(berlinDay(0).endsWith("-01") ? 1 : -1);
      await page.goto(`/calendar?date=${chosen}`);
      await expectFramed(page, page.locator(`[data-mini-day="${chosen}"]`));
      const today = page.locator(`[data-mini-day="${berlinDay(0)}"]`);
      await expectPlain(today);
      // Blau gibt es hier nicht: Heute ist unterstrichen.
      await expect(today).toHaveCSS("text-decoration-line", "underline");
    });

    for (const view of ["week", "month"])
      test(`ist in der Ansicht der gewählte Tag gerahmt und heute unterstrichen (${view})`, async ({
        page,
      }) => {
        // Ein anderer Tag derselben Woche: montags der Dienstag, sonst der Tag davor.
        const monday = new Date(`${berlinDay(0)}T12:00:00Z`).getUTCDay() === 1;
        const chosen = berlinDay(monday ? 1 : -1);
        const link = (day: string) =>
          page.locator(`[data-day-header="${day}"], [data-month-day="${day}"] > a:first-child`);
        await page.goto(`/calendar?view=${view}&date=${chosen}`);
        await expectFramed(page, link(chosen));
        await expectPlain(link(berlinDay(0)));
        const number =
          view === "week" ? link(berlinDay(0)).locator("span").last() : link(berlinDay(0));
        await expect(number).toHaveCSS("text-decoration-line", "underline");
      });

    test("ist heute auch dann unterstrichen, wenn es gewählt ist", async ({ page }) => {
      await page.goto(`/calendar?view=month&date=${berlinDay(0)}`);
      for (const day of [
        page.locator(`[data-mini-day="${berlinDay(0)}"]`),
        page.locator(`[data-month-day="${berlinDay(0)}"] > a:first-child`),
      ]) {
        await expectFramed(page, day);
        await expect(day).toHaveCSS("text-decoration-line", "underline");
      }
    });

    test("ist im kleinen Monat heute auch dann nicht gerahmt, wenn der gewählte Tag nicht zu sehen ist", async ({
      page,
    }) => {
      const [year, month] = berlinDay(0).split("-").map(Number);
      const nextMonth = new Date(Date.UTC(year!, month!, 15)).toISOString().slice(0, 10);
      await page.goto(`/calendar?date=${nextMonth}`);
      await expectFramed(page, page.locator(`[data-mini-day="${nextMonth}"]`));
      await page.getByRole("button", { name: "Vorheriger Monat" }).click();
      await expect(page.locator(`[data-mini-day="${nextMonth}"]`)).toHaveCount(0);
      const today = page.locator(`[data-mini-day="${berlinDay(0)}"]`);
      await expect(today).toHaveAttribute("aria-current", "date");
      await expectPlain(today);
    });

    test("ist im kleinen Monat heute gerahmt, solange kein anderer Tag gewählt ist", async ({
      page,
    }) => {
      await page.goto("/calendar");
      await expectFramed(page, page.locator(`[data-mini-day="${berlinDay(0)}"]`));
    });

    test("ist an einer gesetzten Schriftgröße im Editor auch der Fokus zu sehen", async ({
      page,
    }) => {
      await page.getByRole("link", { name: /^Mail/ }).first().click();
      await page.getByRole("link", { name: "Neue Mail", exact: true }).first().click();
      await page.getByRole("textbox", { name: "Ihre Nachricht …" }).click();
      await formatWith(page, "Schriftgröße", "Groß", "menuitemradio");
      const size = page.getByRole("button", { name: "Schriftgröße" });
      await expectFramed(page, size);
      // Escape im Menü gibt den Fokus an den Knopf zurück.
      await size.click();
      await page.keyboard.press("Escape");
      await expect(size).toBeFocused();
      await expect(size).toHaveCSS("outline-style", "double");
    });

    test("ist ein deaktivierter Knopf in der Systemfarbe dafür, nicht halb durchsichtig", async ({
      page,
    }) => {
      await page.goto("/settings?section=appearance");
      const field = page.getByRole("combobox", { name: "Sprache" });
      await field.evaluate((node: HTMLButtonElement) => {
        node.disabled = true;
      });
      await expect(field).toHaveCSS("opacity", "1");
      await expect(field).toHaveCSS("color", await systemColor(page, "GrayText"));
    });

    test("ist der Punkt an der Glocke und an neuen Einträgen zu sehen", async ({
      page,
      browser,
    }) => {
      // Einen Punkt trägt, was jemand anders einem gegeben hat.
      const jonas = await (await browser.newContext()).newPage();
      await login(jonas, "jonas");
      const title = unique("Kontrastpunkt");
      const created = await jonas.request.post("/api/tasks", {
        data: {
          accountId: await sharedAccountId("info"),
          title,
          dueDate: berlinDay(1),
          assigneeId: await personalAccountId("max"),
        },
      });
      expect(created.status()).toBe(201);
      await page.reload();
      const bell = page.getByRole("button", { name: /^Benachrichtigungen, \d+ neu$/ });
      const ground = await background(page.locator("body"));
      expect(await background(bell.locator("span"))).not.toBe(ground);
      await bell.click();
      const entry = page
        .getByRole("dialog", { name: "Benachrichtigungen" })
        .getByRole("link", { name: new RegExp(title) });
      expect(await background(entry.locator(":scope > span.rounded-full").last())).not.toBe(ground);
    });

    test("behalten die Punkte der Kategorien neben ihrem Namen ihre Farbe", async ({ page }) => {
      await page.goto("/mail");
      const dots = page
        .getByRole("navigation", { name: "Kategorien" })
        .getByRole("link")
        .locator("span[aria-hidden]");
      await expect(dots).toHaveCount(3);
      const ground = await background(page.locator("body"));
      const shown = await Promise.all((await dots.all()).map(background));
      expect(new Set([ground, ...shown]).size).toBe(4);
    });

    test("zeigt die Farbauswahl einer Kategorie ihre Farben und die gewählte", async ({ page }) => {
      await page.goto("/mail");
      await page
        .getByRole("navigation", { name: "Kategorien" })
        .getByRole("button", { name: "Kategorien bearbeiten …" })
        .click();
      const trigger = page.getByRole("button", { name: "Farbe von „Erledigt“" });
      const ground = await background(page.locator("body"));
      expect(await background(trigger.locator("span"))).not.toBe(ground);
      await trigger.click();
      const picker = page.getByRole("dialog").filter({ hasNot: page.getByRole("textbox") });
      await showsColors(page, picker, CATEGORY_COLORS.length, ground);
    });

    test("zeigt die Farbauswahl eines Kalenders ihre Farben und die gewählte", async ({ page }) => {
      await page.goto("/calendar");
      await page.getByText("Mein Kalender", { exact: true }).first().click({ button: "right" });
      await page.getByRole("menuitem", { name: "Name und Farbe" }).click();
      const picker = page.getByRole("dialog").getByRole("group", { name: "Farbe" });
      await showsColors(
        page,
        picker,
        CALENDAR_COLORS.length,
        await background(page.locator("body")),
      );
    });
  });

test.describe("Am Handy @phone", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await login(page, "max");
  });

  test("ist über den Aufgaben die gewählte Ansicht gerahmt @phone", async ({ page }) => {
    await page.goto("/tasks");
    const views = page.getByRole("navigation", { name: "Aufgaben", exact: true });
    const mine = views.getByRole("link", { name: "Meine Aufgaben" });
    const today = views.getByRole("link", { name: "Heute" });
    await expectFramed(page, mine);
    await expectPlain(today);
    await today.click();
    await expect(today).toHaveAttribute("aria-current", "page");
    await expect(mine).not.toHaveAttribute("aria-current");
  });

  test("ist über dem Tag im Kalender der gewählte Tag gerahmt @phone", async ({ page }) => {
    await page.goto("/calendar");
    const week = page.getByRole("navigation", { name: "Woche", exact: true });
    await expectFramed(page, week.locator('[aria-current="date"]'));
    // Beim Öffnen ist heute gewählt und trotzdem als heute zu erkennen.
    await expect(week.locator('[aria-current="date"] > span:last-child')).toHaveCSS(
      "text-decoration-line",
      "underline",
    );
    await expect(week.getByRole("link")).toHaveCount(7);
    await expectPlain(week.locator("a:not([aria-current])").first());
  });

  test("behalten die Punkte der Termine ihre Farbe: im Monat, in der Liste und der Suche @phone", async ({
    page,
  }) => {
    const client = jmapAs("max");
    const accountId = await personalAccountId("max");
    const [calendar] = await listCalendars(client, accountId);
    const title = unique("Terminpunkt");
    const day = berlinDay(0);
    const id = await createEvent(client, accountId, calendar!.id, {
      title,
      start: `${day}T10:00:00`,
      timeZone: "Europe/Berlin",
      duration: "PT1H",
    });
    try {
      await page.goto(`/calendar?view=month&date=${day}`);
      const ground = await background(page.locator("body"));
      const colored = async (dot: Locator) => {
        await expect(dot).toBeVisible();
        expect(await background(dot)).not.toBe(ground);
      };
      await colored(page.locator(`[data-month-day="${day}"] > a + span > span`).first());
      await page.goto(`/calendar?view=agenda&date=${day}`);
      const entry = page.getByRole("link", { name: new RegExp(title) });
      await colored(entry.locator("span.rounded-full"));
      await page.goto(`/calendar?view=month&date=${day}&q=${encodeURIComponent(title)}`);
      await colored(entry.locator("span.rounded-full"));
    } finally {
      await deleteEvent(client, accountId, id);
    }
  });

  test("gilt der Link zurück zur Übersicht nicht als offene Seite @phone", async ({ page }) => {
    await page.goto("/settings?section=appearance");
    const back = page.getByRole("main").getByRole("link", { name: "Einstellungen", exact: true });
    await expect(back).toBeVisible();
    await expect(back).not.toHaveAttribute("aria-current");
    await expectPlain(back);
  });
});
