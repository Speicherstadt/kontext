import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  addMail,
  address,
  choose,
  givenKeywords,
  jmapAs,
  login,
  mailsWithSubject,
  unique,
} from "./helpers";
import { openMailbox } from "./sidebar";

/** Folder role and keywords of each mail with these subjects, in a user's own or shared mailbox. */
const stateOf = async (user: string, mailbox: string, subjects: string[]) => {
  const client = jmapAs(user);
  const session = await client.getSession();
  const accountId = Object.entries(session.accounts).find(
    ([, a]) => a.name === address(mailbox),
  )![0];
  const { list: boxes } = await client.call<{ list: { id: string; role: string | null }[] }>(
    "Mailbox/get",
    { accountId, properties: ["role"] },
  );
  const roles = Object.fromEntries(boxes.map((box) => [box.id, box.role]));
  const mails = await mailsWithSubject<{ mailboxIds: object; keywords: object }>(
    client,
    accountId,
    subjects,
    ["mailboxIds", "keywords"],
  );
  return Object.fromEntries(
    mails.map((email) => [
      email.subject,
      {
        folder: Object.keys(email.mailboxIds).map((id) => roles[id])[0],
        keywords: givenKeywords(email.keywords),
      },
    ]),
  );
};

const box = (page: Page, subject: string) =>
  page.getByRole("checkbox", { name: `„${subject}“ auswählen` });

