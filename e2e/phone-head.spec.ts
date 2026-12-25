import { type ElementHandle, expect, type Locator, type Page, test } from "@playwright/test";
import { addMail, address, jmapAs, login, personalAccountId, removeMails, unique } from "./helpers";

/** Der Bereich, der eine Liste scrollt: am Handy samt Kopf, am Desktop nur die Zeilen (#604). */
const scrollerOf = async (list: Locator) =>
  (await list.evaluateHandle((element) => {
    const scrolls = (at: Element) =>
      /auto|scroll/.test(getComputedStyle(at).overflowY) && at.scrollHeight > at.clientHeight;
    const up = (at: Element | null): Element =>
      !at || scrolls(at) ? (at ?? document.body) : up(at.parentElement);
    return up(element.parentElement);
  }))!;

/** In kleinen Schritten wie ein Finger, damit die Zeilen unterwegs gemessen werden. */
const scrollDown = async (page: Page, list: Locator, by: number) => {
  const scroller = await scrollerOf(list);
  for (let step = 0; step < by / 100; step++) {
    await scroller.evaluate((element) => element.scrollBy(0, 100));
    await page.waitForTimeout(40);
  }
  return scroller;
};

/** Der Posteingang von Jonas aus dem Seed ist länger als ein Handy. */
const openInbox = async (page: Page) => {
  await login(page);
  const list = page.getByRole("list", { name: "Posteingang" });
  await expect(list.getByRole("listitem").first()).toBeVisible();
  return list;
};

/** Rückwärts durch die Liste: Was den Fokus hat, liegt nie ganz hinter der Auswahl-Leiste. */
const focusStaysVisible = async (page: Page) => {
  const start = await page.evaluate(() => {
    // Der Anfang: das unterste Kästchen im Bild.
    const boxes = [...document.querySelectorAll<HTMLElement>("li input[type=checkbox]")];
    boxes.findLast((at) => at.getBoundingClientRect().bottom < innerHeight - 80)?.focus();
    return document.activeElement?.tagName;
  });
  expect(start).toBe("INPUT");
  for (let step = 0; step < 24; step++) {
    await page.keyboard.press("Shift+Tab");
    const covered = await page.evaluate(() => {
      const element = document.activeElement!;
      const { left, top, width, height } = element.getBoundingClientRect();
      const at = document.elementFromPoint(left + width / 2, top + height / 2);
      const row = element.closest("li");
      const seen =
        element.contains(at) || at?.contains(element) || (row && row === at?.closest("li"));
      return seen ? "" : `${element.tagName} ${element.textContent} bei ${top}`;
    });
    expect(covered).toBe("");
  }
};

/** Wer die stehende Leiste bedient, bleibt, wo er in der Liste ist. */
const barKeepsPlace = async (page: Page, scroller: ElementHandle<Element>) => {
  const place = () => scroller.evaluate((element) => element.scrollTop);
  const before = await place();
  expect(before).toBeGreaterThan(0);
  const all = page.getByRole("checkbox", { name: "Alle auswählen" });
  const bar = page.locator("header > div").filter({ has: all });
  await all.evaluate((box: HTMLElement) => box.focus());
  expect(await place()).toBe(before);
  const inBar = () => bar.evaluate((element) => element.contains(document.activeElement));
  const steps: number[] = [];
  await page.keyboard.press("Tab");
  while (await inBar()) {
    steps.push(await place());
    await page.keyboard.press("Tab");
  }
  expect(steps.length).toBeGreaterThan(0);
  expect(new Set(steps)).toEqual(new Set([before]));
  await scroller.evaluate((element, top) => element.scrollTo(0, top), before);
};

/** Rückt die Mitte einer Zeile an diese Stelle; wiederholt, weil neue Zeilen erst gemessen werden. */
const moveRowTo = async (page: Page, scroller: ElementHandle<Element>, row: Locator, y: number) => {
  const middle = () =>
    row.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return box.top + box.height / 2;
    });
  for (let step = 0; step < 3; step++) {
    await scroller.evaluate((element, by) => element.scrollBy(0, by), (await middle()) - y);
    await page.waitForTimeout(200);
  }
  expect(Math.abs((await middle()) - y)).toBeLessThan(5);
};

