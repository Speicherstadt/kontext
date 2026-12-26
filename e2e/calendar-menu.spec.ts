import { expect, type Locator, test } from "@playwright/test";
import { deletionSent, jmapAs, loginAt, personalAccountId, unique } from "./helpers";

const CALENDARS = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:calendars"];

const day = (offset: number) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(
    new Date(Date.now() + offset * 86_400_000),
  );

/**
 * Ein Termin in Jonas' eigenem Kalender, am UI vorbei angelegt, ohne Einladungen; die Rückgabe
 * räumt ihn wieder ab.
 */
const addEvent = async (event: Record<string, unknown>) => {
  const client = jmapAs("jonas");
  const accountId = await personalAccountId("jonas");
  const { list } = await client.call<{ list: { id: string; isDefault: boolean }[] }>(
    "Calendar/get",
    { accountId },
    CALENDARS,
  );
  const calendar = list.find((c) => c.isDefault) ?? list[0]!;
  const { created } = await client.call<{ created: Record<string, { id: string }> }>(
    "CalendarEvent/set",
    {
      accountId,
      sendSchedulingMessages: false,
      create: {
        e: {
          calendarIds: { [calendar.id]: true },
          timeZone: "Europe/Berlin",
          duration: "PT1H",
          ...event,
        },
      },
    },
    CALENDARS,
  );
  const { id } = created.e!;
  return {
    id,
    /** Ob es ihn noch gibt. */
    exists: async () => {
      const { list: found } = await client.call<{ list: unknown[] }>(
        "CalendarEvent/get",
        { accountId, ids: [id], properties: ["id"] },
        CALENDARS,
      );
      return found.length > 0;
    },
    remove: () => client.call("CalendarEvent/set", { accountId, destroy: [id] }, CALENDARS),
  };
};

test.describe("Rechtsklick auf einen Termin", () => {
  test("in der Woche: Bearbeiten öffnet den Editor, Löschen löscht ohne Rückfrage", async ({
    page,
  }) => {
    const title = unique("Aufmaß Keller");
    const date = day(1);
    const event = await addEvent({ title, start: `${date}T10:00:00` });
    try {
      await loginAt(page, `/calendar?date=${date}&view=week`);
      const block = page.locator(`[data-day="${date}"]`).getByText(title);
      const menu = page.getByRole("menu", { name: title });

      await block.click({ button: "right" });
      await expect(menu.getByRole("menuitem", { name: "Öffnen" })).toBeVisible();
      await menu.getByRole("menuitem", { name: "Bearbeiten" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByLabel("Titel")).toHaveValue(title);
      await dialog.getByRole("button", { name: "Abbrechen" }).click();
      // Zurück im Fenster des Termins, das sich wie gewohnt schließt.
      await expect(dialog.getByRole("button", { name: "Termin löschen" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);

      await block.click({ button: "right" });
      await menu.getByRole("menuitem", { name: "Termin löschen" }).click();
      await expect(block).toHaveCount(0);
      // „Rückgängig“: wieder da, und beim Server nie weg gewesen.
      await page.getByRole("button", { name: "Rückgängig" }).click();
      await expect(block).toBeVisible();
      expect(await event.exists()).toBe(true);

      await block.click({ button: "right" });
      const sent = await deletionSent(page);
      await menu.getByRole("menuitem", { name: "Termin löschen" }).click();
      await expect(block).toHaveCount(0);
      expect(await event.exists()).toBe(true);
      await sent();
      await expect.poll(event.exists).toBe(false);
    } finally {
      await event.remove();
    }
  });

  test("im Monat: Duplizieren öffnet den Editor mit einer Kopie", async ({ page }) => {
    const title = unique("Wartung Heizung");
    const date = day(2);
    const event = await addEvent({ title, start: `${date}T08:00:00` });
    try {
      await loginAt(page, `/calendar?date=${date}&view=month`);
      await page.locator(`[data-month-day="${date}"]`).getByText(title).click({ button: "right" });
      await page
        .getByRole("menu", { name: title })
        .getByRole("menuitem", { name: "Duplizieren" })
        .click();

      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("heading", { name: "Termin duplizieren" })).toBeVisible();
      await expect(dialog.getByLabel("Titel")).toHaveValue(title);
      await dialog.getByRole("button", { name: "Abbrechen" }).click();
      await expect(dialog.getByRole("button", { name: "Duplizieren" })).toBeVisible();
    } finally {
      await event.remove();
    }
  });

  test("auf einem Serientermin: Löschen ab diesem Termin lässt die früheren stehen", async ({
    page,
  }) => {
    const title = unique("Wochenrunde Lager");
    const first = day(0);
    const second = day(7);
    const series = await addEvent({
      title,
      start: `${first}T07:00:00`,
      recurrenceRule: { "@type": "RecurrenceRule", frequency: "weekly", count: 3 },
    });
    try {
      await loginAt(page, `/calendar?date=${second}&view=week`);
      const block = page.locator(`[data-day="${second}"]`).getByText(title);
      await block.click({ button: "right" });
      const menu = page.getByRole("menu", { name: title });
      await menu.getByRole("menuitem", { name: "Löschen" }).click();
      const choices = page.getByRole("menu", { name: "Löschen" });
      await expect(choices.getByRole("menuitem")).toHaveText([
        "Nur diesen Termin löschen",
        "Diesen und alle folgenden löschen",
        "Serie löschen",
      ]);
      const sent = await deletionSent(page);
      await choices.getByRole("menuitem", { name: "Diesen und alle folgenden löschen" }).click();
      await expect(block).toHaveCount(0);
      await sent();
      // Erst ohne Meldung ist nichts mehr offen, und die Seite darf neu laden.
      await expect(page.getByRole("status")).toHaveCount(0);

      await page.goto(`/calendar?date=${first}&view=week`);
      await expect(page.locator(`[data-day="${first}"]`).getByText(title)).toBeVisible();
    } finally {
      await series.remove();
    }
  });
});

/**
 * Hält einen Finger so lange auf dem Element, wie ein langer Druck dauert, und sagt, ob die App
 * das Menü des Systems dabei für sich nimmt.
 */
const pressTakesMenu = (target: Locator) =>
  target.evaluate(async (element) => {
    const box = element.getBoundingClientRect();
    const finger = {
      pointerType: "touch",
      isPrimary: true,
      bubbles: true,
      clientX: box.x + 10,
      clientY: box.y + 10,
    };
    element.dispatchEvent(new PointerEvent("pointerdown", finger));
    await new Promise((resolve) => setTimeout(resolve, 550));
    const menu = new PointerEvent("contextmenu", { ...finger, cancelable: true });
    element.dispatchEvent(menu);
    element.dispatchEvent(new PointerEvent("pointerup", finger));
    return menu.defaultPrevented;
  });

test.describe("Termine am Handy @phone", () => {
  test("ein langer Druck auf einen Termin öffnet kein eigenes Menü @phone", async ({ page }) => {
    const title = unique("Kundentermin Bad");
    const date = day(1);
    const event = await addEvent({ title, start: `${date}T11:00:00` });
    try {
      await loginAt(page, `/calendar?date=${date}&view=day`);
      const block = page.getByText(title);
      await expect(block).toBeVisible();

      expect(await pressTakesMenu(block)).toBe(false);
      await expect(page.getByRole("menu")).toHaveCount(0);
    } finally {
      await event.remove();
    }
  });
});
