/**
 * Links in a mail: the target shows in a status line, a suspicious link asks before it opens
 * (lib/link-check.ts, components/link-guard.tsx), a right-click brings Kontext's menu for it
 * (components/link-menu.tsx). The targets are answered by the test itself,
 * so nothing goes to the internet.
 */
import { type BrowserContext, expect, type Locator, type Page, test } from "@playwright/test";
import { addMail, login, removeMails, unique } from "./helpers";
import { atRest } from "./motion";

const MAIL = [
  `<p><a href="https://b.example/login">https://a.example</a></p>`,
  `<p><a href="https://portal.example/rechnung">Rechnung ansehen</a></p>`,
  `<p><a href="http://192.0.2.10/">Server</a></p>`,
  `<p><a href="https://bank.example@evil.example/">Bank</a></p>`,
  `<p><a href="https://pаypal.com/">PayPal</a></p>`,
].join("");

/** Every page the mail links to, answered here; the pages opened are counted. */
const answerLinks = async (context: BrowserContext) => {
  const opened: string[] = [];
  await context.route(
    /^https?:\/\/(b\.example|portal\.example|192\.0\.2\.10|evil\.example|xn--pypal-4ve\.com)\//,
    (route) => route.fulfill({ contentType: "text/html", body: "<p>Ziel</p>" }),
  );
  context.on("page", (page) => opened.push(page.url()));
  return opened;
};

const openMail = async (page: Page, subject: string, html = MAIL) => {
  await addMail(
    "jonas",
    "jonas",
    subject,
    { name: "Bank Service", email: "service@bank.example" },
    html,
  );
  await login(page);
  await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
  await expect(page.getByRole("heading", { name: subject })).toBeVisible();
  return page.frameLocator("iframe[title='Inhalt der Mail']");
};

const dialog = (page: Page) => page.getByRole("dialog", { name: "Link öffnen?" });

type Box = { x: number; y: number; width: number; height: number };

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Die ganze Statuszeile, nicht nur ihr Host (ihr Text verteilt sich auf mehrere Elemente). */
const statusLine = (page: Page, host: string) =>
  page
    .getByText(host, { exact: true })
    .first()
    .locator("xpath=ancestor::div[@aria-hidden='true'][1]");

/** Long enough that the reading pane scrolls. */
const FILLER = Array.from(
  { length: 30 },
  (_, index) => `<p>Absatz ${index + 1}: Sehr geehrte Damen und Herren, anbei Ihre Unterlagen.</p>`,
).join("");

/**
 * WCAG 2.2, SC 2.4.11: a link reached with Tab is not hidden by the status line, whether it
 * already stands in the last visible line or comes in from below the edge; a short link on the
 * left as well as a button as wide as the mail. In the middle the line stays on the left.
 */
const statusLineAvoidsFocus = async (page: Page, pointer: boolean) => {
  const subject = unique("Ihre Unterlagen");
  const button = "display:block;padding:12px;background:#1d4ed8;color:#ffffff;text-align:center";
  try {
    const frame = await openMail(
      page,
      subject,
      `${FILLER}<p><a href="https://portal.example/anfang">Anfang</a> <a href="https://portal.example/start">Start</a></p>${FILLER}` +
        `<p>Mehr dazu <a href="https://portal.example/hier">hier</a></p>` +
        `<p><a href="https://portal.example/knopf" style="${button}">Rechnung bezahlen</a></p>` +
        `${FILLER}<p><a href="https://portal.example/weiter">weiter</a></p>${FILLER}`,
    );
    await atRest(page);
    const mail = await page.locator("iframe[title='Inhalt der Mail']").boundingBox();
    const pane = page.locator("article").filter({ has: page.locator("iframe") });
    const line = (path: string) =>
      page.getByText(`https://portal.example/${path}`, { exact: true });
    const box = async (locator: Locator) => {
      const found = await locator.boundingBox();
      if (!found) throw new Error("not laid out");
      return found;
    };
    /** Focus the link before with Tab, then Tab to `path`; its line must not cover it. */
    const tabTo = async (path: string, name: string) => {
      await page.keyboard.press("Tab");
      const link = frame.getByRole("link", { name });
      await expect(link).toBeFocused();
      await expect(line(path)).toBeVisible();
      await expect.poll(async () => overlap(await box(line(path)), await box(link))).toBe(false);
    };
    /** Scroll the pane so that the link `name` stands in its last visible line. */
    const toBottom = async (name: string) => {
      const link = await box(frame.getByRole("link", { name }));
      const bottom = (await box(pane)).y + (await box(pane)).height;
      await pane.evaluate(
        (element, by) => element.scrollBy(0, by),
        link.y + link.height - bottom + 4,
      );
    };

    // In the middle: the line stays below the mail's left edge.
    // Focus from code is centred in the view (if needed); Tab then makes it visible focus.
    await frame.getByRole("link", { name: "Anfang" }).focus();
    await page.keyboard.press("Tab");
    await expect(frame.getByRole("link", { name: "Start" })).toBeFocused();
    await expect(line("start")).toBeVisible();
    expect(Math.abs((await box(line("start"))).x - (mail?.x ?? 0))).toBeLessThan(1);

    // A short link and a wide button in the last visible line.
    await toBottom("hier");
    await tabTo("hier", "hier");
    await toBottom("Rechnung bezahlen");
    await tabTo("knopf", "Rechnung bezahlen");
    // A link below the edge, scrolled in by the browser.
    await tabTo("weiter", "weiter");

    // The same for the pointer: in the last visible line the line moves to the right.
    if (!pointer) return;
    await toBottom("hier");
    const short = frame.getByRole("link", { name: "hier" });
    // Not hover(): it scrolls the link out of the pane's scroll-padding first.
    const at = await box(short);
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await expect(line("hier")).toBeVisible();
    await expect.poll(async () => overlap(await box(line("hier")), await box(short))).toBe(false);
    const right = (mail?.x ?? 0) + (mail?.width ?? 0);
    const shown = await box(line("hier"));
    expect(Math.abs(shown.x + shown.width - right)).toBeLessThan(1);
  } finally {
    await removeMails("jonas", "jonas", [subject]);
  }
};