/**
 * Die Leiste geht mit dem Fokus darin, die gewählte Zeile liegt hinter ihr oder unter dem Bild: Den
 * Fokus bekommt eine Zeile, die zwischen Leiste und unterem Rand zu sehen ist, und nichts springt.
 */
const focusGoesToShownRow = async (page: Page, scroller: ElementHandle<Element>) => {
  const clear = page.getByRole("button", { name: "Auswahl aufheben" });
  const bar = (await page.locator("header > div").filter({ has: clear }).boundingBox())!;
  const before = await scroller.evaluate((element) => element.scrollTop);
  await clear.evaluate((button: HTMLElement) => button.focus({ preventScroll: true }));
  await page.keyboard.press("Enter");
  await expect(clear).toBeHidden();
  const focused = page.locator("li a:focus");
  await expect(focused).toHaveCount(1);
  const row = (await focused.boundingBox())!;
  const frame = await scroller.evaluate((element) => element.getBoundingClientRect().bottom);
  expect(row.y + row.height / 2).toBeGreaterThanOrEqual(bar.y + bar.height);
  expect(row.y + row.height / 2).toBeLessThanOrEqual(frame);
  expect(await scroller.evaluate((element) => element.scrollTop)).toBe(before);
};

/** Nach „Auswahl aufheben“ per Taste steht der Fokus auf einer sichtbaren Zeile (#751). */
const focusReturnsToList = async (page: Page, scroller: ElementHandle<Element>) => {
  const before = await scroller.evaluate((element) => element.scrollTop);
  const clear = page.getByRole("button", { name: "Auswahl aufheben" });
  await clear.evaluate((button: HTMLElement) => button.focus());
  await page.keyboard.press("Enter");
  await expect(clear).toBeHidden();
  const middle = await scroller.evaluate((element) => {
    const view = element.getBoundingClientRect();
    const row = document.activeElement?.closest("li")?.getBoundingClientRect();
    return row && { above: row.top + row.height / 2 - view.top, view: view.height };
  });
  expect(middle).toBeTruthy();
  expect(middle!.above).toBeGreaterThanOrEqual(0);
  expect(middle!.above).toBeLessThanOrEqual(middle!.view);
  expect(await scroller.evaluate((element) => element.scrollTop)).toBe(before);
};

/** Ein Posteingang, länger als die Liste auf einmal zeichnet. */
const withManyMails = async (run: () => Promise<void>) => {
  const subjects = Array.from({ length: 40 }, (_, index) => unique(`Lange Liste ${index}`));
  await Promise.all(subjects.map((subject) => addMail("max", "max", subject)));
  try {
    await run();
  } finally {
    await removeMails("max", "max", subjects);
  }
};

const mailHead = (page: Page) => [
  page.getByRole("heading", { name: "Posteingang" }),
  page.getByRole("combobox", { name: "Suchen", exact: true }),
  page.getByRole("link", { name: "Ungelesen", exact: true }),
];

const headScrollsAway = async (page: Page) => {
  const list = await openInbox(page);
  for (const part of mailHead(page)) await expect(part).toBeInViewport({ ratio: 1 });
  const scroller = await scrollDown(page, list, 500);
  for (const part of mailHead(page)) await expect(part).not.toBeInViewport();
  // Die Zeilen füllen den Platz bis an den oberen Rand, ohne Lücke.
  const covered = await scroller.evaluate((element) => {
    const { left, top, width } = element.getBoundingClientRect();
    return Boolean(document.elementFromPoint(left + width / 2, top + 4)?.closest("li"));
  });
  expect(covered).toBe(true);
  await scroller.evaluate((element) => element.scrollTo(0, 0));
  for (const part of mailHead(page)) await expect(part).toBeInViewport({ ratio: 1 });
};

