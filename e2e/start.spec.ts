import { expect, type Page, test } from "@playwright/test";
import { DEV_PASSWORD } from "../dev/config";
import {
  addMail,
  address,
  choose,
  jmapAs,
  landsOnStart,
  login,
  loginAt,
  mailboxAccountId,
  mailsWithSubject,
  personalAccountId,
  removeMails,
  unique,
} from "./helpers";
import { atSeedDay } from "./seed-day";

const METADATA = [
  "urn:ietf:params:jmap:core",
  "urn:ietf:params:jmap:mail",
  "urn:ietf:params:jmap:metadata",
];

/** Was ein Test angelegt hat, geht danach wieder: Ungelesenes zählen auch andere Specs. */
const added: { user: string; mailbox: string; subject: string }[] = [];
test.afterEach(async () => {
  for (const { user, mailbox, subject } of added.splice(0))
    await removeMails(user, mailbox, [subject]);
});

/** Eine ungelesene Mail im Posteingang, auf Wunsch gleich jemandem zugewiesen. */
const addUnread = async (user: string, mailbox: string, subject: string, assignee?: string) => {
  added.push({ user, mailbox, subject });
  await addMail(user, mailbox, subject);
  const accountId = await mailboxAccountId(user, mailbox);
  const client = jmapAs(user);
  const [email] = await mailsWithSubject(client, accountId, [subject], []);
  const change = {
    "keywords/$seen": null,
    ...(assignee
      ? {
          "metadata/kontext.firsttris.github.io": { assignee: await personalAccountId(assignee) },
        }
      : {}),
  };
  await client.call("Email/set", { accountId, update: { [email!.id]: change } }, METADATA);
};

/** Damit bei Max in „Neue Mails“ etwas steht. */
const somethingWaits = () => addUnread("max", "max", unique("Kachelprobe wartet"));

const addTask = async (page: Page, title: string, dueDate: string) => {
  const response = await page.request.post("/api/tasks", {
    data: { accountId: await personalAccountId("max"), title, dueDate },
  });
  expect(response.ok()).toBe(true);
};

const removeTask = async (page: Page, title: string) => {
  const { tasks } = (await (await page.request.get("/api/tasks")).json()) as {
    tasks: { id: string; title: string }[];
  };
  const task = tasks.find((one) => one.title === title);
  expect((await page.request.delete(`/api/tasks/${task!.id}`)).ok()).toBe(true);
};

const tile = (page: Page, name: string) => page.getByRole("region", { name });
const order = (page: Page) =>
  page.getByRole("region").evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")));

const tileBoxes = (page: Page) =>
  page.getByRole("region").evaluateAll((all) =>
    all.map((one) => {
      const { x, y, width, height } = one.getBoundingClientRect();
      return { x, y, width, height };
    }),
  );

type LoadingFrame = { tiles: string; bar: string; line: string; greeting: string };
type LoadingWindow = Window & { loadingFrames?: LoadingFrame[] };

/**
 * Hält ab dem nächsten Laden jedes Bild fest: wo Kacheln und Tab-Leiste stehen, wie deckend die Kacheln
 * sind und was darüber zu lesen ist.
 */