test.describe("Mehrere Mails auswählen", () => {
  test("wählt einen Bereich, setzt eine Kategorie und archiviert", async ({ page }) => {
    const subjects = [unique("Auswahl A"), unique("Auswahl B"), unique("Auswahl C")];
    for (const subject of subjects) await addMail("jonas", "jonas", subject);
    await login(page);
    // Newest first: C, B, A. C picked, then Shift on A takes B along.
    await box(page, subjects[2]!).click();
    await box(page, subjects[0]!).click({ modifiers: ["Shift"] });
    await expect(page.getByText("3 ausgewählt")).toBeVisible();

    await page.getByRole("button", { name: "Kategorie", exact: true }).first().click();
    await page.getByRole("menuitemcheckbox", { name: "Erledigt" }).click();
    await page.keyboard.press("Escape");
    await expect
      .poll(async () =>
        Object.values(await stateOf("jonas", "jonas", subjects)).map((s) => s.keywords),
      )
      .toEqual([
        ["$seen", "erledigt"],
        ["$seen", "erledigt"],
        ["$seen", "erledigt"],
      ]);

    await page.getByRole("button", { name: "Archivieren" }).click();
    await expect(page.getByText(/ausgewählt$/)).toHaveCount(0);
    await expect(
      page.getByRole("list", { name: "Posteingang" }).getByText(subjects[1]!),
    ).toHaveCount(0);
    await expect
      .poll(async () =>
        Object.values(await stateOf("jonas", "jonas", subjects)).map((s) => s.folder),
      )
      .toEqual(["archive", "archive", "archive"]);
  });

  test("Strg-Klick und die Spalte neben dem Kästchen wählen, ohne die Mail zu öffnen", async ({
    page,
  }) => {
    const subjects = [unique("Spalte A"), unique("Spalte B")];
    for (const subject of subjects) await addMail("jonas", "jonas", subject);
    await login(page);
    const list = page.getByRole("list", { name: "Posteingang" });
    await list.getByText(subjects[1]!).click({ modifiers: ["ControlOrMeta"] });
    await expect(box(page, subjects[1]!)).toBeChecked();
    // Below the box, still in its column: picks too.
    const column = box(page, subjects[0]!).locator("xpath=..");
    const area = (await column.boundingBox())!;
    await page.mouse.click(area.x + area.width / 2, area.y + area.height - 6);
    await expect(box(page, subjects[0]!)).toBeChecked();
    await expect(page.getByText("2 ausgewählt")).toBeVisible();
    await expect(page).not.toHaveURL(/email=/);
    // A plain click still opens the mail, and the picking stays.
    await list.getByText(subjects[0]!).click();
    await expect(page.getByRole("heading", { name: subjects[0]! })).toBeVisible();
    await expect(page.getByText("2 ausgewählt")).toBeVisible();
  });

  test("die Liste springt beim Auswählen nicht (#704)", async ({ page }) => {
    const subjects = [unique("Ruhe A"), unique("Ruhe B")];
    for (const subject of subjects) await addMail("jonas", "jonas", subject);
    await login(page);
    const [below, above] = subjects.map((subject) => box(page, subject)) as [Locator, Locator];
    await expect(above).toBeVisible();
    const middle = async (of: Locator) => {
      const at = (await of.boundingBox())!;
      return [at.x + at.width / 2, at.y + at.height / 2] as const;
    };
    // Beide Stellen vor dem ersten Klick gemerkt, wie jemand, der zügig ankreuzt.
    const [first, second] = [await middle(above), await middle(below)];
    await page.mouse.click(...first);
    await expect(page.getByText("1 ausgewählt")).toBeVisible();
    await page.mouse.click(...second);
    await expect(page.getByText("2 ausgewählt")).toBeVisible();
    expect(await middle(below)).toEqual(second);
    await page.getByRole("button", { name: "Auswahl aufheben" }).click();
    await expect(page.getByText("2 ausgewählt")).toBeHidden();
    expect(await middle(below)).toEqual(second);
  });

  test("„/“ bei einer Auswahl sucht, statt die Mail mit dem Suchwort zu archivieren (#704)", async ({
    page,
  }) => {
    const subject = unique("Suchtaste");
    await addMail("jonas", "jonas", subject);
    await login(page);
    const list = page.getByRole("list", { name: "Posteingang" });
    await list.getByText(subject).click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
    await page.keyboard.press("x");
    await expect(page.getByText("1 ausgewählt")).toBeVisible();
    // Das Suchwort enthält „e“ (Archivieren).
    await page.keyboard.press("/");
    await page.keyboard.type("heizung");
    await expect(page.getByRole("combobox", { name: "Suchen", exact: true })).toHaveValue(
      "heizung",
    );
    await expect(page.getByText("1 ausgewählt")).toBeHidden();
    await expect(list.getByText(subject)).toBeVisible();
  });

  test("Shift-Klick in die Spalte neben dem Kästchen wählt einen Bereich", async ({ page }) => {
    const subjects = [
      unique("Spalte Bereich A"),
      unique("Spalte Bereich B"),
      unique("Spalte Bereich C"),
    ];
    for (const subject of subjects) await addMail("jonas", "jonas", subject);
    await login(page);
    await box(page, subjects[2]!).click();
    const area = (await box(page, subjects[0]!).locator("xpath=..").boundingBox())!;
    await page.keyboard.down("Shift");
    await page.mouse.click(area.x + area.width / 2, area.y + area.height - 6);
    await page.keyboard.up("Shift");
    await expect(page.getByText("3 ausgewählt")).toBeVisible();
  });

  test("Shift-Klick nimmt die offene Mail mit, der Fokusring umschließt die Zeile", async ({
    page,
  }) => {
    const subjects = [unique("Offen A"), unique("Offen B"), unique("Offen C")];
    for (const subject of subjects) await addMail("jonas", "jonas", subject);
    await login(page);
    const list = page.getByRole("list", { name: "Posteingang" });
    await list.getByText(subjects[2]!).click();
    await expect(page.getByRole("heading", { name: subjects[2]! })).toBeVisible();
    await page.keyboard.down("Shift");
    await list.getByText(subjects[0]!).click();
    // Held a moment longer, Shift repeats: the browser then shows the focus as for the keyboard.
    await page.keyboard.down("Shift");
    await page.keyboard.up("Shift");
    await expect(page.getByText("3 ausgewählt")).toBeVisible();
    const link = page.getByRole("link", { name: new RegExp(subjects[0]!) });
    await expect(link).toBeFocused();
    await expect(link).toHaveCSS("outline-style", "none");
    const row = box(page, subjects[0]!).locator("xpath=../..");
    await expect(row).toHaveCSS("outline-style", "solid");
    await expect(row).toHaveCSS("outline-offset", "-2px");
  });

  test("j nimmt den Fokus mit: Enter öffnet die neue Mail, nicht die alte", async ({ page }) => {
    const subjects = [unique("Fokus A"), unique("Fokus B")];
    for (const subject of subjects) await addMail("jonas", "jonas", subject);
    await login(page);
    await page.getByRole("list", { name: "Posteingang" }).getByText(subjects[1]!).click();
    await expect(page.getByRole("heading", { name: subjects[1]! })).toBeVisible();
    await page.keyboard.press("j");
    await expect(page.getByRole("heading", { name: subjects[0]! })).toBeVisible();
    await expect(page.getByRole("link", { name: new RegExp(subjects[0]!) })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: subjects[0]! })).toBeVisible();
  });

  test("ausgewählte Zeilen bleiben unter der Maus blau, die offene ist kräftiger", async ({
    page,
  }) => {
    const subjects = [unique("Tönung A"), unique("Tönung B")];
    for (const subject of subjects) await addMail("jonas", "jonas", subject);
    await login(page);
    const list = page.getByRole("list", { name: "Posteingang" });
    await list.getByText(subjects[1]!).click();
    await list.getByText(subjects[0]!).click({ modifiers: ["Shift"] });
    await expect(page.getByText("2 ausgewählt")).toBeVisible();
    const tint = (subject: string) =>
      box(page, subject)
        .locator("xpath=../..")
        .evaluate((row) => getComputedStyle(row).backgroundColor);
    await page.mouse.move(0, 0);
    const [picked, open] = [await tint(subjects[0]!), await tint(subjects[1]!)];
    expect(open).not.toBe(picked);
    await list.getByText(subjects[0]!).hover();
    expect(await tint(subjects[0]!)).toBe(open);
  });

  test("Esc hebt zuerst die Auswahl auf, dann schließt es die Mail (#707)", async ({ page }) => {
    const subjects = [unique("Esc A"), unique("Esc B")];
    for (const subject of subjects) await addMail("jonas", "jonas", subject);
    await login(page);
    await page.getByRole("link").filter({ hasText: subjects[0]! }).click();
    await expect(page).toHaveURL(/email=/);
    await box(page, subjects[1]!).click();
    await expect(page.getByText("1 ausgewählt")).toBeVisible();
    // Der Fokus steht noch auf dem Kästchen.
    await page.keyboard.press("Escape");
    await expect(page.getByText("1 ausgewählt")).toBeHidden();
    await expect(page).toHaveURL(/email=/);
    await page.keyboard.press("Escape");
    await expect(page).not.toHaveURL(/email=/);

    // Ein offenes Menü schließt zuerst nur sich.
    await page.getByRole("link").filter({ hasText: subjects[0]! }).click();
    await expect(page).toHaveURL(/email=/);
    await box(page, subjects[1]!).click();
    await page.getByRole("link").filter({ hasText: subjects[1]! }).click({ button: "right" });
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(page.getByText("1 ausgewählt")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText("1 ausgewählt")).toBeHidden();
    await expect(page).toHaveURL(/email=/);
    await page.keyboard.press("Escape");
    await expect(page).not.toHaveURL(/email=/);
  });

  test("nach „Auswahl aufheben“ steht der Fokus wieder in der Liste (#751)", async ({ page }) => {
    const subject = unique("Fokus nach der Auswahl");
    await addMail("jonas", "jonas", subject);
    await login(page);
    await box(page, subject).check();
    await page.getByRole("button", { name: "Auswahl aufheben" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("1 ausgewählt")).toBeHidden();
    await expect(page.getByRole("link").filter({ hasText: subject })).toBeFocused();
  });

  test("x nimmt die offene Mail in die Auswahl", async ({ page }) => {
    const subject = unique("Auswahl per Taste");
    await addMail("jonas", "jonas", subject);
    await login(page);
    await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
    await page.keyboard.press("x");
    await expect(page.getByText("1 ausgewählt")).toBeVisible();
    await expect(box(page, subject)).toBeChecked();
    await page.getByRole("button", { name: "Auswahl aufheben" }).click();
    await expect(page.getByText("1 ausgewählt")).toHaveCount(0);
  });

  test("über zwei Postfächer in Alle Posteingänge: als ungelesen markieren", async ({ page }) => {
    const own = unique("Eigene Auswahl");
    const shared = unique("Info Auswahl");
    await addMail("jonas", "jonas", own);
    await addMail("jonas", "info", shared);
    await login(page);
    await page.getByRole("link", { name: "Alle Posteingänge" }).click();
    await box(page, own).click();
    await box(page, shared).click();
    await expect(page.getByText("2 ausgewählt")).toBeVisible();
    // Categories and moving belong to one mailbox; for two they are not offered.
    await expect(page.getByRole("button", { name: "Verschieben nach …" })).toHaveCount(0);
    await page.getByRole("button", { name: "Als ungelesen markieren" }).click();
    await expect
      .poll(async () => (await stateOf("jonas", "jonas", [own]))[own]?.keywords)
      .toEqual([]);
    await expect
      .poll(async () => (await stateOf("jonas", "info", [shared]))[shared]?.keywords)
      .toEqual([]);
  });
});