test.describe("Kopf der Mail-Liste am Handy @phone", () => {
  test("scrollt mit den Mails weg und ist oben wieder da", async ({ page }) => {
    await headScrollsAway(page);
  });

  test("die Auswahl-Leiste bleibt beim Scrollen stehen, die Zeilen springen nicht", async ({
    page,
  }) => {
    const list = await openInbox(page);
    const scroller = await scrollDown(page, list, 500);
    const index = await scroller.evaluate((element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      const at = document.elementFromPoint(left + width / 2, top + height / 2);
      return at?.closest("li")?.dataset.index;
    });
    const line = list.locator(`li[data-index="${index}"]`);
    const before = (await line.boundingBox())!;
    const press = { pointerType: "touch", isPrimary: true, clientX: 200, clientY: before.y + 30 };
    await line.getByRole("link").first().dispatchEvent("pointerdown", press);
    await expect(page.getByText("1 ausgewählt")).toBeInViewport({ ratio: 1 });
    await line.getByRole("link").first().dispatchEvent("pointerup", press);
    await expect(page.getByRole("button", { name: "Archivieren" })).toBeInViewport({ ratio: 1 });
    expect((await line.boundingBox())!.y).toBe(before.y);
    await scroller.evaluate((element) => element.scrollBy(0, 100));
    await barKeepsPlace(page, scroller);
    const place = await scroller.evaluate((element) => element.scrollTop);
    await page.getByRole("button", { name: "Weitere Aktionen" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
    expect(await scroller.evaluate((element) => element.scrollTop)).toBe(place);
    // Die Zeilen laufen unter der Leiste durch, nie darüber.
    const onTop = await page.getByRole("button", { name: "Archivieren" }).evaluate((button) => {
      const bar = button.closest("header > div")!;
      const { left, top, width, height } = bar.getBoundingClientRect();
      return [0.1, 0.3, 0.5, 0.7, 0.9].every((x) =>
        [0.1, 0.3, 0.5, 0.7, 0.9].every((y) =>
          bar.contains(document.elementFromPoint(left + width * x, top + height * y)),
        ),
      );
    });
    expect(onTop).toBe(true);
    await focusStaysVisible(page);
    await page.getByRole("button", { name: "Auswahl aufheben" }).click();
    await expect(page.getByText("1 ausgewählt")).toBeHidden();
  });

  for (const where of ["hinter der Leiste", "unter dem Bild"])
    test(`nach der Auswahl geht der Fokus an eine sichtbare Mail, die gewählte liegt ${where}`, async ({
      page,
    }) => {
      await withManyMails(async () => {
        await login(page, "max");
        const list = page.getByRole("list", { name: "Posteingang" });
        await expect(list.getByRole("listitem").first()).toBeVisible();
        const behind = where === "hinter der Leiste";
        const scroller = await scrollDown(page, list, 1000);
        const { top, bottom } = await scroller.evaluate((element) => {
          const box = element.getBoundingClientRect();
          return { top: box.top, bottom: box.bottom };
        });
        const index = await scroller.evaluate((element) => {
          const { left, top, width, height } = element.getBoundingClientRect();
          const at = document.elementFromPoint(left + width / 2, top + height / 2);
          return at?.closest("li")?.dataset.index;
        });
        const line = list.locator(`li[data-index="${index}"]`);
        await line.locator("input[type=checkbox]").evaluate((box: HTMLElement) => box.click());
        await expect(page.getByText("1 ausgewählt")).toBeVisible();
        await moveRowTo(page, scroller, line, behind ? top + 50 : bottom + 60);
        await focusGoesToShownRow(page, scroller);
      });
    });

  test("das Suchfeld bleibt beim Tippen im Bild", async ({ page }) => {
    const list = await openInbox(page);
    await scrollDown(page, list, 100);
    const field = page.getByRole("combobox", { name: "Suchen", exact: true });
    await field.focus();
    await page.keyboard.type("heizung");
    await expect(field).toHaveValue("heizung");
    await expect(field).toBeInViewport({ ratio: 1 });
  });

  test("ein anderer Ordner beginnt oben, mit seinem Kopf", async ({ page }) => {
    await login(page);
    await page
      .getByRole("link", { name: /jonas@/ })
      .first()
      .click();
    await page.getByRole("link", { name: /Alle Posteingänge/ }).click();
    await expect(page.getByRole("list", { name: "Alle Posteingänge" })).toBeVisible();
    await page.locator('a[data-tour="shared"]').click();
    await page
      .getByRole("link", { name: /^Posteingang/ })
      .first()
      .click();
    const list = page.getByRole("list", { name: "Posteingang", exact: true });
    await expect(list.getByRole("listitem").first()).toBeVisible();
    await scrollDown(page, list, 500);
    // Zurück im Verlauf: über die Ordnerliste zu „Alle Posteingänge“, ohne neu zu laden.
    await page.goBack();
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Alle Posteingänge" })).toBeInViewport({
      ratio: 1,
    });
  });

  test("im leeren Ordner reicht die Ablagefläche für Dateien bis unten", async ({ page }) => {
    const client = jmapAs("max");
    const accountId = await personalAccountId("max");
    const name = unique("Leer");
    const { created } = await client.call<{ created: { box: { id: string } } }>("Mailbox/set", {
      accountId,
      create: { box: { name, parentId: null } },
    });
    try {
      await login(page, "max");
      await page.goto(`/mail/${accountId}/${created.box.id}`);
      await expect(page.getByRole("heading", { name })).toBeVisible();
      const gap = () =>
        page.locator("[data-list-scroller]").evaluate((element) => {
          const rows = element.firstElementChild!.lastElementChild!;
          return element.getBoundingClientRect().bottom - rows.getBoundingClientRect().bottom;
        });
      await expect.poll(async () => Math.abs(await gap())).toBeLessThan(1);
    } finally {
      await client.call("Mailbox/set", { accountId, destroy: [created.box.id] });
    }
  });

  test("nach „Auswahl aufheben“ per Taste steht der Fokus im Bild, die Liste bleibt stehen", async ({
    page,
  }) => {
    await withManyMails(async () => {
      await login(page, "max");
      const list = page.getByRole("list", { name: "Posteingang" });
      await expect(list.getByRole("listitem").first()).toBeVisible();
      await page.getByRole("button", { name: "Auswählen" }).click();
      await list.getByRole("checkbox").first().check();
      // Weiter gescrollt: Die gewählte Zeile ist nicht mehr zu sehen.
      const scroller = await scrollDown(page, list, 1500);
      await focusReturnsToList(page, scroller);
    });
  });

  test("ein Ordner mit gleichem Namen beginnt oben", async ({ page }) => {
    const client = jmapAs("max");
    const accountId = await personalAccountId("max");
    const folder = async (name: string, parentId: string | null) => {
      const { created } = await client.call<{ created: { box: { id: string } } }>("Mailbox/set", {
        accountId,
        create: { box: { name, parentId } },
      });
      return created.box.id;
    };
    const parents = [await folder(unique("Kunde A"), null), await folder(unique("Kunde B"), null)];
    const years = [await folder("2026", parents[0]!), await folder("2026", parents[1]!)];
    try {
      for (const id of years) {
        const mail = (_: unknown, index: number) => [
          `m${index}`,
          { mailboxIds: { [id]: true }, keywords: { $seen: true }, subject: `${id} Mail ${index}` },
        ];
        const create = Object.fromEntries(Array.from({ length: 20 }, mail));
        await client.call("Email/set", { accountId, create });
      }
      await login(page, "max");
      const list = page.getByRole("list", { name: "2026" });
      const pathOf = (id: string) => `/mail/${accountId}/${id}`;
      await page.goto(pathOf(years[0]!));
      await expect(list.getByText(`${years[0]} Mail`).first()).toBeVisible();
      const scroller = await scrollDown(page, list, 500);
      expect(await scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(400);
      // In der offenen App gewechselt, wie über die Ordnerliste, ohne neu zu laden.
      await page.evaluate((to) => history.pushState({}, "", to), pathOf(years[1]!));
      await expect(list.getByText(`${years[1]} Mail`).first()).toBeVisible();
      expect(await scroller.evaluate((element) => element.scrollTop)).toBe(0);
    } finally {
      await client.call("Mailbox/set", {
        accountId,
        destroy: [...years, ...parents],
        onDestroyRemoveEmails: true,
      });
    }
  });

  test("eine Mail aus einem anderen Ordner verschiebt die Liste nicht", async ({ page }) => {
    const subject = unique("Treffer anderswo");
    // Dazu so viele, dass auch dieser Ordner länger ist als das Handy: Dessen noch nie gemessene
    // Zeilen zogen die Liste sonst an die alte Stelle zurück.
    const more = Array.from({ length: 14 }, (_, index) => unique(`Füllung ${index}`));
    await Promise.all([subject, ...more].map((each) => addMail("jonas", "info", each)));
    try {
      const list = await openInbox(page);
      const scroller = await scrollDown(page, list, 300);
      const before = await scroller.evaluate((element) => element.scrollTop);
      expect(before).toBeGreaterThan(200);
      const open = async () => {
        // Per Skript gedrückt: Ein Klick rollte den Knopf erst ins Bild und damit die Liste nach oben.
        await page
          .getByRole("button", { name: "Alles durchsuchen" })
          .evaluate((button: HTMLElement) => button.click());
        await page.getByRole("combobox", { name: "Alles durchsuchen" }).fill(subject);
        await page.getByRole("dialog").getByRole("option", { name: subject }).first().click();
        await expect(page.getByRole("heading", { name: subject })).toBeVisible();
      };
      await open();
      await page.goBack();
      await expect(list).toBeVisible();
      expect(await scroller.evaluate((element) => element.scrollTop)).toBe(before);

      // „Zurück“ in der Mail führt in deren Ordner: Er beginnt oben, mit seinem Titel.
      await open();
      await page.getByRole("button", { name: "Zurück" }).click();
      // Auch er heißt „Posteingang“; das Postfach steht in der Kontozeile.
      await expect(page.getByRole("link", { name: address("info") })).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 });
      expect(await scroller.evaluate((element) => element.scrollTop)).toBe(0);
    } finally {
      await removeMails("jonas", "info", [subject, ...more]);
    }
  });

  test("die Hinweiskarte steht mit gleichem Abstand zwischen Filter und Mails", async ({
    page,
  }) => {
    // Wie Chrome auf Android, wenn sich die App installieren lässt.
    await login(page, "jonas", { offers: true });
    const list = page.getByRole("list", { name: "Posteingang" });
    await expect(list.getByRole("listitem").first()).toBeVisible();
    await page.evaluate(() => {
      const offer = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt: async () => undefined,
        userChoice: Promise.resolve({ outcome: "dismissed" }),
      });
      window.dispatchEvent(offer);
    });
    await expect(page.getByRole("button", { name: "Installieren" })).toBeVisible();
    const gaps = await list.evaluate((element) => {
      const rows = element.parentElement!;
      const card = rows.previousElementSibling!.getBoundingClientRect();
      const filters = document
        .querySelector("[data-list-scroller] header > div:nth-last-child(1 of :has(a))")!
        .getBoundingClientRect();
      return [card.top - filters.bottom, rows.getBoundingClientRect().top - card.bottom];
    });
    expect(gaps.map(Math.round)).toEqual([12, 12]);
  });

  test("zeigt nach „Zurück“ die Mails, auch wenn gleich nach dem Scrollen eine geöffnet wird", async ({
    page,
  }) => {
    await withManyMails(async () => {
      await login(page, "max");
      const list = page.getByRole("list", { name: "Posteingang" });
      await expect(list.getByRole("listitem").first()).toBeVisible();
      // Auch am Handy steht nur im DOM, was im Bild ist, nicht der ganze Ordner.
      expect(await list.getByRole("listitem").count()).toBeLessThan(30);
      const scroller = await scrollDown(page, list, 2000);
      // Ohne Pause: Das Ende des Scrollens meldet der Browser erst, wenn die Mail offen ist.
      await scroller.evaluate((element) => {
        element.scrollBy(0, 100);
        const { left, top, width, height } = element.getBoundingClientRect();
        const at = document.elementFromPoint(left + width / 2, top + height / 2);
        at?.closest("li")?.querySelector("a")?.click();
      });
      await expect(list).toBeHidden();
      await page.waitForTimeout(500);
      await page.getByRole("button", { name: "Zurück" }).click();
      await expect(list).toBeVisible();
      await expect(list.getByRole("link").filter({ visible: true }).first()).toBeVisible();
      const covered = () =>
        scroller.evaluate((element) => {
          const { left, top, width, height } = element.getBoundingClientRect();
          const at = document.elementFromPoint(left + width / 2, top + height / 2);
          return Boolean(at?.closest("li"));
        });
      await page.waitForTimeout(300);
      expect(await covered()).toBe(true);
    });
  });
});

