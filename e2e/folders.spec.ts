import { expect, type Locator, type Page, test } from "@playwright/test";
import { applyDeputyPatches, loadDeputyObjects } from "../src/jmap/deputy";
import { grantPatches } from "../src/lib/deputy";
import {
  addMail,
  address,
  choose,
  jmapAs,
  login,
  loginAt,
  longPressMenu,
  mailsWithSubject,
  personalAccountId,
  removeMails,
  revokeDeputy,
  unique,
} from "./helpers";
import { mailboxHeading, mailboxNav, startNewFolder } from "./sidebar";

/** Max's own folders: made for each test and deleted by it. */
const USER = "max";

type Box = { id: string; name: string; parentId: string | null; role: string | null };

const mailboxes = async () => {
  const accountId = await personalAccountId(USER);
  const { list } = await jmapAs(USER).call<{ list: Box[] }>("Mailbox/get", {
    accountId,
    properties: ["name", "parentId", "role"],
  });
  return list;
};

const byName = async (name: string) => (await mailboxes()).find((box) => box.name === name);

const newFolder = async (name: string) => {
  const accountId = await personalAccountId(USER);
  await jmapAs(USER).call("Mailbox/set", { accountId, create: { f: { name, parentId: null } } });
};

/** An unread mail in the folder, made behind the UI's back. */
const unreadMailIn = async (folderId: string, subject: string, user = USER) => {
  await jmapAs(user).call("Email/set", {
    accountId: await personalAccountId(user),
    create: {
      m: {
        mailboxIds: { [folderId]: true },
        from: [{ name: "Petra Keller", email: "petra@keller-elektro.test" }],
        to: [{ name: null, email: address(user) }],
        subject,
        receivedAt: new Date().toISOString(),
        bodyValues: { b: { value: "Nur für diesen Test." } },
        textBody: [{ partId: "b", type: "text/plain" }],
      },
    },
  });
};

/** The mail's folders by role (or name) and whether it is read, as Stalwart holds it. */
const mailState = async (subject: string) => {
  const boxes = await mailboxes();
  const [mail] = await mailsWithSubject<{
    mailboxIds: Record<string, true>;
    keywords: Record<string, true>;
  }>(jmapAs(USER), await personalAccountId(USER), [subject], ["mailboxIds", "keywords"]);
  const where = Object.keys(mail?.mailboxIds ?? {}).map((id) => {
    const box = boxes.find((candidate) => candidate.id === id);
    return box?.role ?? box?.name;
  });
  return { where, seen: Boolean(mail?.keywords.$seen) };
};

const folderMenu = (page: Page, name: string) =>
  page.getByRole("button", { name: `Ordnermenü „${name}“` });

/** Rename, move under another folder, mark read, delete: all from the folder's menu. */
const manageFolder = async (page: Page, folder: string, parent: string, subject: string) => {
  const renamed = `${folder} neu`;
  await folderMenu(page, folder).click();
  await page.getByRole("menuitem", { name: "Umbenennen" }).click();
  await page.getByLabel("Name des Ordners").fill(renamed);
  await page.getByRole("dialog").getByRole("button", { name: "Umbenennen" }).click();
  await expect(page.getByRole("link", { name: renamed })).toBeVisible();

  await folderMenu(page, renamed).click();
  await page.getByRole("menuitem", { name: "Verschieben" }).click();
  await choose(page.getByRole("dialog").getByRole("combobox"), parent);
  await page.getByRole("dialog").getByRole("button", { name: "Verschieben" }).click();
  const parentId = (await byName(parent))!.id;
  await expect.poll(async () => (await byName(renamed))?.parentId).toBe(parentId);
  await expect(page.getByRole("link", { name: renamed })).toBeVisible();

  await folderMenu(page, renamed).click();
  await page.getByRole("menuitem", { name: "Alle als gelesen markieren" }).click();
  await expect.poll(async () => (await mailState(subject)).seen).toBe(true);

  await folderMenu(page, renamed).click();
  await page.getByRole("menuitem", { name: "Löschen" }).click();
  const ask = page.getByRole("dialog", { name: `„${renamed}“ löschen?` });
  await expect(ask).toContainText("1 Mail kommt in den Papierkorb.");
  await ask.getByRole("button", { name: "Löschen" }).click();
  // Der Ordner-Bildschirm hat daneben eine eigene Statuszeile, für die Treffer von „Ordner filtern“.
  await expect(page.getByRole("status").filter({ hasText: "Ordner gelöscht" })).toBeVisible();
  await expect(page.getByRole("link", { name: renamed })).toHaveCount(0);
  await expect.poll(async () => (await mailState(subject)).where).toEqual(["trash"]);
};