const list = (page: Page) => page.getByRole("region", { name: "Nachrichtenliste" });
const more = (page: Page) =>
  list(page).getByRole("button", { name: "Weitere Aktionen", exact: true });

/** Ob „…“ neben „Archivieren“ und noch in der Liste steht: Die Aktionen brechen nicht um. */
const onOneLine = async (page: Page) => {
  const archive = (await list(page).getByRole("button", { name: "Archivieren" }).boundingBox())!;
  const last = (await more(page).boundingBox())!;
  const edge = (await list(page).boundingBox())!;
  return last.y === archive.y && last.x + last.width <= edge.x + edge.width;
};

test.describe("Breite der Liste", () => {
  const widthOf = async (page: Page) => Math.round((await list(page).boundingBox())!.width);

  test("lässt sich ziehen und bleibt; die Aktionen der Auswahl brechen nie um", async ({
    page,
  }) => {
    const subject = unique("Schmale Liste");
    await addMail("jonas", "jonas", subject);
    await login(page);
    await box(page, subject).click();
    await expect(page.getByRole("button", { name: "Verschieben nach …" })).toBeVisible();
    expect(await onOneLine(page)).toBe(true);

    const handle = page.getByRole("separator", { name: "Breite der Liste" });
    const drag = async (by: number) => {
      const at = (await handle.boundingBox())!;
      await page.mouse.move(at.x + 4, at.y + 300);
      await page.mouse.down();
      await page.mouse.move(at.x + 4 + by, at.y + 300, { steps: 5 });
      await page.mouse.up();
    };
    // Mehrmals: Markierter Text brach das zweite Ziehen ab.
    await drag(100);
    await expect.poll(() => widthOf(page)).toBe(508);
    await drag(-50);
    await expect.poll(() => widthOf(page)).toBe(458);
    await drag(-300);
    await expect.poll(() => widthOf(page)).toBe(320);
    await expect(handle).toHaveAttribute("aria-valuenow", "320");
    await expect(page.getByRole("button", { name: "Verschieben nach …" })).toHaveCount(0);
    expect(await onOneLine(page)).toBe(true);
    await more(page).click();
    await expect(page.getByRole("menuitem", { name: "Verschieben nach …" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Antworten", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");

    await handle.press("ArrowRight");
    await expect.poll(() => widthOf(page)).toBe(336);
    await page.reload();
    await expect(box(page, subject)).toBeVisible();
    expect(await widthOf(page)).toBe(336);
    await handle.dblclick();
    await expect.poll(() => widthOf(page)).toBe(408);
  });

  test("bei großer Schrift im Browser bleiben die Aktionen in der Liste", async ({ page }) => {
    const subject = unique("Große Schrift");
    await addMail("jonas", "jonas", subject);
    await login(page);
    await page.addStyleTag({ content: "html { font-size: 32px }" });
    await box(page, subject).click();
    await expect.poll(() => onOneLine(page)).toBe(true);
    await more(page).click();
    await expect(page.getByRole("menuitem", { name: "Als ungelesen markieren" })).toBeVisible();
  });

  test("lässt der Leseansicht neben der Liste mindestens 608 px", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await login(page);
    const pane = async () => (await page.getByRole("main").boundingBox())!.width;
    await expect.poll(pane).toBeGreaterThanOrEqual(608);
    await page.getByRole("separator", { name: "Breite der Liste" }).press("End");
    await expect.poll(() => widthOf(page)).toBe(376);
    expect(await pane()).toBeGreaterThanOrEqual(608);
    // Unter `xl` bleiben 360 px, mit und ohne Seitenleiste.
    for (const width of [1024, 768]) {
      await page.setViewportSize({ width, height: 800 });
      await expect.poll(pane).toBe(360);
    }
  });

  test("springt beim Laden nicht: Die Startansicht hat dieselbe Breite", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await login(page);
    await page.addInitScript(() => {
      const seen: number[] = [];
      Object.assign(window, { listWidths: seen });
      const look = () => {
        const column = document.querySelector('[class*="--list-width"]');
        const width = column?.getBoundingClientRect().width;
        if (width && seen.at(-1) !== width) seen.push(width);
        requestAnimationFrame(look);
      };
      look();
    });
    await page.reload();
    await expect(list(page)).toBeVisible();
    const seen = () =>
      page.evaluate(() => (window as unknown as { listWidths: number[] }).listWidths);
    await expect.poll(seen).toEqual([376]);
  });
});