test.describe("Kopf der Mail-Liste im dunklen Design @phone", () => {
  test.use({ colorScheme: "dark" });

  test("scrollt auch dunkel mit", async ({ page }) => {
    await headScrollsAway(page);
  });
});

test("zeichnet bei großer Browser-Schrift im schmalen Fenster nur die sichtbaren Mails", async ({
  page,
}) => {
  await withManyMails(async () => {
    // 900 px sind mit 20 px Schrift schmaler als `md` (48rem): die Ansicht wie am Handy.
    await page.setViewportSize({ width: 900, height: 700 });
    const client = await page.context().newCDPSession(page);
    await client.send("Page.setFontSizes", { fontSizes: { standard: 20 } });
    await login(page, "max");
    const list = page.getByRole("list", { name: "Posteingang" });
    await expect(list.getByRole("listitem").first()).toBeVisible();
    await expect(page.locator("[data-list-scroller]")).toHaveCSS("overflow-y", "auto");
    await page.waitForTimeout(500);
    expect(await list.getByRole("listitem").count()).toBeLessThan(30);
  });
});

test("am Desktop bleibt der Kopf der Mail-Liste stehen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 500 });
  const list = await openInbox(page);
  const before = await scrollerOf(list).then((s) => s.evaluate((e) => e.scrollTop));
  const scroller = await scrollDown(page, list, 500);
  expect(await scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(before);
  for (const part of mailHead(page)) await expect(part).toBeInViewport({ ratio: 1 });
});