const removeFolder = async (name: string) => {
  const box = await byName(name);
  if (!box) return;
  await jmapAs(USER).call("Mailbox/set", {
    accountId: await personalAccountId(USER),
    destroy: [box.id],
    onDestroyRemoveEmails: true,
  });
};

test.describe("Eigene Ordner verwalten", () => {
  test("legt einen Ordner an, benennt ihn um, verschiebt, markiert gelesen und löscht ihn", async ({
    page,
  }) => {
    const folder = unique("Baustelle");
    const parent = unique("Kunden");
    const subject = unique("Aufmaß");
    await newFolder(parent);
    try {
      await login(page, USER);
      await startNewFolder(page, USER);
      await page.getByLabel("Name des Ordners").fill(folder);
      await page.getByRole("dialog").getByRole("button", { name: "Ordner anlegen" }).click();
      await expect(page.getByRole("link", { name: folder })).toBeVisible();
      await unreadMailIn((await byName(folder))!.id, subject);
      await manageFolder(page, folder, parent, subject);
    } finally {
      await removeFolder(`${folder} neu`);
      await removeFolder(parent);
    }
  });

  test("Rechtsklick auf einen Ordner bietet dasselbe wie „…“, auch über die Tastatur", async ({
    page,
  }) => {
    const folder = unique("Rechtsklick Ordner");
    const subject = unique("Aufmaß");
    await newFolder(folder);
    try {
      await unreadMailIn((await byName(folder))!.id, subject);
      await login(page, USER);
      const link = page.getByRole("link", { name: folder });
      const menu = page.getByRole("menu", { name: `Ordnermenü „${folder}“` });

      await link.click({ button: "right" });
      await menu.getByRole("menuitem", { name: "Alle als gelesen markieren" }).click();
      await expect.poll(async () => (await mailState(subject)).seen).toBe(true);

      // Shift+F10 on the focused folder: the first entry has the focus, Escape gives it back.
      await link.focus();
      await page.keyboard.press("Shift+F10");
      await expect(menu.getByRole("menuitem").first()).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(link).toBeFocused();

      await link.click({ button: "right" });
      await menu.getByRole("menuitem", { name: "Umbenennen" }).click();
      await page.getByLabel("Name des Ordners").fill(`${folder} neu`);
      await page.getByRole("dialog").getByRole("button", { name: "Umbenennen" }).click();
      await expect(page.getByRole("link", { name: `${folder} neu` })).toBeVisible();
    } finally {
      await removeFolder(folder);
      await removeFolder(`${folder} neu`);
    }
  });

  test("dasselbe am Handy, im Ordner-Bildschirm @phone", async ({ page }) => {
    const folder = unique("Baustelle");
    const parent = unique("Kunden");
    const subject = unique("Aufmaß");
    await newFolder(parent);
    await newFolder(folder);
    try {
      await unreadMailIn((await byName(folder))!.id, subject);
      await loginAt(page, `/mail/${await personalAccountId(USER)}/inbox?folders=true`, USER);
      await expect(page.getByRole("link", { name: folder })).toBeVisible();
      await manageFolder(page, folder, parent, subject);
    } finally {
      await removeFolder(`${folder} neu`);
      await removeFolder(parent);
    }
  });

  // Am Handy hat der Ordner „…“; der lange Druck bleibt beim System (#390).
  test("am Handy öffnet der lange Druck auf einen Ordner kein eigenes Menü @phone", async ({
    page,
  }) => {
    const folder = unique("Lieferanten");
    await newFolder(folder);
    try {
      await loginAt(page, `/mail/${await personalAccountId(USER)}/inbox?folders=true`, USER);
      const link = page.getByRole("link", { name: folder });
      await expect(link).toBeVisible();
      expect(await longPressMenu(link)).toBe(false);
      await expect(page.getByRole("menu")).toHaveCount(0);
    } finally {
      await removeFolder(folder);
    }
  });
});