test.describe("Verschieben aus der Auswahl", () => {
  test("in einen Ordner eines anderen Postfachs nennt der Hinweis das Postfach", async ({
    page,
  }) => {
    const subject = unique("Auswahl nach Steuerberater");
    await addMail("jonas", "info", subject);
    await login(page);
    await openMailbox(page, "info");
    await box(page, subject).click();
    await expect(page.getByText("1 ausgewählt")).toBeVisible();
    await page.getByRole("button", { name: "Verschieben nach …" }).click();
    await page.getByRole("menuitem", { name: "Steuerberater" }).click();
    // Aus info@ ins eigene Postfach (#554).
    await expect(page.getByRole("status")).toContainText(
      `Nach „Steuerberater“ in ${address("jonas")} verschoben`,
    );
  });
});

test.describe("Rückgängig nach Archivieren, Löschen, Spam", () => {
  test("„Rückgängig“ in der Meldung und „z“ holen archivierte Mails zurück", async ({ page }) => {
    const subject = unique("Zurück aus dem Archiv");
    await addMail("jonas", "jonas", subject);
    await login(page);
    const inbox = page.getByRole("list", { name: "Posteingang" });
    await inbox.getByText(subject).click();
    await page.getByRole("button", { name: "Archivieren" }).click();
    await expect(inbox.getByText(subject)).toHaveCount(0);
    const notice = page.getByRole("status").filter({ hasText: "Archiviert" });
    await notice.getByRole("button", { name: "Rückgängig" }).click();
    await expect(inbox.getByText(subject)).toBeVisible();
    await expect
      .poll(async () => (await stateOf("jonas", "jonas", [subject]))[subject]?.folder)
      .toBe("inbox");

    // The same with the keyboard: "e" archives the open mail, "z" takes it back.
    await inbox.getByText(subject).click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
    await page.keyboard.press("e");
    await expect(inbox.getByText(subject)).toHaveCount(0);
    await expect
      .poll(async () => (await stateOf("jonas", "jonas", [subject]))[subject]?.folder)
      .toBe("archive");
    await page.keyboard.press("z");
    await expect(inbox.getByText(subject)).toBeVisible();
  });

  test("Spam aus der Auswahl wird mit „Rückgängig“ wieder Posteingang", async ({ page }) => {
    const subjects = [unique("Kein Spam A"), unique("Kein Spam B")];
    for (const subject of subjects) await addMail("jonas", "jonas", subject);
    await login(page);
    for (const subject of subjects) await box(page, subject).click();
    await page.getByRole("button", { name: "Als Spam markieren" }).click();
    await expect(page.getByText(subjects[0]!)).toHaveCount(0);
    await page.getByRole("status").getByRole("button", { name: "Rückgängig" }).click();
    await expect
      .poll(async () => stateOf("jonas", "jonas", subjects))
      .toMatchObject({
        [subjects[0]!]: { folder: "inbox", keywords: expect.not.arrayContaining(["$junk"]) },
        [subjects[1]!]: { folder: "inbox", keywords: expect.not.arrayContaining(["$junk"]) },
      });
  });
});