test.describe("Linkziel und täuschende Links", () => {
  test("zeigt das Ziel und fragt vor einem täuschenden Link", async ({ page, context }) => {
    const subject = unique("Ihr Konto");
    const opened = await answerLinks(context);
    try {
      const frame = await openMail(page, subject);
      const spoofed = frame.getByRole("link", { name: "https://a.example" });

      // Hover shows the real target; the link is marked in the mail's own page.
      await spoofed.hover();
      await expect(page.getByText("https://b.example/login", { exact: true })).toBeVisible();
      await expect(spoofed).toHaveCSS("text-decoration-style", "dashed");

      // "Abbrechen" is the default and opens nothing.
      await spoofed.click();
      await expect(dialog(page)).toContainText("Der Linktext zeigt a.example");
      await expect(dialog(page).getByText("b.example", { exact: true })).toBeVisible();
      await expect(dialog(page).getByRole("button", { name: "Abbrechen" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(dialog(page)).toBeHidden();

      // Middle click and Enter on the focused link ask as well.
      await spoofed.click({ button: "middle" });
      await expect(dialog(page)).toBeVisible();
      await dialog(page).getByRole("button", { name: "Abbrechen" }).click();
      // With the keyboard, from the next link back.
      await frame.getByRole("link", { name: "Rechnung ansehen" }).focus();
      await page.keyboard.press("Shift+Tab");
      await expect(spoofed).toBeFocused();
      await expect(page.getByText("https://b.example/login", { exact: true })).toBeVisible();
      await page.keyboard.press("Enter");
      await expect(dialog(page)).toBeVisible();
      await dialog(page).getByRole("button", { name: "Abbrechen" }).click();
      expect(opened).toEqual([]);

      // "Trotzdem öffnen" opens the real target.
      await spoofed.click();
      const popup = context.waitForEvent("page");
      await dialog(page).getByRole("button", { name: "Trotzdem öffnen" }).click();
      await expect(await popup).toHaveURL("https://b.example/login");
      await page.bringToFront();

      // An IP address, credentials and a host of mixed scripts ask too.
      for (const [name, reason] of [
        ["Server", "IP-Adresse"],
        ["Bank", "Vor der Adresse steht ein Name"],
        ["PayPal", "wie andere aussehen"],
      ] as const) {
        await frame.getByRole("link", { name }).click();
        await expect(dialog(page)).toContainText(reason);
        await dialog(page).getByRole("button", { name: "Abbrechen" }).click();
      }
      await expect(dialog(page)).toBeHidden();
      await frame.getByRole("link", { name: "PayPal" }).hover();
      await expect(page.getByText("https://xn--pypal-4ve.com/", { exact: true })).toBeVisible();

      // A button on an ordinary domain opens at once.
      const ordinary = context.waitForEvent("page");
      await frame.getByRole("link", { name: "Rechnung ansehen" }).click();
      await expect(await ordinary).toHaveURL("https://portal.example/rechnung");
      await expect(dialog(page)).toBeHidden();
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("fragt auch vor einem täuschenden Link in einer SVG-Grafik", async ({ page, context }) => {
    const subject = unique("Ihr Konto");
    const opened = await answerLinks(context);
    try {
      // SVG's <a> has `href` or `xlink:href`; its `.href` is no string but an SVGAnimatedString.
      const frame = await openMail(
        page,
        subject,
        `<svg width="320" height="80" xmlns:xlink="http://www.w3.org/1999/xlink">` +
          `<a href="https://b.example/login"><text x="0" y="24">https://a.example</text></a>` +
          `<a xlink:href="https://b.example/login"><text x="0" y="64">https://c.example</text></a>` +
          `</svg>`,
      );
      for (const shown of ["a.example", "c.example"]) {
        await frame.getByText(`https://${shown}`).click();
        await expect(dialog(page)).toContainText(`Der Linktext zeigt ${shown}`);
        await dialog(page).getByRole("button", { name: "Abbrechen" }).click();
        await expect(dialog(page)).toBeHidden();
      }
      // Nothing opened, not even in the frame itself.
      await expect(frame.getByText("https://a.example")).toBeVisible();
      expect(opened).toEqual([]);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("prüft die Links schon, solange ein Bild noch lädt", async ({ page, context }) => {
    const subject = unique("Ihr Konto");
    const opened = await answerLinks(context);
    // An image that never arrives: the frame's `load` waits for it.
    await context.route("https://pixel.example/**", () => undefined);
    try {
      const frame = await openMail(
        page,
        subject,
        `<img src="https://pixel.example/p.png" width="1" height="1" alt="">${MAIL}`,
      );
      await page.getByRole("button", { name: "Laden", exact: true }).click();
      await expect(frame.locator('img[src^="https://pixel.example/"]')).toHaveCount(1);
      await frame.getByRole("link", { name: "https://a.example" }).click();
      await expect(dialog(page)).toContainText("Der Linktext zeigt a.example");
      await dialog(page).getByRole("button", { name: "Abbrechen" }).click();
      expect(opened).toEqual([]);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("lässt sich von der Mail nicht täuschen: CSS, versteckter Text, langer Host", async ({
    page,
    context,
  }) => {
    const subject = unique("Ihr Konto");
    const opened = await answerLinks(context);
    const longHost =
      "www.rheinbank.example.sicherheit-und-kundenservice-verifizierung.konto-pruefung.example";
    try {
      const frame = await openMail(
        page,
        subject,
        // The mail's own style would take the mark away; a hidden letter would change the text.
        `<style>a[data-kontext-warning] { text-decoration: none !important; }</style>${MAIL}` +
          `<p><a href="https://evil.example/">https://www.rheinbank.example<span style="display:none">.evil.example</span></a></p>` +
          `<p><a href="https://${longHost}/login">Jetzt bestätigen</a></p>`,
      );
      await expect(frame.getByRole("link", { name: "https://a.example" })).toHaveCSS(
        "text-decoration-style",
        "dashed",
      );

      await frame.getByRole("link", { name: /^https:\/\/www\.rheinbank\.example/ }).click();
      await expect(dialog(page)).toContainText("Der Linktext zeigt www.rheinbank.example");
      await dialog(page).getByRole("button", { name: "Abbrechen" }).click();
      expect(opened).toEqual([]);

      // In a narrow reading pane the line keeps the end of the host, where the domain is.
      await page.setViewportSize({ width: 900, height: 800 });
      await frame.getByRole("link", { name: "Jetzt bestätigen" }).hover();
      const host = page.getByText(longHost, { exact: true });
      await expect(host).toBeVisible();
      const shown = await host.evaluate((element) => {
        // The box that clips the host: it overflows to the left, so its end stays in view.
        const holder = element.closest<HTMLElement>("[dir='rtl']") ?? element;
        const line = holder.closest("[aria-hidden]")?.getBoundingClientRect();
        const box = holder.getBoundingClientRect();
        const style = getComputedStyle(holder);
        return {
          inside: Boolean(line && box.right <= line.right + 1 && box.left >= line.left - 1),
          end: holder.scrollWidth <= holder.clientWidth || style.direction === "rtl",
        };
      });
      expect(shown).toEqual({ inside: true, end: true });
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("fragt auch bei Text, den Schriftgröße 0 oder SVG versteckt", async ({ page, context }) => {
    const subject = unique("Ihr Konto");
    const opened = await answerLinks(context);
    try {
      // Seen is only "https://www.rheinbank.example"; the hidden rest makes it evil.example's own.
      const frame = await openMail(
        page,
        subject,
        `<p><a href="https://evil.example/">https://www.rheinbank.example<span style="font-size:0">.evil.example</span></a></p>` +
          `<svg width="320" height="40"><a href="https://evil.example/"><text x="0" y="24">https://www.rheinbank.example</text>` +
          `<text style="display:none">.evil.example</text></a></svg>`,
      );
      for (const link of [
        frame.getByRole("paragraph").getByRole("link"),
        frame.locator("svg text").first(),
      ]) {
        await link.click();
        await expect(dialog(page)).toContainText("Der Linktext zeigt www.rheinbank.example");
        await dialog(page).getByRole("button", { name: "Abbrechen" }).click();
        await expect(dialog(page)).toBeHidden();
      }
      expect(opened).toEqual([]);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("fragt vor einem Link, dessen Label länger ist, als ein Label sein darf", async ({
    page,
    context,
  }) => {
    const subject = unique("Ihr Konto");
    const opened = await answerLinks(context);
    // RFC 1035, 2.3.4: ein Label hat höchstens 63 Zeichen; dieses hat samt „xn--“ eins mehr.
    const host = `xn--${"a".repeat(56)}-70f.de`;
    try {
      const frame = await openMail(
        page,
        subject,
        `<p><a href="https://${host}/">Jetzt bestätigen</a></p>${MAIL}`,
      );
      const link = frame.getByRole("link", { name: "Jetzt bestätigen" });
      await expect(link).toHaveCSS("text-decoration-style", "dashed");
      // Die Links dahinter sind geprüft wie sonst.
      await expect(frame.getByRole("link", { name: "https://a.example" })).toHaveCSS(
        "text-decoration-style",
        "dashed",
      );

      await link.click();
      await expect(dialog(page)).toContainText("wie andere aussehen");
      await expect(dialog(page).getByText(host, { exact: true })).toBeVisible();
      await dialog(page).getByRole("button", { name: "Abbrechen" }).click();
      expect(opened).toEqual([]);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("markiert auch einen Link, der beim Laden zugeklappt ist", async ({ page }) => {
    const subject = unique("Ihr Konto");
    try {
      const frame = await openMail(
        page,
        subject,
        `<details><summary>Details</summary><p><a href="https://b.example/login">https://a.example</a></p></details>`,
      );
      await frame.getByText("Details").click();
      const link = frame.getByRole("link", { name: "https://a.example" });
      await expect(link).toBeVisible();
      await expect(link).toHaveCSS("text-decoration-style", "dashed");
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("zeigt die Markierung auch auf einem Knopf aus inline-block", async ({ page }) => {
    const subject = unique("Ihr Konto");
    try {
      // The usual button of a mail; text-decoration does not reach into an inline-block.
      const frame = await openMail(
        page,
        subject,
        `<p><a href="http://192.0.2.10/"><span style="display:inline-block;padding:8px 16px;background:#1d4ed8;color:#ffffff;font-size:16px">Jetzt anmelden</span></a></p>`,
      );
      const button = frame.getByText("Jetzt anmelden");
      await expect(button).toBeVisible();
      const shot = (await button.screenshot()).toString("base64");
      // Reddish pixels (--danger, #b91c1c, light theme) on the blue button and its white text:
      // the dashed line under the text, blended into the blue where it is thin.
      const red = await page.evaluate(async (png) => {
        const image = new Image();
        image.src = `data:image/png;base64,${png}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext("2d");
        if (!context) return -1;
        context.drawImage(image, 0, 0);
        const { data } = context.getImageData(0, 0, image.width, image.height);
        let count = 0;
        for (let index = 0; index < data.length; index += 4)
          if ((data[index] ?? 0) > (data[index + 2] ?? 0) + 40) count++;
        return count;
      }, shot);
      expect(red).toBeGreaterThan(10);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("zeigt in der Statuszeile das Ende eines langen Hosts auch mit Warnzeichen", async ({
    page,
  }) => {
    const subject = unique("Ihr Konto");
    const longHost =
      "www.rheinbank.example.sicherheit-und-kundenservice-verifizierung.konto-pruefung.example";
    try {
      const frame = await openMail(
        page,
        subject,
        `<p><a href="https://${longHost}/login">https://www.rheinbank.example</a></p>`,
      );
      await page.setViewportSize({ width: 900, height: 800 });
      await frame.getByRole("link", { name: "https://www.rheinbank.example" }).hover();
      const host = page.getByText(longHost, { exact: true });
      await expect(host).toBeVisible();
      const end = await host.evaluate((element) => {
        // The last letter of the host lies within the line's visible box.
        const text = element.firstChild as Text;
        const range = document.createRange();
        range.setStart(text, text.length - 1);
        range.setEnd(text, text.length);
        const letter = range.getBoundingClientRect();
        const line = element.closest("[aria-hidden]") as HTMLElement;
        const box = line.getBoundingClientRect();
        return letter.right <= box.left + line.clientLeft + line.clientWidth + 0.5;
      });
      expect(end).toBe(true);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("verdeckt den fokussierten Link nicht mit der Statuszeile", async ({ page }) => {
    await statusLineAvoidsFocus(page, true);
  });

  test("verdeckt einen kurzen Link mit langem Ziel unter dem Mauszeiger nicht", async ({
    page,
  }) => {
    // Ein Link „hier“ mit langem Ziel (Tracking-Parameter, wie in Newslettern üblich): Die Zeile
    // wird so breit wie die Mail und fand rechts keinen Platz mehr, also blieb sie über dem Link.
    const subject = unique("Ihr Newsletter");
    const path = `newsletter?utm_source=mail&utm_medium=newsletter&id=${"a1b2c3d4".repeat(20)}`;
    try {
      const frame = await openMail(
        page,
        subject,
        `${FILLER}<p>Mehr dazu <a href="https://portal.example/${path}">hier</a></p>${FILLER}`,
      );
      const pane = page.locator("article").filter({ has: page.locator("iframe") });
      const short = frame.getByRole("link", { name: "hier" });
      const at = await short.boundingBox();
      const view = await pane.boundingBox();
      if (!at || !view) throw new Error("not laid out");
      // Den Link in die unterste sichtbare Zeile scrollen.
      await pane.evaluate(
        (element, by) => element.scrollBy(0, by),
        at.y + at.height - (view.y + view.height) + 4,
      );
      const link = await short.boundingBox();
      if (!link) throw new Error("not laid out");
      await page.mouse.move(link.x + link.width / 2, link.y + link.height / 2);
      const line = statusLine(page, "portal.example");
      await expect(line).toBeVisible();
      const shown = await line.boundingBox();
      const now = await short.boundingBox();
      if (!shown || !now) throw new Error("not laid out");
      expect(overlap(shown, now)).toBe(false);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("verdeckt einen kurzen Link rechts mit langem Ziel unter dem Mauszeiger nicht", async ({
    page,
  }) => {
    // Rechts neben dem Link ist kein Platz: Die Zeile kürzt sich links auf den Platz davor.
    const subject = unique("Ihr Newsletter");
    const path = `newsletter?utm_source=mail&utm_medium=newsletter&id=${"a1b2c3d4".repeat(20)}`;
    try {
      const frame = await openMail(
        page,
        subject,
        `${FILLER}<p style="text-align:right">Mehr dazu <a href="https://portal.example/${path}">hier</a></p>${FILLER}`,
      );
      const pane = page.locator("article").filter({ has: page.locator("iframe") });
      const short = frame.getByRole("link", { name: "hier" });
      const at = await short.boundingBox();
      const view = await pane.boundingBox();
      if (!at || !view) throw new Error("not laid out");
      await pane.evaluate(
        (element, by) => element.scrollBy(0, by),
        at.y + at.height - (view.y + view.height) + 4,
      );
      const link = await short.boundingBox();
      if (!link) throw new Error("not laid out");
      await page.mouse.move(link.x + link.width / 2, link.y + link.height / 2);
      const line = statusLine(page, "portal.example");
      await expect(line).toBeVisible();
      const shown = await line.boundingBox();
      if (!shown) throw new Error("not laid out");
      expect(overlap(shown, link)).toBe(false);
      // Links unter der Mail, gekürzt, nicht rechts.
      const mail = await page.locator("iframe[title='Inhalt der Mail']").boundingBox();
      expect(Math.abs(shown.x - (mail?.x ?? 0))).toBeLessThan(1);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("verdeckt einen umbrochenen Link mit dem Ende links in der untersten Zeile nicht", async ({
    page,
  }) => {
    // Der Anfang steht rechts, das Ende links eine Zeile tiefer: Die Hülle des Links reicht über
    // fast die ganze Mail, Platz ist neben oder zwischen den Stücken (#505).
    const subject = unique("Ihre Rechnung");
    const spacer = `<span style="display:inline-block;width:75%"></span>`;
    try {
      const frame = await openMail(
        page,
        subject,
        `${FILLER}<p>${spacer}<a href="https://portal.example/rechnung.pdf"><span>Rechnung</span><br><span>als PDF herunterladen</span></a></p>${FILLER}`,
      );
      const pane = page.locator("article").filter({ has: page.locator("iframe") });
      const start = frame.getByText("Rechnung", { exact: true });
      const end = frame.getByText("als PDF herunterladen");
      const at = await end.boundingBox();
      const view = await pane.boundingBox();
      if (!at || !view) throw new Error("not laid out");
      await pane.evaluate(
        (element, by) => element.scrollBy(0, by),
        at.y + at.height - (view.y + view.height) + 4,
      );
      const first = await start.boundingBox();
      const last = await end.boundingBox();
      if (!first || !last) throw new Error("not laid out");
      // Umbrochen: der Anfang rechts eine Zeile höher, das Ende links.
      expect(first.y).toBeLessThan(last.y);
      expect(first.x).toBeGreaterThan(last.x + last.width);
      await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2);
      const line = statusLine(page, "portal.example");
      await expect(line).toBeVisible();
      const shown = await line.boundingBox();
      if (!shown) throw new Error("not laid out");
      expect(overlap(shown, last)).toBe(false);
      expect(overlap(shown, first)).toBe(false);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("hält bei einem umbrochenen Link ohne Platz das Stück unter dem Mauszeiger frei", async ({
    page,
  }) => {
    // Beide Stücke in der Höhe der Zeile, neben beiden zusammen kein Platz: Sie darf den Anfang
    // verdecken, nicht das Ende unter dem Zeiger (#511).
    const subject = unique("Ihre Rechnung");
    const piece = (width: string, text: string) =>
      `<span style="display:inline-block;width:${width}">${text}</span>`;
    try {
      const frame = await openMail(
        page,
        subject,
        `${FILLER}<p>${piece("20%", "")}<a href="https://portal.example/rechnung.pdf">${piece("72%", "Rechnung")}<br>${piece("18%", "als PDF")}</a></p>${FILLER}`,
      );
      const pane = page.locator("article").filter({ has: page.locator("iframe") });
      const start = frame.getByText("Rechnung", { exact: true });
      const end = frame.getByText("als PDF", { exact: true });
      const at = await end.boundingBox();
      const view = await pane.boundingBox();
      if (!at || !view) throw new Error("not laid out");
      await pane.evaluate(
        (element, by) => element.scrollBy(0, by),
        at.y + at.height - (view.y + view.height) + 4,
      );
      const first = await start.boundingBox();
      const last = await end.boundingBox();
      const mail = await page.locator("iframe[title='Inhalt der Mail']").boundingBox();
      if (!first || !last || !mail) throw new Error("not laid out");
      await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2);
      const line = statusLine(page, "portal.example");
      await expect(line).toBeVisible();
      await expect
        .poll(async () => {
          const shown = await line.boundingBox();
          return shown ? overlap(shown, last) : null;
        })
        .toBe(false);
      // Die Vorbedingung, sonst beweist der Test nichts: beide Stücke in der Höhe der Zeile, weder
      // dazwischen noch rechts vom Anfang ein Drittel der Mail frei.
      const shown = await line.boundingBox();
      if (!shown) throw new Error("not laid out");
      for (const box of [first, last]) {
        expect(box.y).toBeLessThan(shown.y + shown.height);
        expect(box.y + box.height).toBeGreaterThan(shown.y);
      }
      expect(first.x - (last.x + last.width)).toBeLessThan(mail.width / 3);
      expect(mail.x + mail.width - (first.x + first.width)).toBeLessThan(mail.width / 3);
      // Neben dem Ende ausgewichen, über den Anfang hinweg.
      expect(shown.x).toBeGreaterThan(last.x + last.width);
      expect(overlap(shown, first)).toBe(true);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("rückt bei einem Knopf so breit wie die Mail über ihn, auch nach dem Mausrad", async ({
    page,
  }) => {
    // Neben ihm ist auf keiner Seite Platz. Der Text des Knopfs bleibt frei, die Zeile steht knapp
    // darüber und springt nicht an den oberen Rand der Mail (#479).
    const subject = unique("Ihre Rechnung");
    const button = "display:block;padding:12px;background:#1d4ed8;color:#ffffff;text-align:center";
    try {
      const frame = await openMail(
        page,
        subject,
        `${FILLER}<p><a href="https://portal.example/knopf" style="${button}">Rechnung bezahlen</a></p>${FILLER}`,
      );
      const pane = page.locator("article").filter({ has: page.locator("iframe") });
      const wide = frame.getByRole("link", { name: "Rechnung bezahlen" });
      const at = await wide.boundingBox();
      const view = await pane.boundingBox();
      if (!at || !view) throw new Error("not laid out");
      await pane.evaluate(
        (element, by) => element.scrollBy(0, by),
        at.y + at.height - (view.y + view.height) + 4,
      );
      const link = await wide.boundingBox();
      if (!link) throw new Error("not laid out");
      await page.mouse.move(link.x + link.width / 2, link.y + link.height - 6);
      const line = statusLine(page, "portal.example");
      await expect(line).toBeVisible();
      const shown = await line.boundingBox();
      const mail = await page.locator("iframe[title='Inhalt der Mail']").boundingBox();
      if (!shown || !mail) throw new Error("not laid out");
      expect(Math.abs(shown.x - mail.x)).toBeLessThan(1);
      expect(overlap(shown, link)).toBe(false);
      expect(link.y - (shown.y + shown.height)).toBeGreaterThan(0);
      expect(link.y - (shown.y + shown.height)).toBeLessThan(10);

      // Mit dem Rad weiter: Die Zeile verdeckt danach nichts mehr, oder sie ist weg.
      await page.mouse.wheel(0, 200);
      await expect
        .poll(async () => {
          // Ohne Warten gemessen: Die Zeile verschwindet kurz nach dem Scrollen, wenn der Zeiger
          // nicht mehr auf dem Link steht. Ging sie zwischen count() und boundingBox() weg,
          // wartete boundingBox() auf sie bis zum Timeout.
          const after = await line.evaluateAll((lines) =>
            lines.map((element) => element.getBoundingClientRect().toJSON() as Box),
          );
          const now = await wide.boundingBox();
          return !now || after.every((shown) => !overlap(shown, now));
        })
        .toBe(true);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  /**
   * Zeigt auf `#ziel` im Link `html`, das `below` px unter den Rand der Leseansicht reicht, 15 px
   * über diesem Rand: dort, wo die Statuszeile links läge. Bei niedriger Schrift (je nach System)
   * beginnt der Link erst darunter, dann knapp unter seiner Oberkante.
   */
  const pointAtBottom = async (page: Page, subject: string, html: string, below = 4) => {
    const frame = await openMail(page, subject, `${FILLER}${html}${FILLER}`);
    const pane = page.locator("article").filter({ has: page.locator("iframe") });
    const target = frame.locator("#ziel");
    const at = await target.boundingBox();
    const view = await pane.boundingBox();
    if (!at || !view) throw new Error("not laid out");
    const edge = view.y + view.height;
    await pane.evaluate((element, by) => element.scrollBy(0, by), at.y + at.height - edge - below);
    const link = await target.boundingBox();
    const mail = await page.locator("iframe[title='Inhalt der Mail']").boundingBox();
    if (!link || !mail) throw new Error("not laid out");
    const pointer = { x: link.x + 5, y: Math.max(edge - 15, link.y + 1) };
    await page.mouse.move(pointer.x, pointer.y);
    const line = statusLine(page, "portal.example");
    await expect(line).toBeVisible();
    const shown = await line.boundingBox();
    if (!shown) throw new Error("not laid out");
    // Die Vorbedingung, sonst beweist der Test nichts: Links läge die Zeile auf dem Zeiger.
    expect(pointer.x).toBeLessThan(mail.x + shown.width);
    return { shown, link, mail, pointer };
  };

  const picture = (width: string, height: number, style = "") =>
    `<img id="ziel" alt="Aktion" style="width:${width};height:${height}px;${style}" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E%3Crect width='100%25' height='100%25' fill='teal'/%3E%3C/svg%3E">`;
  const linked = (inner: string) => `<p><a href="https://portal.example/aktion">${inner}</a></p>`;

  for (const [name, html] of [
    ["ein Bild", linked(picture("200px", 60))],
    ["größere Schrift", linked(`<span id="ziel" style="font-size:48px">Los</span>`)],
    [
      "ein Knopf aus inline-block",
      linked(`<span id="ziel" style="display:inline-block;padding:20px">Los</span>`),
    ],
    [
      "ein gesetztes Bild",
      `<div style="position:relative;height:90px">${linked(picture("200px", 60, "position:absolute;left:0;top:30px"))}</div>`,
    ],
  ] as const)
    test(`hält die Stelle unter dem Mauszeiger frei, wenn der Link höher ist als seine Zeile: ${name}`, async ({
      page,
    }) => {
      // Das <a> selbst ist nur so hoch wie seine Schrift und liegt hier schon unter dem Rand; in
      // der Höhe der Statuszeile steht nur noch sein Inhalt (#676).
      const subject = unique("Ihre Aktion");
      try {
        const { shown, link } = await pointAtBottom(page, subject, html, 40);
        expect(overlap(shown, link)).toBe(false);
        expect(shown.x).toBeGreaterThan(link.x + link.width);
      } finally {
        await removeMails("jonas", "jonas", [subject]);
      }
    });

  test("weicht unter einem breiten Bild dem schmalen aus, dessen Zeile unter dem Rand liegt", async ({
    page,
  }) => {
    // Newsletter stapeln Bilder bei `line-height:0`: Der Textstreifen des oberen ragt ins untere.
    const subject = unique("Ihre Aktion");
    const html = `<p style="line-height:0"><a href="https://portal.example/aktion">${picture("100%", 100).replace(' id="ziel"', "")}<br>${picture("150px", 100)}</a></p>`;
    try {
      const { shown, link } = await pointAtBottom(page, subject, html, 60);
      expect(overlap(shown, link)).toBe(false);
      expect(shown.x).toBeGreaterThan(link.x + link.width);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("bleibt links unten, wenn neben einem hohen Bild kein Platz ist", async ({ page }) => {
    const subject = unique("Ihre Aktion");
    try {
      const { shown, mail, pointer } = await pointAtBottom(
        page,
        subject,
        linked(picture("100%", 200)),
      );
      expect(Math.abs(shown.x - mail.x)).toBeLessThan(1);
      expect(shown.y + shown.height).toBeGreaterThan(pointer.y);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  for (const [name, hidden] of [
    [
      "abgeschnitten",
      `<span style="display:inline-block;width:20px;height:20px;overflow:hidden"><b style="display:block;width:3000px">x</b></span>`,
    ],
    ["herausgeschoben", `<b style="position:absolute;left:-9999px;width:9999px">x</b>`],
    ["durchsichtig", `<b style="position:absolute;left:0;width:100%;opacity:0">x</b>`],
    ["unsichtbar", `<b style="position:absolute;left:0;width:100%;visibility:hidden">x</b>`],
  ] as const)
    test(`weicht nicht vor Unsichtbarem im Link aus: ${name}`, async ({ page }) => {
      // Zählte es mit, wäre neben dem Link kein Platz und die Zeile rückte über ihn.
      const subject = unique("Ihre Aktion");
      try {
        const { shown, link, pointer } = await pointAtBottom(
          page,
          subject,
          linked(`<span id="ziel">hier</span>${hidden}`),
        );
        expect(shown.x).toBeGreaterThan(link.x + link.width);
        expect(shown.y + shown.height).toBeGreaterThan(pointer.y);
      } finally {
        await removeMails("jonas", "jonas", [subject]);
      }
    });

  test("zeigt das Ziel auch bei einem Link aus Tausenden Teilen ohne Hängen", async ({ page }) => {
    // Vier Teile, die alle über 5000 Zeilen reichen: Jeder mit jeder verglichen hing die Seite.
    const subject = unique("Ihre Aktion");
    const lines = "<br><b>w</b>".repeat(5000);
    try {
      const { shown, link, pointer } = await pointAtBottom(
        page,
        subject,
        linked(`<b><i><u><span id="ziel">Los</span>${lines}</u></i></b>`),
      );
      // Verglichen dauerte jede Bewegung Sekunden, gemessen nur, was zu sehen ist, Millisekunden.
      const before = Date.now();
      await page.mouse.move(pointer.x + 2, pointer.y);
      expect(Date.now() - before).toBeLessThan(1500);
      const view = page.viewportSize();
      if (!view) throw new Error("no viewport");
      expect(overlap(shown, link)).toBe(false);
      expect(shown.x).toBeGreaterThanOrEqual(0);
      expect(shown.y).toBeGreaterThanOrEqual(0);
      expect(shown.x + shown.width).toBeLessThanOrEqual(view.width);
      expect(shown.y + shown.height).toBeLessThanOrEqual(view.height);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("misst die Statuszeile nach dem Scrollen neu", async ({ page }) => {
    // Der fokussierte Link wandert beim Scrollen in die unterste Zeile; die Zeile weicht dann aus.
    const subject = unique("Ihre Unterlagen");
    try {
      const frame = await openMail(
        page,
        subject,
        `${FILLER}<p><a href="https://portal.example/anfang">Anfang</a> <a href="https://portal.example/hier">hier</a></p>${FILLER}`,
      );
      const pane = page.locator("article").filter({ has: page.locator("iframe") });
      const link = frame.getByRole("link", { name: "hier" });
      // Fokus aus dem Code steht in der Mitte der Ansicht; Tab macht ihn sichtbar.
      await frame.getByRole("link", { name: "Anfang" }).focus();
      await page.keyboard.press("Tab");
      await expect(link).toBeFocused();
      const line = page.getByText("https://portal.example/hier", { exact: true });
      await expect(line).toBeVisible();

      const at = await link.boundingBox();
      const view = await pane.boundingBox();
      if (!at || !view) throw new Error("not laid out");
      // Zurückscrollen, bis der Link in der untersten sichtbaren Zeile steht.
      await pane.evaluate(
        (element, by) => element.scrollBy(0, by),
        at.y + at.height - (view.y + view.height) + 4,
      );
      await expect
        .poll(async () => {
          const shown = await line.boundingBox();
          const now = await link.boundingBox();
          return shown && now ? overlap(shown, now) : null;
        })
        .toBe(false);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("misst die Statuszeile neu, wenn das Mausrad den Link unter dem Zeiger verschiebt", async ({
    page,
  }) => {
    // Der Zeiger bleibt auf dem hohen Link: Es kommt kein pointerover, nur `scroll` (#479).
    const subject = unique("Ihre Unterlagen");
    try {
      const frame = await openMail(
        page,
        subject,
        `${FILLER}<p><a href="https://portal.example/hoch" style="display:block;width:40%;height:200px">Hoher Link</a></p>${FILLER}`,
      );
      const pane = page.locator("article").filter({ has: page.locator("iframe") });
      const tall = frame.getByRole("link", { name: "Hoher Link" });
      const at = await tall.boundingBox();
      const view = await pane.boundingBox();
      if (!at || !view) throw new Error("not laid out");
      // Die Unterkante des Links 80 px über dem Rand der Leseansicht: Die Zeile steht links.
      await pane.evaluate(
        (element, by) => element.scrollBy(0, by),
        at.y + at.height - (view.y + view.height) + 80,
      );
      const link = await tall.boundingBox();
      if (!link) throw new Error("not laid out");
      await page.mouse.move(link.x + link.width / 2, link.y + link.height - 60);
      const line = page.getByText("https://portal.example/hoch", { exact: true });
      await expect(line).toBeVisible();
      const before = await line.boundingBox();
      if (!before) throw new Error("not laid out");
      expect(overlap(before, link)).toBe(false);

      // Das Rad schiebt den Link 70 px tiefer in die unterste Zeile; der Zeiger bleibt auf ihm.
      await page.mouse.wheel(0, -70);
      await expect
        .poll(async () => (await tall.boundingBox())?.y ?? 0)
        .toBeGreaterThan(link.y + 60);
      await expect
        .poll(async () => {
          const shown = await line.boundingBox();
          const now = await tall.boundingBox();
          return shown && now ? overlap(shown, now) : null;
        })
        .toBe(false);
      // Nach rechts ausgewichen, nicht verschwunden.
      const after = await line.boundingBox();
      const now = await tall.boundingBox();
      if (!after || !now) throw new Error("not laid out");
      expect(after.x).toBeGreaterThan(now.x + now.width);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("verdeckt den fokussierten Link auch am Handy mit Tastatur nicht @phone", async ({
    page,
  }) => {
    await statusLineAvoidsFocus(page, false);
  });

  test("lässt die Mail beim Weiterleiten unverändert", async ({ page }) => {
    const subject = unique("Kontoauszug");
    try {
      const frame = await openMail(page, subject);
      await frame.getByRole("link", { name: "https://a.example" }).hover();
      await page.getByRole("link", { name: "Weiterleiten" }).first().click();
      const quoted = page
        .getByRole("textbox", { name: "Ihre Nachricht …" })
        .locator('a[href="https://b.example/login"]');
      await expect(quoted).toHaveText("https://a.example");
      await expect(quoted).not.toHaveAttribute("data-kontext-warning");
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("öffnet mit Rechtsklick und Tastatur das eigene Menü des Links", async ({
    page,
    context,
  }) => {
    const subject = unique("Ihr Konto");
    const opened = await answerLinks(context);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    try {
      const frame = await openMail(page, subject);
      const spoofed = frame.getByRole("link", { name: "https://a.example" });
      const menu = page.getByRole("menu", { name: "Verdächtiger Link zu b.example" });

      // The real domain on top, then the two entries; at the pointer, though the link is in a frame.
      await spoofed.click({ button: "right", position: { x: 5, y: 5 } });
      await expect(menu).toBeVisible();
      const link = await spoofed.boundingBox();
      const atPointer = await menu.boundingBox();
      expect(Math.abs((atPointer?.x ?? 0) - ((link?.x ?? 0) + 5))).toBeLessThan(8);
      expect(Math.abs((atPointer?.y ?? 0) - ((link?.y ?? 0) + 5))).toBeLessThan(8);
      await expect(menu.getByText("b.example", { exact: true })).toBeVisible();
      await expect(menu.getByRole("menuitem")).toHaveText(["Link öffnen", "Link kopieren"]);

      // "Link öffnen" asks first, as a click does.
      await menu.getByRole("menuitem", { name: "Link öffnen" }).click();
      await expect(menu).toBeHidden();
      await expect(dialog(page)).toContainText("Der Linktext zeigt a.example");
      await dialog(page).getByRole("button", { name: "Abbrechen" }).click();
      expect(opened).toEqual([]);

      // "Link kopieren" copies the real target, not the text.
      await spoofed.click({ button: "right" });
      await menu.getByRole("menuitem", { name: "Link kopieren" }).click();
      await expect(page.getByText("Link kopiert")).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        "https://b.example/login",
      );

      // Shift+F10 on the focused link: the first entry has the focus, Escape gives it back.
      await spoofed.focus();
      await page.keyboard.press("Shift+F10");
      await expect(menu.getByRole("menuitem").first()).toBeFocused();
      // Below the link's bottom left corner.
      const below = await menu.boundingBox();
      expect(Math.abs((below?.x ?? 0) - (link?.x ?? 0))).toBeLessThan(8);
      expect(Math.abs((below?.y ?? 0) - ((link?.y ?? 0) + (link?.height ?? 0)))).toBeLessThan(8);
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      await expect(spoofed).toBeFocused();

      // A click into the mail closes the menu.
      await spoofed.click({ button: "right" });
      await expect(menu).toBeVisible();
      await frame
        .getByRole("paragraph")
        .first()
        .click({ position: { x: 300, y: 5 } });
      await expect(menu).toBeHidden();
      // So does a change of the window, which would leave it beside another text.
      await spoofed.click({ button: "right" });
      await expect(menu).toBeVisible();
      await page.setViewportSize({ width: 1100, height: 760 });
      await expect(menu).toBeHidden();
      expect(opened).toEqual([]);

      // An ordinary link has the same menu and opens at once.
      const ordinary = frame.getByRole("link", { name: "Rechnung ansehen" });
      await ordinary.click({ button: "right" });
      const popup = context.waitForEvent("page");
      await page
        .getByRole("menu", { name: "Link zu portal.example" })
        .getByRole("menuitem", { name: "Link öffnen" })
        .click();
      await expect(await popup).toHaveURL("https://portal.example/rechnung");
      await expect(dialog(page)).toBeHidden();
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("lässt am Handy kein Systemmenü an einem täuschenden Link zu @phone", async ({
    page,
    context,
  }) => {
    // Sein „In neuem Tab öffnen“ (Android-Chrome, Windows mit Touch) ginge an der Rückfrage
    // vorbei. Headless-Chromium macht aus einem langen Druck kein `contextmenu` (weder
    // Input.dispatchTouchEvent noch synthesizeTapGesture); das Ereignis kommt daher so, wie
    // Chromium es nach dem Druck schickt: ein Finger drückt, dann `contextmenu` als PointerEvent
    // des Fingers. Safari auf dem iPad schickt es als MouseEvent ohne Finger.
    const subject = unique("Ihr Paket");
    const opened = await answerLinks(context);
    try {
      const frame = await openMail(page, subject);
      const pressBlocksSystemMenu = (link: Locator, safari: boolean) =>
        link.evaluate((element, safari) => {
          const view = element.ownerDocument.defaultView as Window & typeof globalThis;
          const { left, top } = element.getBoundingClientRect();
          const at = { bubbles: true, cancelable: true, clientX: left + 4, clientY: top + 4 };
          element.dispatchEvent(
            new view.PointerEvent("pointerdown", { ...at, pointerType: "touch" }),
          );
          const menu = safari
            ? new view.MouseEvent("contextmenu", { ...at, button: 2 })
            : new view.PointerEvent("contextmenu", { ...at, pointerType: "touch" });
          element.dispatchEvent(menu);
          return menu.defaultPrevented;
        }, safari);
      const spoofed = frame.getByRole("link", { name: "https://a.example" });
      const ordinary = frame.getByRole("link", { name: "Rechnung ansehen" });

      for (const safari of [false, true]) {
        // Verdächtig: kein Systemmenü und auch keins von Kontext.
        expect(await pressBlocksSystemMenu(spoofed, safari)).toBe(true);
        // Ein gewöhnlicher Link behält das Systemmenü.
        expect(await pressBlocksSystemMenu(ordinary, safari)).toBe(false);
      }
      await expect(page.getByRole("menu")).toHaveCount(0);

      // Tippen fragt weiter.
      await spoofed.tap();
      await expect(dialog(page)).toContainText("Der Linktext zeigt a.example");
      await dialog(page).getByRole("button", { name: "Abbrechen" }).tap();
      expect(opened).toEqual([]);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("fragt am Handy beim Tippen auf einen täuschenden Link @phone", async ({
    page,
    context,
  }) => {
    const subject = unique("Ihr Paket");
    const opened = await answerLinks(context);
    try {
      const frame = await openMail(page, subject);
      const spoofed = frame.getByRole("link", { name: "https://a.example" });

      await spoofed.tap();
      await expect(dialog(page)).toContainText("Der Linktext zeigt a.example");
      await dialog(page).getByRole("button", { name: "Abbrechen" }).tap();
      await expect(dialog(page)).toBeHidden();
      // A finger has no hover: no status line stays behind.
      await expect(page.getByText("https://b.example/login", { exact: true })).toBeHidden();
      expect(opened).toEqual([]);

      await spoofed.tap();
      const popup = context.waitForEvent("page");
      await dialog(page).getByRole("button", { name: "Trotzdem öffnen" }).tap();
      await expect(await popup).toHaveURL("https://b.example/login");
      await page.bringToFront();

      const ordinary = context.waitForEvent("page");
      await frame.getByRole("link", { name: "Rechnung ansehen" }).tap();
      await expect(await ordinary).toHaveURL("https://portal.example/rechnung");
      await expect(dialog(page)).toBeHidden();
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });
});