// „…“ am Ordner: Die Maus überfährt die Zeile, Touch kennt kein Überfahren (#556).
const menuOpacities = (page: Page) =>
  page
    .getByRole("button", { name: /^Ordnermenü „/ })
    .evaluateAll((buttons) => buttons.map((button) => getComputedStyle(button).opacity));

/** Die rechten Kanten der Zahlen in `scope`, auf ganze Pixel. */
const countEdges = async (scope: Locator) =>
  scope
    .getByText(/^\d+$/)
    .evaluateAll((counts) =>
      counts.map((count) => Math.round(count.getBoundingClientRect().right)),
    );

test.describe("Ordner am Tablet", () => {
  test.use({ viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: true });

  test("„…“ ist an jedem Ordner sichtbar und lässt sich antippen", async ({ page }) => {
    const folder = unique("Tablet Ordner");
    await newFolder(folder);
    try {
      await loginAt(page, `/mail/${await personalAccountId(USER)}/inbox`, USER);
      // Ohne Touch-Zeiger bewiese der Test nichts.
      expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
      await expect(page.getByRole("link", { name: folder })).toBeVisible();
      const menus = page.getByRole("button", { name: /^Ordnermenü „/ });
      expect(await menus.count()).toBeGreaterThan(1);
      // toBeVisible() hielte auch opacity: 0 für sichtbar.
      for (const button of await menus.all()) await expect(button).toHaveCSS("opacity", "1");

      await folderMenu(page, folder).tap();
      await expect(page.getByRole("menuitem", { name: "Umbenennen" })).toBeVisible();
    } finally {
      await removeFolder(folder);
    }
  });

  test("lange Namen bleiben einzeilig, die Zahlen stehen untereinander", async ({ page }) => {
    // Eine ungelesene Antwort auf einen Link: Sonst fehlt die Zahl an „Vertraulich gesendet“.
    const sent = { id: "s", to: "petra@keller-elektro.test", state: "open", openedAt: null };
    const dates = { createdAt: "2026-01-02T10:00:00Z", expiresAt: "2036-01-02T10:00:00Z" };
    const secure = { ...sent, ...dates, openCount: 1, replies: 1, unreadReplies: 1 };
    await page.route("**/api/secure", (route) => route.fulfill({ json: { messages: [secure] } }));
    await login(page);
    const own = mailboxNav(page, "jonas");
    await expect(own.getByRole("link", { name: /^Markiert \d+$/ })).toBeVisible();
    await expect(own.getByRole("link", { name: "Vertraulich gesendet 1" })).toBeVisible();
    const height = async (name: string) =>
      (await page.getByText(name, { exact: true }).boundingBox())!.height;
    const line = await height("Alle Posteingänge");
    expect(await height("Alle mir zugewiesenen")).toBe(line);
    expect(await height("Vertraulich gesendet")).toBe(line);

    // „Postfächer“ zeigt seine Zahl nur zugeklappt.
    const others = page.getByRole("button", { name: /^Postfächer/ });
    await others.click();
    await expect(others).toHaveAccessibleName(/\d$/);
    const inboxes = page.getByRole("link", { name: /^Alle Posteingänge \d+$/ });
    const edges = await Promise.all([inboxes, own, others].map(countEdges));
    expect(new Set(edges.flat()).size).toBe(1);
  });

  // Wer nur mitliest, darf keinen Ordner anlegen: Max sieht an der Kopfzeile keinen Knopf, Jonas
  // mit seinen anderen Postfächern nur „…“.
  test("die Zahlen stehen auch in einem Postfach zum Mitlesen untereinander", async ({
    browser,
  }) => {
    const sandra = jmapAs("sandra");
    const accountId = await personalAccountId("sandra");
    const subject = unique("Mitlesen");
    try {
      const objects = await loadDeputyObjects(sandra, accountId);
      const { list } = await sandra.call<{ list: Box[] }>("Mailbox/get", {
        accountId,
        properties: ["role"],
      });
      const inbox = list.find((box) => box.role === "inbox")!;
      await unreadMailIn(inbox.id, subject, "sandra");
      for (const reader of ["max", "jonas"]) {
        const patches = grantPatches(objects, await personalAccountId(reader), "read", ["mailbox"]);
        await applyDeputyPatches(sandra, accountId, patches);
        const page = await (await browser.newContext()).newPage();
        await login(page, reader);
        const nav = mailboxNav(page, "sandra");
        await mailboxHeading(page, "sandra").tap();
        await expect(nav.getByRole("link", { name: /^Posteingang \d+$/ })).toBeVisible();
        expect(new Set(await countEdges(nav)).size, reader).toBe(1);
      }
    } finally {
      await revokeDeputy("sandra", "max");
      await revokeDeputy("sandra", "jonas");
      await removeMails("sandra", "sandra", [subject]);
    }
  });
});

