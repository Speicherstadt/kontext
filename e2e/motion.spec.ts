/** Was beim Öffnen hereingleitet, und was stehen bleibt (DESIGN.md, „Barrierefreiheit und Bewegung“). */
import { expect, type Locator, type Page, test } from "@playwright/test";
import { addMail, login, unique } from "./helpers";
import { atRest } from "./motion";

type Entry = { name: string; on: string; from: string; ms: number };

/** Schreibt ab jetzt jeden Eintritt mit: welches Element, woher und wie lang. */
const record = (page: Page) =>
  page.evaluate(() => {
    const entries: unknown[] = [];
    Object.assign(window, { entries });
    document.addEventListener(
      "animationstart",
      ({ animationName, target }) => {
        if (!(target instanceof Element) || !animationName.startsWith("enter")) return;
        const style = getComputedStyle(target);
        entries.push({
          name: animationName,
          on: target.closest("main") === target ? "main" : (target.getAttribute("role") ?? ""),
          from: style.getPropertyValue("--enter-x").trim(),
          ms: Number.parseFloat(style.animationDuration) * 1000,
        });
      },
      true,
    );
  });

/** Was seit dem letzten Aufruf hereinkam, wenn alles steht. */
const entered = async (page: Page): Promise<Entry[]> => {
  await atRest(page);
  return page.evaluate(() => (window as unknown as { entries: Entry[] }).entries.splice(0));
};

const inbox = (page: Page) => page.getByRole("list", { name: "Posteingang" });
const reader = (page: Page, subject: string) =>
  page.getByRole("main").getByRole("heading", { name: subject });

const openInbox = async (page: Page) => {
  await login(page);
  await expect(inbox(page).getByRole("listitem").first()).toBeVisible();
  await record(page);
};

/** Ein Übergang zweier Ansichten: wie die alte und die neue gleiten, und was eigens stehen bleibt. */
type Slide = { old: string; new: string; still: string[] };

/** Schreibt ab jetzt jeden Übergang mit. */
const recordSlides = (page: Page) =>
  page.evaluate(() => {
    const slides: Promise<unknown>[] = [];
    Object.assign(window, { slides });
    const start = document.startViewTransition.bind(document);
    const part = (name: string) =>
      getComputedStyle(document.documentElement, `::view-transition-${name}`);
    document.startViewTransition = (options) => {
      const transition = start(options);
      slides.push(
        transition.ready.then(() => ({
          old: part("old(screens)").animationName,
          new: part("new(screens)").animationName,
          still: ["phone-bar", "app-bar"].filter((name) => part(`group(${name})`).width !== "auto"),
        })),
      );
      return transition;
    };
  });

/** Die Übergänge seit dem letzten Aufruf, wenn alles steht. */
const slid = async (page: Page): Promise<Slide[]> => {
  const slides = await page.evaluate(() =>
    Promise.all((window as unknown as { slides: Promise<Slide>[] }).slides.splice(0)),
  );
  await atRest(page);
  return slides;
};

const OPENS = { old: "slide-out-under", new: "slide-in", still: [] };
const CLOSES = { old: "slide-out", new: "slide-in-under", still: [] };
const BESIDE = { old: "slide-out", new: "slide-in", still: ["phone-bar", "app-bar"] };