test.describe("Auswählen am Handy @phone", () => {
  test("die Aktionen stehen in einer Zeile, der Rest unter „…“ @phone", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const subject = unique("Handy schmal");
    await addMail("max", "max", subject);
    await login(page, "max");
    await page.getByRole("button", { name: "Auswählen" }).click();
    await box(page, subject).click();
    await expect.poll(() => onOneLine(page)).toBe(true);
    await more(page).click();
    await expect(page.getByRole("menuitem", { name: "Verschieben nach …" })).toBeVisible();
  });

  test("wählt zwei Mails und löscht sie @phone", async ({ page }) => {
    const subjects = [unique("Handy weg 1"), unique("Handy weg 2")];
    for (const subject of subjects) await addMail("max", "max", subject);
    await login(page, "max");
    await page.getByRole("button", { name: "Auswählen" }).click();
    await expect(page.getByText("0 ausgewählt")).toBeVisible();
    for (const subject of subjects) await box(page, subject).click();
    await page.getByRole("button", { name: "Löschen" }).click();
    await expect
      .poll(async () => Object.values(await stateOf("max", "max", subjects)).map((s) => s.folder))
      .toEqual(["trash", "trash"]);
  });

  test("langes Drücken beginnt die Auswahl, ein Tipp wählt dann statt zu öffnen @phone", async ({
    page,
  }) => {
    const subjects = [unique("Handy lang 1"), unique("Handy lang 2")];
    for (const subject of subjects) await addMail("max", "max", subject);
    await login(page, "max");
    const line = page.getByRole("link", { name: new RegExp(subjects[1]!) });
    const at = (await line.boundingBox())!;
    const point = { clientX: at.x + at.width / 2, clientY: at.y + at.height / 2 };
    await line.dispatchEvent("pointerdown", { pointerType: "touch", isPrimary: true, ...point });
    await expect(page.getByText("1 ausgewählt")).toBeVisible();
    await line.dispatchEvent("pointerup", { pointerType: "touch", isPrimary: true, ...point });
    await expect(box(page, subjects[1]!)).toBeChecked();
    // Picking now: a tap on another line picks it and stays in the list.
    await page.getByRole("link", { name: new RegExp(subjects[0]!) }).tap();
    await expect(page.getByText("2 ausgewählt")).toBeVisible();
    await expect(page).not.toHaveURL(/email=/);
  });

  /** Real fingers on the screen, as the browser gets them (pointer events follow from these). */
  const touch = async (page: Page) => {
    const cdp = await page.context().newCDPSession(page);
    return (
      type: "touchStart" | "touchEnd" | "touchCancel",
      touchPoints: { x: number; y: number; id?: number }[],
    ) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  };

  test("ein echter langer Finger-Druck wählt und öffnet nicht @phone", async ({ page }) => {
    const subject = unique("Handy halten");
    await addMail("max", "max", subject);
    await login(page, "max");
    const at = (await page.getByRole("link", { name: new RegExp(subject) }).boundingBox())!;
    const finger = await touch(page);
    await finger("touchStart", [{ x: at.x + at.width / 2, y: at.y + at.height / 2 }]);
    await page.waitForTimeout(800);
    await finger("touchEnd", []);
    await expect(page.getByText("1 ausgewählt")).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page).not.toHaveURL(/email=/);
    await expect(box(page, subject)).toBeChecked();
    // The press picks; the right-click menu (row-menu.tsx) stays away.
    await expect(page.getByRole("menu")).toHaveCount(0);
  });

  test("zwei Finger auf einer Zeile (Zoomen) wählen nichts @phone", async ({ page }) => {
    const subject = unique("Handy zoomen");
    await addMail("max", "max", subject);
    await login(page, "max");
    const at = (await page.getByRole("link", { name: new RegExp(subject) }).boundingBox())!;
    const y = at.y + at.height / 2;
    const one = { x: at.x + 40, y, id: 1 };
    const two = { x: at.x + 160, y, id: 2 };
    const finger = await touch(page);
    await finger("touchStart", [one]);
    await finger("touchStart", [one, two]);
    await page.waitForTimeout(100);
    await finger("touchCancel", []);
    await page.waitForTimeout(900);
    await expect(page.getByText(/\d+ ausgewählt/)).toHaveCount(0);
  });
});

