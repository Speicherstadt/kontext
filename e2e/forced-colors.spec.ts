import { expect, type Locator, test } from "@playwright/test";
import { CATEGORY_COLORS } from "../server/categories/categories";
import { CALENDAR_COLORS } from "../src/features/calendar/calendar-colors";
import { berlinDay } from "./berlin";
import { address, jmapAs, login, personalAccountId, unique } from "./helpers";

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

/** Eine Farbauswahl zeigt jede Farbe, und nur die gewählte hat einen Rahmen. */
const showsColors = async (picker: Locator, count: number, ground: string) => {
  const chosen = picker.getByRole("button", { pressed: true });
  const others = picker.getByRole("button", { pressed: false });
  await expect(chosen).toHaveCount(1);
  await expect(others).toHaveCount(count - 1);
  const dots = await picker.locator("button[aria-pressed] > span").all();
  const shown = await Promise.all(dots.map(background));
  expect(new Set([ground, ...shown]).size).toBe(count + 1);
  await expect(chosen).toHaveCSS("border-top-style", "solid");
  await expect(chosen).toHaveCSS("border-top-width", "2px");
  await expect(others.first()).toHaveCSS("border-top-width", "0px");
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
      const gray = await page.evaluate(() => {
        const probe = document.body.appendChild(document.createElement("i"));
        probe.style.color = "GrayText";
        const { color } = getComputedStyle(probe);
        probe.remove();
        return color;
      });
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
      await showsColors(picker, CATEGORY_COLORS.length, ground);
    });

    test("zeigt die Farbauswahl eines Kalenders ihre Farben und die gewählte", async ({ page }) => {
      await page.goto("/calendar");
      await page.getByText("Mein Kalender", { exact: true }).first().click({ button: "right" });
      await page.getByRole("menuitem", { name: "Name und Farbe" }).click();
      const picker = page.getByRole("dialog").getByRole("group", { name: "Farbe" });
      await showsColors(picker, CALENDAR_COLORS.length, await background(page.locator("body")));
    });
  });
