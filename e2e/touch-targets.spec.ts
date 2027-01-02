import { expect, type Locator, type Page, test } from "@playwright/test";
import { login, loginAt } from "./helpers";
import { atRest } from "./motion";

/** DESIGN.md, „Tippziele“: Bei Touch trifft man jedes Bedienelement auf mindestens 44 × 44 px. */
const TARGET = 44;

/** Die Mitte und die Größe des gezeichneten Elements. */
const drawn = async (target: Locator) => {
  await atRest(target.page());
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  return { ...box, x: box.x + box.width / 2, y: box.y + box.height / 2, left: box.x, top: box.y };
};

/**
 * Wie weit das Element auf den Finger reagiert, von seiner Mitte aus bis 22 px nach links, rechts,
 * oben und unten abgetastet: 44 × 44, wenn ihm kein Nachbar und kein Rand etwas wegnimmt.
 */
const reach = async (target: Locator) => {
  await atRest(target.page());
  await target.scrollIntoViewIfNeeded();
  return target.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    const [x, y] = [left + width / 2, top + height / 2];
    const hits = (dx: number, dy: number) => {
      const hit = document.elementFromPoint(x + dx, y + dy);
      const label = hit?.closest("label");
      return (
        element.contains(hit) || (label instanceof HTMLLabelElement && label.control === element)
      );
    };
    const steps = Array.from({ length: 22 }, (_, step) => step + 0.5);
    const far = (dx: number, dy: number) => {
      const miss = steps.findIndex((step) => !hits(dx * step, dy * step));
      return miss < 0 ? steps.length : miss;
    };
    return { width: far(-1, 0) + far(1, 0), height: far(0, -1) + far(0, 1) };
  });
};

const expectTarget = async (target: Locator) =>
  expect(await reach(target), String(target)).toEqual({ width: TARGET, height: TARGET });

/** Tippt 5 px neben den gezeichneten Rand, oben links. */
const tapBeside = async (page: Page, target: Locator) => {
  const { left, top } = await drawn(target);
  await page.touchscreen.tap(left - 5, top - 5);
};

/**
 * Ob jeder Punkt des gezeichneten Elements ihm selbst gilt: Die unsichtbare Fläche eines Nachbarn
 * darf nicht darüberliegen. Wo sie es tut, nennt es den Nachbarn.
 */
const taken = async (target: Locator) => {
  await atRest(target.page());
  await target.scrollIntoViewIfNeeded();
  return target.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    const points = Array.from({ length: Math.floor(width) }, (_, x) =>
      Array.from({ length: Math.floor(height) }, (_, y) => [left + x + 0.5, top + y + 0.5]),
    ).flat();
    const others = points
      .map(([x, y]) => document.elementFromPoint(x!, y!))
      .filter((hit) => !element.contains(hit))
      .map((hit) => hit?.closest("button, a, label")?.getAttribute("aria-label"))
      .filter((name) => name);
    return [...new Set(others)];
  });
};

const openInbox = async (page: Page) => {
  await login(page);
  await expect(page.getByRole("list", { name: "Posteingang" })).toBeVisible();
};

/** Die Farben am Fokusring (2 px Abstand, 2 px breit), mittig unter dem Eintrag. */
const ringBelow = async (page: Page, entry: Locator) => {
  const { x, y, width, height } = (await entry.boundingBox())!;
  const shot = await page.screenshot({
    clip: { x: Math.round(x + width / 2), y: Math.round(y + height + 2), width: 1, height: 2 },
  });
  return page.evaluate(
    async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: 1, height: 2 });
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      return [0, 1].map((row) => [...context.getImageData(0, row, 1, 1).data.slice(0, 3)].join());
    },
    `data:image/png;base64,${shot.toString("base64")}`,
  );
};

/** Ob die App-Leiste scrollt und ob sie dann unten ausblendet. */
const fades = (bar: HTMLElement | SVGElement) => ({
  scrolls: bar.scrollHeight > bar.clientHeight,
  fade: getComputedStyle(bar, "::after").position === "sticky",
});

const noSidewaysScroll = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((element) => {
        const { overflowX } = getComputedStyle(element);
        const wider = element.scrollWidth - element.clientWidth;
        // Bis zu einer unsichtbaren Fläche über den Rand: Chips scrollen mit Absicht viel weiter.
        return /auto|scroll/.test(overflowX) && wider > 0 && wider <= 12;
      })
      .map((element) => element.className),
  );