test.describe("Bewegung am Handy @phone", () => {
  const openPhoneInbox = async (page: Page) => {
    await openInbox(page);
    await recordSlides(page);
  };

  test("Die Mail schiebt sich über die Liste, zurück kommt die Liste darunter hervor", async ({
    page,
  }) => {
    const subject = unique("Bewegung Handy");
    await addMail("jonas", "jonas", subject);
    await openPhoneInbox(page);
    await inbox(page).getByText(subject).click();
    await expect(reader(page, subject)).toBeVisible();
    expect(await slid(page)).toEqual([OPENS]);

    await page.getByRole("button", { name: "Zurück" }).click();
    await expect(inbox(page)).toBeVisible();
    expect(await slid(page)).toEqual([CLOSES]);
  });

  test("Zwischen Liste und Ordnern stehen oberste Zeile und Tab-Leiste still", async ({ page }) => {
    await openPhoneInbox(page);
    await page.locator('a[href*="folders=true"]').click();
    await expect(page.getByRole("heading", { level: 1, name: "Ordner" })).toBeVisible();
    expect(await slid(page)).toEqual([BESIDE]);

    await page.getByRole("link", { name: /^Zurück / }).click();
    await expect(inbox(page)).toBeVisible();
    expect(await slid(page)).toEqual([BESIDE]);
  });

  test("Chat, Aufgabe, Kontakt, Einstellungen und Verwaltung öffnen ebenso", async ({ page }) => {
    await openPhoneInbox(page);
    const opens = async (path: string, row: () => Locator) => {
      await page.goto(path);
      await expect(row()).toBeVisible();
      await recordSlides(page);
      await row().click();
      await expect(row()).toBeHidden();
      expect(await slid(page), path).toEqual([OPENS]);
      await page.goBack();
      await expect(row()).toBeVisible();
      expect(await slid(page), path).toEqual([CLOSES]);
    };
    await opens("/chat", () => page.locator('a[href*="channel="]:visible').first());
    await opens("/contacts", () => page.locator('a[href*="id="]:visible').first());
    const task = unique("Bewegung Aufgabe");
    await page.goto("/tasks");
    await page.getByRole("textbox", { name: "Neue Aufgabe" }).fill(task);
    await page.keyboard.press("Enter");
    await expect(page.getByText(task)).toBeVisible();
    await opens("/tasks", () => page.locator('a[href*="task="]:visible').first());
    await opens("/settings", () => page.locator('a[href*="section="]:visible').first());
    await opens("/admin", () => page.locator('a[href*="section="]:visible').first());
  });

  test("Ein Tipp beendet die Bewegung und trifft schon die neue Ansicht", async ({ page }) => {
    const subject = unique("Bewegung Tipp");
    await addMail("jonas", "jonas", subject);
    await openPhoneInbox(page);
    // So langsam, dass der Test sicher mittendrin tippt.
    await page.addStyleTag({ content: ":root { --slide: 20s linear both !important }" });
    await inbox(page).getByText(subject).click();
    const back = page.getByRole("button", { name: "Zurück" });
    await expect(back).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() =>
          document
            .getAnimations()
            .some((one) => one instanceof CSSAnimation && one.animationName === "slide-in"),
        ),
      )
      .toBe(true);
    const { x, y, width, height } = (await back.boundingBox())!;
    await page.touchscreen.tap(x + width / 2, y + height / 2);
    await expect(inbox(page)).toBeVisible();
  });

  test("Beim Wechsel der App über die Tab-Leiste gleitet nichts", async ({ page }) => {
    await openPhoneInbox(page);
    const tabs = page.getByRole("navigation", { name: "Apps" });
    await tabs.getByRole("link", { name: /^Chat/ }).click();
    await expect(page.getByRole("heading", { name: "Chat" })).toBeVisible();
    await tabs.getByRole("link", { name: /^Mail/ }).click();
    await expect(inbox(page)).toBeVisible();
    expect(await slid(page)).toEqual([]);
  });

  test("Mit „Bewegung reduzieren“ steht die Mail sofort da", async ({ page }) => {
    const subject = unique("Bewegung reduziert");
    await addMail("jonas", "jonas", subject);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openPhoneInbox(page);
    await inbox(page).getByText(subject).click();
    await expect(reader(page, subject)).toBeVisible();
    expect(await slid(page)).toEqual([]);
  });
});

test("Beim Wechsel der Mail gleitet nur der Inhalt, die Leiste bleibt dasselbe Element", async ({
  page,
}) => {
  const [first, second] = [unique("Bewegung eins"), unique("Bewegung zwei")];
  await addMail("jonas", "jonas", first);
  await addMail("jonas", "jonas", second);
  await openInbox(page);
  // Beide schon einmal offen: Sonst stünde auf langsamen Rechnern kurz der Platzhalter dazwischen.
  for (const subject of [second, first]) {
    await inbox(page).getByText(subject).click();
    await expect(reader(page, subject)).toBeVisible();
  }
  const archive = page.getByRole("main").getByRole("button", { name: "Archivieren" });
  const before = await archive.elementHandle();
  await entered(page);
  // Kürzer als 300 ms nach der vorigen gilt als schnelles Blättern, ohne Bewegung (use-next-mail.ts).
  await page.waitForTimeout(350);

  await inbox(page).getByText(second).click();
  await expect(reader(page, second)).toBeVisible();
  expect(await entered(page)).toEqual([{ name: "enter", on: "", from: "14px", ms: 180 }]);
  expect(await archive.evaluate((button, earlier) => button === earlier, before)).toBe(true);

  // Dieselbe Mail zu markieren bewegt nichts.
  await page.getByRole("main").getByRole("button", { name: "Markieren", exact: true }).click();
  await expect(
    page.getByRole("main").getByRole("button", { name: "Markierung entfernen" }),
  ).toBeVisible();
  expect(await entered(page)).toEqual([]);
});

test("Ein Menü ist mit Esc sofort zu, auch im ersten Bild", async ({ page }) => {
  await openInbox(page);
  // Hält das erste Bild fest: Die Animation steht, und Radix hat ihren Beginn noch nicht gehört.
  await page.addStyleTag({ content: "[role=menu] { animation-play-state: paused !important }" });
  await page.evaluate(() =>
    window.addEventListener("animationstart", (event) => event.stopImmediatePropagation(), true),
  );
  await page
    .getByRole("navigation", { name: "Apps" })
    .getByRole("button", { name: /jonas/i })
    .click();
  const menu = page.getByRole("menu");
  await expect(menu).toHaveCSS("animation-name", "enter");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
});