test.describe("Wischen am Handy @phone", () => {
  /** A finger drawn sideways across a line, in steps as the browser gets them. */
  const swipe = async (page: Page, subject: string, by: number) => {
    const at = (await page.getByRole("link", { name: new RegExp(subject) }).boundingBox())!;
    const y = at.y + at.height / 2;
    const x = at.x + at.width / 2;
    const cdp = await page.context().newCDPSession(page);
    const send = (
      type: "touchStart" | "touchMove" | "touchEnd",
      touchPoints: { x: number; y: number }[],
    ) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    await send("touchStart", [{ x, y }]);
    for (let step = 1; step <= 10; step++)
      await send("touchMove", [{ x: x + (by * step) / 10, y }]);
    await send("touchEnd", []);
    await cdp.detach();
  };

  test("nach links archiviert, nach rechts ungelesen, ohne die Mail zu öffnen @phone", async ({
    page,
  }) => {
    const subjects = [unique("Wisch weg"), unique("Wisch ungelesen"), unique("Wisch kurz")];
    for (const subject of subjects) await addMail("max", "max", subject);
    await login(page, "max");
    await expect(page.getByText(subjects[0]!)).toBeVisible();

    await swipe(page, subjects[0]!, -250);
    await expect(page.getByText(subjects[0]!)).toHaveCount(0);
    await swipe(page, subjects[1]!, 250);
    // Not far enough: nothing happens, and the line does not open either.
    await swipe(page, subjects[2]!, -60);
    await expect
      .poll(async () => stateOf("max", "max", subjects))
      .toMatchObject({
        [subjects[0]!]: { folder: "archive" },
        // addMail puts them in as read: right toggles to unread.
        [subjects[1]!]: { folder: "inbox", keywords: [] },
        [subjects[2]!]: { folder: "inbox", keywords: ["$seen"] },
      });
    await expect(page).not.toHaveURL(/email=/);
  });

  test("„Rückgängig“ nach dem Wischen holt die Mail zurück @phone", async ({ page }) => {
    const subject = unique("Wisch zurück");
    await addMail("max", "max", subject);
    await login(page, "max");
    await expect(page.getByText(subject)).toBeVisible();

    await swipe(page, subject, -250);
    await expect(page.getByText(subject)).toHaveCount(0);
    await page.getByRole("status").getByRole("button", { name: "Rückgängig" }).click();
    await expect(page.getByText(subject)).toBeVisible();
    await expect
      .poll(async () => (await stateOf("max", "max", [subject]))[subject]?.folder)
      .toBe("inbox");
  });

  test("was Wischen tut, stellt man je Gerät ein @phone", async ({ page }) => {
    const subject = unique("Wisch Papierkorb");
    await addMail("max", "max", subject);
    await login(page, "max");
    await page.goto("/settings?section=appearance");
    await choose(page.getByLabel("Nach links wischen"), "Löschen");
    await choose(page.getByLabel("Nach rechts wischen"), "Nichts");
    await page.goto("/mail");
    await expect(page.getByText(subject)).toBeVisible();

    // Right does nothing now; left deletes.
    await swipe(page, subject, 250);
    await page.waitForTimeout(300);
    await expect(page.getByText(subject)).toBeVisible();
    await swipe(page, subject, -250);
    await expect
      .poll(async () => (await stateOf("max", "max", [subject]))[subject]?.folder)
      .toBe("trash");
  });
});