test.describe("Ordner mit der Maus", () => {
  test("„…“ zeigt sich erst beim Überfahren der Zeile", async ({ page }) => {
    const folder = unique("Maus Ordner");
    await newFolder(folder);
    try {
      await loginAt(page, `/mail/${await personalAccountId(USER)}/inbox`, USER);
      expect(await page.evaluate(() => matchMedia("(pointer: fine)").matches)).toBe(true);
      const link = page.getByRole("link", { name: folder });
      await expect(link).toBeVisible();
      await page.mouse.move(0, 0);
      expect(new Set(await menuOpacities(page))).toEqual(new Set(["0"]));

      await link.hover();
      await expect(folderMenu(page, folder)).toHaveCSS("opacity", "1");
    } finally {
      await removeFolder(folder);
    }
  });

  test("die Zeile behält ihren Hintergrund auf „…“ und bei offenem Menü", async ({ page }) => {
    await login(page);
    const link = page.getByRole("link", { name: "Lieferanten" });
    const background = () => link.evaluate((row) => getComputedStyle(row).backgroundColor);
    await link.hover();
    const hovered = await background();
    expect(hovered).not.toBe("rgba(0, 0, 0, 0)");
    await folderMenu(page, "Lieferanten").hover();
    expect(await background()).toBe(hovered);
    await folderMenu(page, "Lieferanten").click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.mouse.move(0, 0);
    expect(await background()).toBe(hovered);
  });
});