/** Die Kontakte: ein niedriges Bild, damit die Liste des Seeds länger ist. */
const openContacts = async (page: Page, height: number) => {
  const width = page.viewportSize()!.width;
  await page.setViewportSize({ width, height });
  await login(page);
  await page.goto("/contacts");
  const row = page.getByRole("link", { name: /Petra Keller/ });
  await expect(row).toBeVisible();
  return row;
};

test.describe("Kopf der Kontakte am Handy @phone", () => {
  test("scrollt mit weg, die Auswahl-Leiste bleibt stehen", async ({ page }) => {
    const row = await openContacts(page, 480);
    const head = [
      page.getByRole("heading", { name: "Kontakte", exact: true }),
      page.getByRole("searchbox", { name: "Kontakte suchen" }),
    ];
    for (const part of head) await expect(part).toBeInViewport({ ratio: 1 });
    const scroller = await scrollDown(page, row, 300);
    for (const part of head) await expect(part).not.toBeInViewport();
    await scroller.evaluate((element) => element.scrollTo(0, 0));
    for (const part of head) await expect(part).toBeInViewport({ ratio: 1 });

    const before = (await row.boundingBox())!.y;
    await page.getByRole("button", { name: "Auswählen" }).click();
    await expect(page.getByText("0 ausgewählt")).toBeVisible();
    expect((await row.boundingBox())!.y).toBe(before);
    await scrollDown(page, row, 300);
    await expect(page.getByText("0 ausgewählt")).toBeInViewport({ ratio: 1 });
    await barKeepsPlace(page, scroller);
    await focusStaysVisible(page);
    await scrollDown(page, row, 300);
    await focusReturnsToList(page, scroller);
  });
  test("nach der Auswahl geht der Fokus an einen sichtbaren Kontakt", async ({ page }) => {
    const row = await openContacts(page, 480);
    await page.getByRole("button", { name: "Auswählen" }).click();
    await page
      .getByRole("checkbox", { name: "Petra Keller auswählen" })
      .evaluate((box: HTMLElement) => box.click());
    await expect(page.getByText("1 ausgewählt")).toBeVisible();
    const scroller = await scrollerOf(row);
    const top = await scroller.evaluate((element) => element.getBoundingClientRect().top);
    await moveRowTo(page, scroller, row, top + 25);
    await focusGoesToShownRow(page, scroller);
  });
});

test("am Desktop bleibt der Kopf der Kontakte stehen", async ({ page }) => {
  const row = await openContacts(page, 480);
  const scroller = await scrollDown(page, row, 300);
  expect(await scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await expect(page.getByRole("searchbox", { name: "Kontakte suchen" })).toBeInViewport({
    ratio: 1,
  });
});
