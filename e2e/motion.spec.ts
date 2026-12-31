/** Was beim Öffnen hereingleitet, und was stehen bleibt (DESIGN.md, „Barrierefreiheit und Bewegung“). */
import { expect, type Page, test } from "@playwright/test";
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

test.describe("Bewegung am Handy @phone", () => {
  test("Die Mail gleitet von rechts herein, zurück kommt die Liste von links", async ({ page }) => {
    const subject = unique("Bewegung Handy");
    await addMail("jonas", "jonas", subject);
    await openInbox(page);
    await inbox(page).getByText(subject).click();
    await expect(reader(page, subject)).toBeVisible();
    expect(await entered(page)).toEqual([{ name: "enter", on: "main", from: "30%", ms: 240 }]);
    // Steht sie, bleibt kein `transform` zurück: Es lenkte `fixed` und `sticky` darin um.
    await expect(page.getByRole("main")).toHaveCSS("transform", "none");

    await page.getByRole("button", { name: "Zurück" }).click();
    await expect(inbox(page)).toBeVisible();
    expect(await entered(page)).toEqual([{ name: "enter", on: "", from: "-30%", ms: 240 }]);
    // Die Tab-Leiste gehört nicht dazu.
    await expect(
      page
        .getByRole("navigation", { name: "Apps" })
        .locator("xpath=ancestor::*[@data-list-scroller]"),
    ).toHaveCount(0);
  });

  test("Beim Wechsel der App über die Tab-Leiste gleitet nichts", async ({ page }) => {
    await openInbox(page);
    const tabs = page.getByRole("navigation", { name: "Apps" });
    await tabs.getByRole("link", { name: /^Chat/ }).click();
    await expect(page.getByRole("heading", { name: "Chat" })).toBeVisible();
    await tabs.getByRole("link", { name: /^Mail/ }).click();
    await expect(inbox(page)).toBeVisible();
    expect(await entered(page)).toEqual([]);
  });

  test("Mit „Bewegung reduzieren“ steht die Mail sofort da", async ({ page }) => {
    const subject = unique("Bewegung reduziert");
    await addMail("jonas", "jonas", subject);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openInbox(page);
    await inbox(page).getByText(subject).click();
    await expect(reader(page, subject)).toBeVisible();
    for (const { ms } of await entered(page)) expect(ms).toBeLessThan(1);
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

test("Ein Menü ist mit Esc sofort zu, auch im ersten Bild, und fängt keinen Klick ab", async ({
  page,
}) => {
  await openInbox(page);
  // Im selben Atemzug geöffnet und geschlossen, wie es der schnellsten Hand gelingt.
  const left = await page.evaluate(async () => {
    const button = document.querySelector<HTMLElement>('nav[data-app-bar] [aria-haspopup="menu"]')!;
    button.focus();
    button.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    const menu = () => document.querySelector<HTMLElement>('[role="menu"]');
    while (!menu()) await new Promise((done) => setTimeout(done));
    menu()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await new Promise((done) => setTimeout(done, 20));
    return document.querySelectorAll('[role="menu"]').length;
  });
  expect(left).toBe(0);
});