test.describe("Tippziele @phone", () => {
  test("kleine Knöpfe im Kopf der Mailliste lassen sich daneben antippen", async ({ page }) => {
    await openInbox(page);
    const sort = page.getByRole("button", { name: /^Sortierung/ });
    await tapBeside(page, sort);
    await expect(page.getByRole("menu")).toBeVisible();
    // Zeilen im Menü sind wirklich so hoch.
    expect((await drawn(page.getByRole("menuitemradio").first())).height).toBe(TARGET);
    expect(await noSidewaysScroll(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();

    const search = page.getByRole("button", { name: "Alles durchsuchen" });
    expect((await drawn(search)).height).toBe(32);
    await tapBeside(page, search);
    await expect(page.getByRole("dialog", { name: "Alles durchsuchen" })).toBeVisible();
  });

  test("Dialog: das X lässt sich daneben antippen, Felder und Knöpfe sind 44 px hoch", async ({
    page,
  }) => {
    await loginAt(page, "/calendar?event=new&start=2026-10-28T14:00");
    const dialog = page.getByRole("dialog", { name: "Neuer Termin" });
    const fields = [
      dialog.getByLabel("Titel"),
      dialog.getByRole("combobox", { name: "Kalender" }),
      dialog.getByLabel("Datum").first(),
      dialog.getByLabel("Uhrzeit").first(),
      dialog.getByRole("button", { name: "Speichern" }),
      dialog.getByRole("button", { name: "Abbrechen" }),
    ];
    for (const field of fields) expect((await drawn(field)).height, String(field)).toBe(TARGET);
    expect(await noSidewaysScroll(page)).toEqual([]);

    const close = dialog.getByRole("button", { name: "Schließen" });
    expect((await drawn(close)).height).toBe(32);
    await expectTarget(close);
    await tapBeside(page, close);
    await expect(dialog).toBeHidden();
  });

  test("Löschen nimmt dem Nachbarn nichts weg", async ({ page }) => {
    await login(page);
    await page.goto(`${new URL(page.url()).pathname}?folders=true`);
    await page
      .getByRole("button", { name: /^Kategorien bearbeiten/ })
      .first()
      .click();
    const dialog = page.getByRole("dialog");
    const field = dialog.getByRole("textbox", { name: /^Name von „In Bearbeitung/ });
    const { left, width, y } = await drawn(field);
    await page.touchscreen.tap(left + width - 2, y);
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("In Bearbeitung");
  });

  test("Auswahl: Archivieren und Löschen nehmen den Nachbarn nichts weg", async ({ page }) => {
    await openInbox(page);
    await page.getByRole("button", { name: "Auswählen" }).click();
    await page
      .getByRole("list", { name: "Posteingang" })
      .getByRole("checkbox")
      .first()
      .check({ force: true });
    const archive = page.getByRole("button", { name: "Archivieren" });
    await expect(archive).toBeEnabled();
    expect(await taken(archive)).toEqual([]);
    const all = page.getByRole("checkbox", { name: "Alle auswählen" }).locator("xpath=..");
    expect(await taken(all)).toEqual([]);
  });

  test("Kontakte auswählen: Löschen nimmt Exportieren nichts weg", async ({ page }) => {
    await loginAt(page, "/contacts");
    await page.getByRole("button", { name: "Auswählen" }).click();
    await page
      .getByRole("checkbox", { name: /Anna Weber/ })
      .first()
      .check({ force: true });
    const exportAll = page.getByRole("button", { name: "Als vCard exportieren" });
    await expect(exportAll).toBeEnabled();
    await expect(page.getByRole("button", { name: "Löschen" })).toBeEnabled();
    expect(await taken(exportAll)).toEqual([]);
  });

  test("Empfänger: Das × reicht nicht in das Feld und die nächste Adresse", async ({ page }) => {
    await openInbox(page);
    await page.goto(`${new URL(page.url()).pathname}?compose=new`);
    const to = page.getByRole("combobox", { name: "An", exact: true });
    for (const address of ["a@b.de", "c@d.de"]) {
      await to.fill(address);
      await to.press("Enter");
    }
    // Der Name trägt den title, die Adresse ist das Element darum.
    const second = page.getByTitle("c@d.de", { exact: true }).locator("..");
    await expect(second).toBeVisible();
    expect(await taken(to)).toEqual([]);
    // Am linken Rand in der Mitte: Die runden Ecken gehören nicht zur Adresse.
    const own = await second.evaluate((element) => {
      const { left, top, height } = element.getBoundingClientRect();
      return element.contains(document.elementFromPoint(left + 1, top + height / 2));
    });
    expect(own).toBe(true);
  });

  test("Empfänger: Neben einer langen Adresse trifft man das Feld, und nichts rutscht weg", async ({
    page,
  }) => {
    const long = "buchhaltung-und-einkauf@enno-und-jens-haustechnik.example";
    await loginAt(page, "/mail?compose=new");
    const form = page.getByRole("form", { name: "Neue Mail" });
    await form.getByRole("button", { name: "Cc / Bcc" }).click();
    const to = form.getByRole("combobox", { name: "An", exact: true });
    for (const field of [form.getByRole("combobox", { name: "Cc", exact: true }), to]) {
      await field.fill(long);
      await field.press("Enter");
    }
    await expect(form.getByTitle(long)).toHaveCount(2);
    // Verliert „An“ den Fokus, bleibt alles darunter stehen; sonst ginge der Tipp ins Leere.
    await expect(to).toBeFocused();
    const remove = await drawn(form.getByRole("button", { name: `${long} entfernen` }).last());
    await page.touchscreen.tap(remove.x, remove.y);
    await expect(form.getByTitle(long)).toHaveCount(1);

    const [chip, field] = [await drawn(form.getByTitle(long).locator("..")), await drawn(to)];
    expect(field.y).toBe(chip.y);
    expect(field.width).toBeGreaterThanOrEqual(TARGET);
  });

  test("Checkbox mit Hinweis: Ein Tipp auf den Hinweis schaltet sie nicht um", async ({ page }) => {
    await loginAt(page, "/calendar?event=new&start=2026-10-28T14:00");
    const dialog = page.getByRole("dialog", { name: "Neuer Termin" });
    const box = dialog.getByRole("checkbox", { name: "Privat" });
    const label = box.locator("xpath=..");
    const hint = dialog.locator(`[id="${await box.getAttribute("aria-describedby")}"]`);
    const { left, y } = await drawn(hint);
    await page.touchscreen.tap(left + 40, y);
    await expect(box).not.toBeChecked();
    expect((await drawn(label)).height).toBeGreaterThanOrEqual(TARGET);
  });

  test("Schalter mit Text: Seine Fläche reicht nicht in den Hinweis darunter", async ({ page }) => {
    await loginAt(page, "/settings?section=appearance");
    const toggle = page.getByRole("switch", { name: "Mails als Unterhaltungen gruppieren" });
    const hint = page.locator(`[id="${await toggle.getAttribute("aria-describedby")}"]`);
    const { left, top } = await drawn(hint);
    const own = await hint.evaluate(
      (element, [x, y]) => element.contains(document.elementFromPoint(x!, y!)),
      [left + 40, top + 3],
    );
    expect(own).toBe(true);
    expect((await drawn(toggle)).height).toBeGreaterThanOrEqual(TARGET);
  });

  test("Ordner öffnen sich, auch dicht neben ihrem Menü", async ({ page }) => {
    await login(page);
    await page.goto(`${new URL(page.url()).pathname}?folders=true`);
    const folder = page.getByRole("link", { name: /^Posteingang/ }).first();
    expect((await drawn(folder)).height).toBe(TARGET);
    const menu = page.getByRole("button", { name: "Ordnermenü „Posteingang“" });
    await expectTarget(menu);
    // Der Link endet, wo die Fläche des Menüs anfängt.
    await page.touchscreen.tap((await drawn(menu)).x - 26, (await drawn(folder)).y);
    await expect(page.getByRole("list", { name: "Posteingang" })).toBeVisible();
    await expect(page.getByRole("menu")).toHaveCount(0);
  });

  test("gelten für jeden Eintrag der Tab-Leiste", async ({ page }) => {
    await openInbox(page);
    const tabs = page.getByRole("navigation", { name: "Apps" }).locator("a, button");
    await expect(tabs).toHaveCount(5);
    for (const tab of await tabs.all()) await expectTarget(tab);
  });

  test.describe("im Kontrastmodus", () => {
    test.use({ contextOptions: { forcedColors: "active" } });
    test("bleibt die Fläche unsichtbar und da", async ({ page }) => {
      await openInbox(page);
      const search = page.getByRole("button", { name: "Alles durchsuchen" });
      const after = await search.evaluate((element) => {
        const { backgroundColor, borderTopWidth, outlineStyle } = getComputedStyle(
          element,
          "::after",
        );
        // Ob Weiß oder Schwarz dahinter steht, entscheidet das Farbschema; die Deckkraft zählt.
        const invisible = backgroundColor.endsWith(", 0)");
        return { invisible, borderTopWidth, outlineStyle };
      });
      expect(after).toEqual({
        invisible: true,
        borderTopWidth: "0px",
        outlineStyle: "none",
      });
      await tapBeside(page, search);
      await expect(page.getByRole("dialog", { name: "Alles durchsuchen" })).toBeVisible();
    });
  });
});

test.describe("Tippziele am Tablet", () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true, isMobile: true });

  test("gelten auf breitem Bildschirm mit Touch genauso", async ({ page }) => {
    await openInbox(page);
    await tapBeside(page, page.getByRole("button", { name: /^Sortierung/ }));
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    const search = page.getByRole("combobox", { name: "Suchen", exact: true }).locator("xpath=..");
    expect((await drawn(search)).height).toBe(TARGET);
    expect(await noSidewaysScroll(page)).toEqual([]);
  });

  test("gelten für jeden Eintrag der App-Leiste, auch im flachen Fenster", async ({ page }) => {
    await loginAt(page, "/mail", "jonas");
    const apps = page.getByRole("navigation", { name: "Apps" });
    await expect(apps.getByRole("link", { name: "Verwaltung", exact: true })).toBeVisible();
    for (const viewport of [
      { width: 1180, height: 740 },
      { width: 844, height: 390 },
    ]) {
      await page.setViewportSize(viewport);
      for (const entry of await apps.locator("a, button").all()) await expectTarget(entry);
      // Das Zeichen darüber gibt dafür nichts her.
      const { width, height } = await drawn(apps.getByText("K", { exact: true }));
      expect({ width, height }).toEqual({ width: 32, height: 32 });
    }
  });

  test("am Handy quer steht der offene Bereich in der App-Leiste im Bild, und sie zeigt, dass es weitergeht", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await loginAt(page, "/settings", "jonas");
    const apps = page.getByRole("navigation", { name: "Apps" });
    await expect(apps.getByRole("link", { name: "Verwaltung", exact: true })).toBeVisible();
    const open = apps.getByRole("link", { name: "Einstellungen", exact: true });
    await expect(open).toHaveAttribute("aria-current", "page");
    await expect(open).toBeInViewport({ ratio: 1 });

    // Der Streifen am unteren Rand blendet aus, was dort anfängt, am Ende aber nicht das Benutzermenü.
    const fade = await apps.evaluate((bar) => {
      const { position, height } = getComputedStyle(bar, "::after");
      bar.scrollTo({ top: bar.scrollHeight });
      return { position, height: Number.parseFloat(height) };
    });
    expect(fade).toEqual({ position: "sticky", height: 40 });
    const menu = (await apps.getByRole("button", { name: /^jonas@/ }).boundingBox())!;
    expect(menu.y + menu.height).toBeLessThanOrEqual(390 - fade.height);
  });

  test("nach dem Drehen ins Querformat steht der offene Bereich in der App-Leiste im Bild", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAt(page, "/settings", "jonas");
    // Hochkant ist die Leiste ausgeblendet, aber schon da; gedreht wird erst, wenn alle Einträge da sind.
    await expect(page.locator("nav a[href='/admin']")).toBeAttached();
    await page.setViewportSize({ width: 844, height: 390 });
    const apps = page.getByRole("navigation", { name: "Apps" });
    const open = apps.getByRole("link", { name: "Einstellungen", exact: true });
    await expect(open).toBeInViewport({ ratio: 1 });
  });

  test("der offene Bereich liegt nicht unter dem Streifen und kommt auch per Kürzel ins Bild", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await loginAt(page, "/settings", "jonas");
    const apps = page.getByRole("navigation", { name: "Apps" });
    await expect(apps.getByRole("link", { name: "Verwaltung", exact: true })).toBeVisible();
    const settings = apps.getByRole("link", { name: "Einstellungen", exact: true });
    const open = (await settings.boundingBox())!;
    expect(open.y + open.height).toBeLessThanOrEqual(390 - 40);
    await page.keyboard.press("1");
    const mail = apps.getByRole("link", { name: /^Mail/ });
    await expect(mail).toHaveAttribute("aria-current", "page");
    await expect(mail).toBeInViewport({ ratio: 1 });
  });

  test("die App-Leiste blendet nur aus, wenn sie scrollt, auch über der Bildschirmtastatur", async ({
    page,
  }) => {
    await loginAt(page, "/mail", "jonas");
    const apps = page.getByRole("navigation", { name: "Apps" });
    await expect(apps.getByRole("link", { name: "Verwaltung", exact: true })).toBeVisible();
    for (const [height, scrolls] of [
      [740, false],
      [650, true],
    ] as const) {
      await page.setViewportSize({ width: 1180, height });
      await expect
        .poll(() => apps.evaluate(fades), String(height))
        .toEqual({ scrolls, fade: scrolls });
    }
    // iPad: Die Tastatur verkleinert nur den sichtbaren Ausschnitt (use-visible-height.ts).
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.evaluate(() => {
      Object.defineProperty(window.visualViewport!, "height", { value: 420, configurable: true });
      window.visualViewport!.dispatchEvent(new Event("resize"));
    });
    await expect.poll(async () => (await apps.boundingBox())!.height).toBe(420);
    expect(await apps.evaluate(fades)).toEqual({ scrolls: true, fade: true });
  });

  test.describe("mit Tastatur", () => {
    test.use({ deviceScaleFactor: 1, colorScheme: "light" });

    test("verdeckt der aktive Eintrag der App-Leiste den Fokusring darüber nicht", async ({
      page,
    }) => {
      await loginAt(page, "/mail", "jonas");
      const apps = page.getByRole("navigation", { name: "Apps" });
      for (const [path, name] of [
        ["/mail", "Start"],
        ["/settings", "Verwaltung"],
      ] as const) {
        await page.goto(path);
        const entry = apps.getByRole("link", { name, exact: true });
        await expect(entry).toBeVisible();
        await page.keyboard.press("Tab");
        await entry.focus();
        const fg = await entry.evaluate((element) =>
          getComputedStyle(element).outlineColor.match(/\d+/g)!.slice(0, 3).join(),
        );
        expect(await ringBelow(page, entry), name).toEqual([fg, fg]);
      }
    });
  });

  test("„Auswählen“ über Mails und Kontakten reagiert auf 44 px Höhe", async ({ page }) => {
    await openInbox(page);
    const select = page.getByRole("button", { name: "Auswählen", exact: true });
    expect((await reach(select)).height).toBe(TARGET);
    await page.goto("/contacts");
    expect((await reach(select)).height).toBe(TARGET);
  });
});