test.describe("Zahlen an den Ordnern", () => {
  test("stehen untereinander, mit und ohne „…“ und an der Kopfzeile", async ({ page }) => {
    await login(page);
    const nav = mailboxNav(page, "jonas");
    // „Markiert“ hat kein Menü, der Posteingang schon.
    await expect(nav.getByRole("link", { name: /^Markiert \d+$/ })).toBeVisible();
    await expect(nav.getByRole("link", { name: /^Posteingang \d+$/ })).toBeVisible();
    await expect(mailboxHeading(page, "jonas")).toHaveAccessibleName(/\d$/);
    await page.mouse.move(0, 0);
    await expect.poll(async () => new Set(await countEdges(nav)).size).toBe(1);

    // Beim Überfahren macht die Zahl dem Menü Platz, statt darunter zu liegen.
    const inbox = nav.getByRole("link", { name: /^Posteingang/ });
    await inbox.hover();
    const menu = await folderMenu(page, "Posteingang").first().boundingBox();
    const [edge] = await countEdges(inbox);
    expect(edge).toBeLessThanOrEqual(menu!.x);

    // Ebenso mit der Tastatur und solange das Menü offen ist.
    const markers = nav.getByRole("link", { name: /^Markiert/ });
    await page.mouse.move(0, 0);
    await inbox.focus();
    await page.keyboard.press("Tab");
    await expect(folderMenu(page, "Posteingang").first()).toBeFocused();
    expect((await countEdges(inbox))[0]).toBeLessThanOrEqual(menu!.x);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toBeVisible();
    expect((await countEdges(inbox))[0]).toBeLessThanOrEqual(menu!.x);
    await page.keyboard.press("Escape");
    // Das Menü gibt den Fokus erst nach dem Schließen zurück.
    await expect(folderMenu(page, "Posteingang").first()).toBeFocused();
    await markers.focus();
    await expect.poll(async () => new Set(await countEdges(nav)).size).toBe(1);

    // Nach einem Klick behält die Kopfzeile den Fokus, aber nicht ihre Knöpfe.
    const info = mailboxNav(page, "info");
    await mailboxHeading(page, "info").click();
    await expect(info.getByRole("link", { name: /^Posteingang \d+$/ })).toBeVisible();
    await page.mouse.move(0, 0);
    await expect.poll(async () => new Set(await countEdges(info)).size).toBe(1);
  });

  test("stehen auch im schmalen Fenster mit der Maus untereinander", async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 900 });
    await loginAt(page, `/mail/${await personalAccountId("jonas")}/inbox?folders=true`);
    const nav = mailboxNav(page, "jonas");
    await expect(nav.getByRole("link", { name: /^Markiert \d+$/ })).toBeVisible();
    await expect(nav.getByRole("link", { name: /^Posteingang \d+$/ })).toBeVisible();
    await expect.poll(async () => new Set(await countEdges(nav)).size).toBe(1);
  });

  test("stehen auch am Handy untereinander, neben „…“ @phone", async ({ page }) => {
    await loginAt(page, `/mail/${await personalAccountId("jonas")}/inbox?folders=true`);
    const nav = mailboxNav(page, "jonas");
    await expect(nav.getByRole("link", { name: /^Markiert \d+$/ })).toBeVisible();
    await expect(nav.getByRole("link", { name: /^Posteingang \d+$/ })).toBeVisible();
    await expect.poll(async () => new Set(await countEdges(nav)).size).toBe(1);
  });
});

// Dort liegt mit der Maus das noch unsichtbare „…“ über dem Link.
test("eine Mail, auf die Zahl eines Ordners gezogen, landet darin", async ({ page }) => {
  const folder = unique("Ziel");
  const subject = unique("Ziehen");
  await newFolder(folder);
  try {
    await unreadMailIn((await byName(folder))!.id, unique("Schon da"));
    await addMail(USER, USER, subject);
    await loginAt(page, `/mail/${await personalAccountId(USER)}/inbox`, USER);
    const row = page
      .getByRole("list", { name: "Posteingang" })
      .getByRole("link", { name: new RegExp(subject) });
    await expect(row).toBeVisible();
    const count = page.getByRole("link", { name: folder }).getByText("1", { exact: true });
    const { x, y, width, height } = (await count.boundingBox())!;
    await row.hover();
    await page.mouse.down();
    await page.mouse.move(x - 5, y + height / 2, { steps: 5 });
    await page.mouse.move(x + width / 2, y + height / 2, { steps: 3 });
    await page.mouse.up();
    await expect(page.getByRole("status")).toContainText(`Nach „${folder}“ verschoben`);
    await expect.poll(async () => (await mailState(subject)).where).toEqual([folder]);
  } finally {
    await removeFolder(folder);
  }
});

test("ein langer Ordnername wird gekürzt, Symbol und Zahl behalten ihren Platz", async ({
  page,
}) => {
  const folder = unique("Ein sehr langer Ordnername, der nicht in die Seitenleiste passt");
  await newFolder(folder);
  try {
    await unreadMailIn((await byName(folder))!.id, unique("Aufmaß"));
    await loginAt(page, `/mail/${await personalAccountId(USER)}/inbox`, USER);
    const link = page.getByRole("link", { name: folder });
    await expect(link.getByText("1", { exact: true })).toBeVisible();
    await page.mouse.move(0, 0);
    const column = (await mailboxNav(page, USER).boundingBox())!;
    const [edge] = await countEdges(link);
    expect(edge).toBeLessThanOrEqual(column.x + column.width);
    expect((await link.locator("svg").boundingBox())!.width).toBe(16);
  } finally {
    await removeFolder(folder);
  }
});