test.describe("Kästchen mit erzwungenen Farben (#705)", () => {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`angehakt und teils gewählt zeichnet das System (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, forcedColors: "active" });
      const subject = unique("Kontrastmodus");
      await addMail("jonas", "jonas", subject);
      await addMail("jonas", "jonas", unique("Kontrastmodus"));
      await login(page);
      await box(page, subject).check();
      const all = page.getByRole("checkbox", { name: "Alle auswählen" });
      await expect(all).toHaveJSProperty("indeterminate", true);
      // Das System zeichnet sie; ein eigener Haken stünde in der falschen Farbe darauf.
      for (const drawn of [box(page, subject), all]) {
        await expect(drawn).toHaveCSS("appearance", "auto");
        await expect(drawn).toHaveCSS("background-image", "none");
      }
    });
  }
});

test.describe("Mails auswählen am Tablet", () => {
  test.use({ viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: true });

  test("ohne Maus steht „Auswählen“ über der Liste", async ({ page }) => {
    const subject = unique("Tablet Auswahl");
    await addMail("jonas", "jonas", subject);
    await login(page);
    await page.getByRole("button", { name: "Auswählen", exact: true }).tap();
    await expect(box(page, subject)).toHaveCSS("opacity", "1");
    // Ein Tipp auf die Zeile wählt aus, statt die Mail zu öffnen.
    await page.getByRole("link").filter({ hasText: subject }).tap();
    await expect(page.getByText("1 ausgewählt")).toBeVisible();
    await expect(page).not.toHaveURL(/email=/);
  });
});