test.describe("Tippziele am breiten Bildschirm mit Touch", () => {
  test.use({ viewport: { width: 2200, height: 1100 }, hasTouch: true, isMobile: true });

  test("zeigt die Leiste über der Mail die Namen ganz", async ({ page }) => {
    await openInbox(page);
    await page.getByRole("list", { name: "Posteingang" }).getByRole("link").first().click();
    const archive = page.getByRole("button", { name: "Archivieren" }).first();
    await expect(archive.getByText("Archivieren")).toBeVisible();
    const over = await archive.evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
  });

  test("zeigt die Leiste beim Schreiben die Namen ganz", async ({ page }) => {
    await openInbox(page);
    await page.goto(`${new URL(page.url()).pathname}?compose=new`);
    for (const name of ["Datei anhängen", "Vertraulich senden"]) {
      const button = page.getByRole("button", { name });
      await expect(button.locator("span").last()).toBeVisible();
      const over = await button.evaluate((element) => element.scrollWidth - element.clientWidth);
      expect(over, name).toBeLessThanOrEqual(0);
    }
  });
});

test("mit der Maus bleiben Knöpfe und Felder, wie sie sind, auch im schmalen Fenster", async ({
  page,
}) => {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await loginAt(page, "/calendar?event=new&start=2026-10-28T14:00");
    const dialog = page.getByRole("dialog", { name: "Neuer Termin" });
    const close = dialog.getByRole("button", { name: "Schließen" });
    expect((await drawn(dialog.getByLabel("Titel"))).height).toBe(36);
    expect((await drawn(dialog.getByRole("button", { name: "Speichern" }))).height).toBe(36);
    expect((await drawn(close)).height).toBe(32);
    if (viewport.width > 768)
      expect((await drawn(page.locator("[data-app-bar] a").first())).height).toBe(40);
    expect(await close.evaluate((element) => getComputedStyle(element, "::after").content)).toBe(
      "none",
    );
  }
});

test("mit der Maus werden die Einträge der App-Leiste im flachen Fenster niedriger, statt zu scrollen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 560 });
  await loginAt(page, "/mail", "jonas");
  const apps = page.getByRole("navigation", { name: "Apps" });
  await expect(apps.getByRole("link", { name: "Verwaltung", exact: true })).toBeVisible();
  expect(await apps.evaluate((bar) => bar.scrollHeight - bar.clientHeight)).toBe(0);
});