const recordLoading = (page: Page) =>
  page.addInitScript(() => {
    const frames: LoadingFrame[] = [];
    (window as LoadingWindow).loadingFrames = frames;
    const look = () => {
      // Platzhalter und Kachel haben denselben Rahmen.
      const boxes = [...document.querySelectorAll(".rounded-xl.border.p-2")];
      const visible = document.querySelector("main h1:not(:has(.sr-only))");
      frames.push({
        tiles: boxes
          .map(
            (box) =>
              `${Math.round(box.getBoundingClientRect().y)}@${getComputedStyle(box).opacity}`,
          )
          .join(),
        bar: [...document.querySelectorAll(".justify-around.border-t")]
          .map((bar) => Math.round(bar.getBoundingClientRect().y))
          .join(),
        line: document.querySelector("header > p")?.textContent ?? "",
        greeting: visible?.textContent ?? "",
      });
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });

/** Lädt die Startseite neu und prüft jedes Bild: kein leeres, kein Springen, kein Verblassen. */
const loadsCalmly = async (page: Page, user: string) => {
  await loginAt(page, "/start", user);
  await expect(tile(page, "Neue Mails").getByRole("listitem").first()).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("kontext.start.rows")))
    .toBeTruthy();
  await recordLoading(page);
  // Jede Quelle antwortet zu einer anderen Zeit: So zeigt sich jeder Zwischenstand.
  for (const [path, ms] of [
    [/\/api\/tasks/, 200],
    [/\/api\/chat\/channels$/, 400],
    [/\/api\/phone/, 600],
  ] as const)
    await page.route(path, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      await route.continue();
    });
  await page.reload();
  await expect(page.locator("header > p")).toContainText(/neue Mail/);
  const frames = await page.evaluate(() => (window as LoadingWindow).loadingFrames ?? []);
  const started = frames.slice(frames.findIndex(({ tiles }) => tiles !== ""));
  const distinct = (key: keyof LoadingFrame) => [...new Set(started.map((frame) => frame[key]))];
  expect(distinct("tiles")).toHaveLength(1);
  expect(distinct("bar")).toHaveLength(1);
  // Erst der Balken, dann gleich der ganze Text.
  expect(distinct("line")).toHaveLength(2);
  expect(distinct("greeting")).toHaveLength(2);
};

