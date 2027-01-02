/**
 * Die Startseite beim Laden, Bild für Bild: Nichts springt, verblasst oder sagt erst etwas anderes, in
 * welcher Reihenfolge auch geantwortet wird.
 */
import { expect, type Page, test } from "@playwright/test";
import { berlinDay } from "./berlin";
import { loginAt, personalAccountId, unique } from "./helpers";

type Frame = { tiles: string; bar: string; line: string; greeting: string; text: string };
type LoadingWindow = Window & { loadingFrames?: Frame[] };
/** Welche Anfrage um wie viele Millisekunden später antwortet; mit `holds` nur, wenn sie das enthält. */
type Delay = { path: RegExp; ms: number; holds?: string[] };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Hält ab dem nächsten Laden jedes Bild fest: wo alles steht, wie deckend es ist, was zu lesen ist. */
const recordLoading = (page: Page) =>
  page.addInitScript(() => {
    const frames: Frame[] = [];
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
        text: boxes.map((box) => box.textContent).join("|"),
      });
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });

/** Jede Quelle antwortet zu einer anderen Zeit: So zeigt sich jeder Zwischenstand. */
const IN_TURN: Delay[] = [
  { path: /\/api\/tasks/, ms: 200 },
  { path: /\/api\/chat\/channels$/, ms: 400 },
  { path: /\/api\/phone$/, ms: 600 },
];

/** Lädt die Startseite neu und prüft jedes Bild: kein leeres, kein Springen, kein Verblassen. */
const loadsCalmly = async (page: Page, user: string, delays = IN_TURN): Promise<Frame[]> => {
  await loginAt(page, "/start", user);
  const line = page.locator("header > p");
  await expect(line).not.toHaveText("");
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("kontext.start.rows")))
    .toBeTruthy();
  const settled = (await line.textContent())!;
  await recordLoading(page);
  for (const { path, ms, holds = [] } of delays)
    await page.route(path, async (route) => {
      const body = route.request().postData() ?? "";
      if (holds.every((part) => body.includes(part))) await wait(ms);
      await route.fallback();
    });
  await page.reload();
  await expect(line).toHaveText(settled);
  // Was erst nach der Zeile käme, soll noch zu sehen sein.
  await wait(200);
  const frames = await page.evaluate(() => (window as LoadingWindow).loadingFrames ?? []);
  const started = frames.slice(frames.findIndex(({ tiles }) => tiles !== ""));
  const distinct = (key: keyof Frame) => [...new Set(started.map((frame) => frame[key]))];
  expect(distinct("tiles")).toHaveLength(1);
  expect(distinct("bar")).toHaveLength(1);
  // Erst der Balken, dann gleich der ganze Text.
  expect(distinct("line")).toHaveLength(2);
  expect(distinct("greeting")).toHaveLength(2);
  return started;
};

for (const where of ["am Desktop", "am Handy @phone"]) {
  // Jonas hat mehrere Postfächer und Mails mit Abzeichen, deren Zeilen gleich hoch bleiben müssen.
  test(`baut sich beim Laden ohne Flackern auf ${where}`, async ({ page }) => {
    await loadsCalmly(page, "jonas");
  });

  test(`bleibt ruhig, wenn die Postfächer nacheinander antworten ${where}`, async ({ page }) => {
    const own = `"accountId":"${await personalAccountId("jonas")}"`;
    await loadsCalmly(page, "jonas", [{ path: /\/jmap/, ms: 600, holds: ["Email/query", own] }]);
  });

  test(`hält dem nächsten Termin den Platz frei, wenn heute keiner mehr ist ${where}`, async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date(`${berlinDay()}T20:30:00Z`));
    await loadsCalmly(page, "jonas", [{ path: /\/jmap/, ms: 400, holds: ["CalendarEvent/query"] }]);
    await expect(
      page.getByRole("region", { name: "Termine heute" }).getByText("Keine mehr, nächster:"),
    ).toBeVisible();
  });

  test(`nennt Aufgaben nicht kurz erledigt, wenn sie vor der Sitzung da sind ${where}`, async ({
    page,
  }) => {
    await loginAt(page, "/start", "max");
    const title = unique("Ladeprobe");
    const dueDate = new Date().toISOString().slice(0, 10);
    const data = { accountId: await personalAccountId("max"), title, dueDate };
    const made = await page.request.post("/api/tasks", { data });
    const { task } = (await made.json()) as { task: { id: string } };
    try {
      await page.reload();
      await expect(page.getByRole("region", { name: "Aufgaben" }).getByText(title)).toBeVisible();
      const frames = await loadsCalmly(page, "max", [{ path: /jmap\/session/, ms: 600 }]);
      expect(frames.filter(({ text }) => text.includes("nichts fällig"))).toEqual([]);
    } finally {
      await page.request.delete(`/api/tasks/${task.id}`);
    }
  });

  test(`hält einer unbekannten Nummer ohne weitere Angaben den Platz frei ${where}`, async ({
    page,
  }) => {
    const call = {
      id: "ladeprobe",
      direction: "in",
      outcome: "missed",
      state: "ended",
      remote: "+491701234567",
      startedAt: new Date(Date.now() - 3_600_000).toISOString(),
      // Nur zusätzliche Leitungen haben einen Namen (server/phone/lines.ts).
      line: null,
      topic: null,
    };
    await page.route(/\/api\/phone$/, (route) =>
      route.fulfill({ json: { enabled: true, allowed: true, online: true, calls: [call] } }),
    );
    await loadsCalmly(page, "max");
    const row = page.getByRole("region", { name: "Verpasste Anrufe" }).getByRole("listitem");
    const time = row.locator("a > span").nth(1).locator("> span").last();
    const [line, end] = [(await row.boundingBox())!, (await time.boundingBox())!];
    expect(line.x + line.width - end.x - end.width).toBeLessThan(20);
  });
}