test.describe("Startseite", () => {
  test("öffnet nach der Anmeldung und mit „0“; ein Link behält sein Ziel", async ({ page }) => {
    await loginAt(page, "/", "max");
    await landsOnStart(page);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Max");
    await page.keyboard.press("1");
    await expect(page).toHaveURL(/\/mail\//);
    await page.keyboard.press("0");
    await landsOnStart(page);

    // Erst weg von der App: Ohne Sitzung liefe sie selbst nach /login und bräche page.goto ab.
    await page.goto("about:blank");
    await page.context().clearCookies();
    await page.goto("/tasks");
    await expect(page).toHaveURL(/\/login\?redirect=/);
    await page.getByLabel("E-Mail-Adresse").fill(address("max"));
    await page.getByLabel("Passwort").fill(DEV_PASSWORD);
    await page.getByRole("button", { name: "Anmelden", exact: true }).click();
    await expect(page).toHaveURL(/\/tasks$/);
  });

  test("öffnet auf Wunsch die Mail, je Gerät", async ({ page }) => {
    await loginAt(page, "/settings?section=appearance", "max");
    await choose(page.getByLabel("Kontext öffnen mit"), "Mail");
    await page.goto("/");
    await expect(page).toHaveURL(/\/mail\//);
    // Die Startseite bleibt in der Leiste.
    await page.getByRole("link", { name: "Start", exact: true }).click();
    await landsOnStart(page);
  });

  test("zeigt eine neue Mail sofort und öffnet sie direkt", async ({ page }) => {
    await somethingWaits();
    const subject = unique("Kachelprobe neu");
    await loginAt(page, "/start", "max");
    await expect(tile(page, "Neue Mails")).toBeVisible();
    await addUnread("max", "max", subject);
    await tile(page, "Neue Mails")
      .getByRole("link", { name: new RegExp(subject) })
      .click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
    // Gelesen steht sie nicht mehr da.
    await page.goBack();
    await expect(tile(page, "Neue Mails").getByText(subject)).toHaveCount(0);
  });

  test("zeigt eine mir zugewiesene Mail nur unter „Mir zugewiesen“", async ({ page }) => {
    const subject = unique("Kachelprobe zugewiesen");
    await addUnread("jonas", "info", subject, "jonas");
    await loginAt(page, "/start");
    const mine = tile(page, "Mir zugewiesen").getByRole("link", { name: new RegExp(subject) });
    await expect(mine).toBeVisible();
    await expect(tile(page, "Neue Mails").getByText(subject)).toHaveCount(0);
    await mine.click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
  });

  test("hakt eine Aufgabe ab, „Rückgängig“ holt sie zurück", async ({ page }) => {
    const title = unique("Kachelprobe Haken");
    await login(page, "max");
    await addTask(page, title, "2020-01-01");
    await page.goto("/start");
    const row = tile(page, "Aufgaben").getByRole("checkbox", { name: new RegExp(title) });
    await row.click();
    await expect(row).toHaveCount(0);
    await page.getByRole("button", { name: "Rückgängig" }).click();
    await expect(row).toBeVisible();
    await row.click();
    await expect(row).toHaveCount(0);
    await removeTask(page, title);
  });

  test("zeigt die Termine von heute und führt zum Termin", async ({ page }) => {
    await login(page);
    await atSeedDay(page);
    await page.goto("/start");
    const today = tile(page, "Termine heute");
    await today.getByRole("link", { name: /Baubesprechung Hoffmann/ }).click();
    await expect(page).toHaveURL(/\/calendar\?.*event=/);
    await expect(page.getByRole("heading", { name: /Baubesprechung Hoffmann/ })).toBeVisible();
  });

  test("lässt die anderen Kacheln stehen, wenn eine Quelle ausfällt", async ({ page }) => {
    await somethingWaits();
    await login(page, "max");
    await page.route("**/api/tasks", (route) => route.fulfill({ status: 503, json: {} }));
    await page.goto("/start");
    const tasks = tile(page, "Aufgaben");
    await expect(tasks.getByText("Der Server antwortet gerade nicht")).toBeVisible();
    await expect(tile(page, "Neue Mails")).toBeVisible();
    await expect(tile(page, "Neue Mails").getByText("antwortet gerade nicht")).toHaveCount(0);
    await page.unroute("**/api/tasks");
    await tasks.getByRole("button", { name: "Erneut versuchen" }).click();
    await expect(tasks.getByText("antwortet gerade nicht")).toHaveCount(0);
  });

  test("ordnet und verbirgt Kacheln mit Maus und Tastatur und merkt es sich", async ({ page }) => {
    await somethingWaits();
    await loginAt(page, "/start", "max");
    await expect(tile(page, "Chat")).toBeVisible();
    await page.getByRole("button", { name: "Startseite anpassen" }).click();
    const dialog = page.getByRole("dialog", { name: "Startseite anpassen" });
    const rows = dialog.getByRole("listitem");
    await rows
      .filter({ hasText: "Chat" })
      .dragTo(rows.first(), { targetPosition: { x: 40, y: 4 } });
    await expect(rows.first()).toContainText("Chat");

    const down = dialog.getByRole("button", { name: "Termine heute nach unten" });
    await down.focus();
    await page.keyboard.press("Enter");
    await expect(rows.nth(1)).toContainText("Neue Mails");
    await expect(down).toBeFocused();
    await dialog.getByRole("switch", { name: "Aufgaben" }).click();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    await page.reload();
    await expect(tile(page, "Chat")).toBeVisible();
    await expect(tile(page, "Aufgaben")).toHaveCount(0);
    expect((await order(page)).slice(0, 3)).toEqual(["Chat", "Neue Mails", "Termine heute"]);
  });

  test("stellt die Kacheln in jeder Breite gleich breit untereinander", async ({ page }) => {
    await somethingWaits();
    await loginAt(page, "/start", "max");
    await expect(tile(page, "Neue Mails").getByRole("listitem").first()).toBeVisible();
    const before = await order(page);
    for (const width of [1600, 1280, 1000, 800]) {
      await page.setViewportSize({ width, height: 900 });
      const boxes = await tileBoxes(page);
      expect(new Set(boxes.map((box) => box.x)).size, `${width}: eine Spalte`).toBe(1);
      expect(new Set(boxes.map((box) => box.width)).size, `${width}: gleich breit`).toBe(1);
      expect(boxes[0]!.width).toBeLessThanOrEqual(1040);
      for (const [index, box] of boxes.slice(1).entries())
        expect(box.y).toBeGreaterThanOrEqual(boxes[index]!.y + boxes[index]!.height);
      expect(await order(page)).toEqual(before);
    }
  });

  test("setzt eine Mail am Desktop in eine Zeile, am Handy in zwei", async ({ page }) => {
    await loginAt(page, "/start");
    const row = tile(page, "Neue Mails").getByRole("listitem").first();
    const parts = row.locator("a > span").nth(1).locator("> span");
    await expect(row).toBeVisible();
    const single = (await row.boundingBox())!;
    expect(single.height).toBeLessThanOrEqual(44);
    const [name, subject] = [await parts.nth(0).boundingBox(), await parts.nth(1).boundingBox()];
    expect(subject!.x).toBeGreaterThan(name!.x + 100);
    await page.setViewportSize({ width: 390, height: 800 });
    expect((await parts.nth(1).boundingBox())!.y).toBeGreaterThan(
      (await parts.nth(0).boundingBox())!.y + 10,
    );
  });

  test("hält beim Laden den Platz frei: Was spät kommt, verschiebt keine Kachel", async ({
    page,
  }) => {
    await somethingWaits();
    await loginAt(page, "/start", "max");
    await expect(tile(page, "Neue Mails").getByRole("listitem").first()).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("kontext.start.rows")))
      .toBeTruthy();
    const settled = await tileBoxes(page);
    const held = Promise.withResolvers<void>();
    await page.route(/\/api\/(tasks|chat|phone)/, async (route) => {
      await held.promise;
      await route.continue();
    });
    await page.reload();
    await expect(tile(page, "Neue Mails").getByRole("listitem").first()).toBeVisible();
    await expect(tile(page, "Chat").getByRole("status")).toBeAttached();
    const loading = await tileBoxes(page);
    held.resolve();
    await expect(tile(page, "Chat").getByRole("status")).toHaveCount(0);
    const loaded = await tileBoxes(page);
    expect(loading.map(({ y }) => Math.round(y))).toEqual(settled.map(({ y }) => Math.round(y)));
    expect(loaded.map(({ y }) => Math.round(y))).toEqual(settled.map(({ y }) => Math.round(y)));
  });

  test("baut sich beim Laden ohne Flackern auf", async ({ page }) => {
    await somethingWaits();
    await loadsCalmly(page, "max");
  });

  test("steht in der Suche über alles", async ({ page }) => {
    await login(page, "max");
    await page.getByRole("button", { name: "Alles durchsuchen" }).click();
    await expect(page.getByRole("combobox")).toBeFocused();
    await page.keyboard.type("Start");
    await page
      .getByRole("option", { name: /^Start/ })
      .first()
      .click();
    await landsOnStart(page);
  });

  test("die Einführung beginnt hier und zeigt die Mail, wo sie hingehört", async ({ page }) => {
    await loginAt(page, "/start", "max", { tour: true });
    const tour = page.getByRole("dialog").filter({ hasText: /Schritt \d+ von \d+/ });
    await expect(tour).toBeVisible();
    await landsOnStart(page);
    await tour.getByRole("button", { name: "Weiter" }).click();
    await tour.getByRole("button", { name: "Weiter" }).click();
    await expect(tour.getByRole("heading", { name: "Neue E-Mail" })).toBeVisible();
    await expect(page).toHaveURL(/\/mail\//);
    await expect(page.locator("div.fixed.ring-2.ring-primary")).toBeVisible();
  });
});

test.describe("Startseite am Handy @phone", () => {
  // Jonas hat Mails mit Abzeichen, deren Zeilen gleich hoch bleiben müssen.
  test("baut sich beim Laden ohne Flackern auf @phone", async ({ page }) => {
    await loadsCalmly(page, "jonas");
  });

  test("passt auf 320 px, lässt sich mit dem Finger anpassen und führt zurück @phone", async ({
    page,
  }) => {
    await somethingWaits();
    await page.setViewportSize({ width: 320, height: 640 });
    await loginAt(page, "/", "max");
    await landsOnStart(page);
    const tabs = page.getByRole("navigation", { name: "Apps" });
    await expect(tabs.getByRole("link", { name: "Start" })).toHaveAttribute("aria-current", "page");
    await expect(tile(page, "Chat")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

    await page.getByRole("button", { name: "Startseite anpassen" }).tap();
    const dialog = page.getByRole("dialog", { name: "Startseite anpassen" });
    await dialog.getByRole("button", { name: "Neue Mails nach oben" }).tap();
    await dialog.getByRole("switch", { name: "Chat" }).tap();
    await dialog.getByRole("button", { name: "Fertig" }).tap();
    await expect(tile(page, "Chat")).toHaveCount(0);
    expect((await order(page))[0]).toBe("Neue Mails");
  });
});
