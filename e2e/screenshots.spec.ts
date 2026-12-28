import { expect, test } from "@playwright/test";
import { DEV_PASSWORD } from "../dev/config";
import { berlinDay } from "./berlin";
import { deliverReport } from "./delivery-report";
import { fillDemo } from "./demo-data";
import {
  addAttendees,
  addBirthday,
  addMail,
  address,
  addSnippet,
  choose,
  discardWritten,
  externalHintOn,
  formatWith,
  jmapAs,
  login,
  personalAccountId,
  removeMails,
  removeSnippet,
  revokeDeputy,
} from "./helpers";
import { calendarOnTheWeb } from "./ics-server";
import { deliverInvitation } from "./invitation-mail";
import { pairBox } from "./paired-box";
import { giveKey } from "./pgp-key";
import { buildingSitePng } from "./picture";
import { printed, recordPrints } from "./printed";
import { deliverRiskyMail, RISKY_EXE } from "./risky-mail";
import { desktopContext, mailShown, phoneContext, shot } from "./screenshot-tools";
import { seedDay } from "./seed-day";
import { openMailbox } from "./sidebar";
import { ui, uiMatch } from "./ui-text";

/**
 * The pictures in the README and the docs, with the German test data: of the English app, and for
 * the German pages of the website once more of the German one. Run with `bun run screenshots`; the
 * phone pictures of the start page are in start-page-screenshots.spec.ts.
 */

test.describe("Screenshots @screenshots", () => {
  test("Desktop", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page
      .getByRole("list", { name: ui("mail_inbox") })
      .getByText("Angebot Wartungsvertrag 2027")
      .click();
    await mailShown(page);
    await shot(page, "mail", "wide");

    await page.getByRole("link", { name: uiMatch("mail_reply_to", { name: "Petra" }) }).click();
    await expect(page.getByLabel(ui("mail_subject"), { exact: true })).toHaveValue(/Re:/);
    await shot(page, "compose");

    await openMailbox(page, "info");
    await page
      .getByRole("list", { name: ui("mail_inbox") })
      .getByText("Anfrage Wärmepumpe Neubau")
      .click();
    await mailShown(page);
    await shot(page, "shared-mailbox");

    const seeded = await seedDay();
    await page.goto(`/calendar?date=${seeded}`);
    await expect(
      page.locator(`[data-day="${seeded}"]`).getByText("Baubesprechung Hoffmann"),
    ).toBeVisible();
    await shot(page, "calendar");

    await page.goto("/contacts");
    await page.getByRole("link", { name: /Markus Hoffmann/ }).click();
    await expect(page.getByText("Re: Badsanierung Obergeschoss")).toBeVisible();
    await shot(page, "contacts");
  });

  test("Dunkel", async ({ browser }) => {
    const context = await desktopContext(browser, { colorScheme: "dark" });
    const page = await context.newPage();
    await login(page);
    await page
      .getByRole("list", { name: ui("mail_inbox") })
      .getByText("Angebot Wartungsvertrag 2027")
      .click();
    await mailShown(page);
    await shot(page, "mail-dark");
    const seeded = await seedDay();
    await page.goto(`/calendar?date=${seeded}`);
    await expect(
      page.locator(`[data-day="${seeded}"]`).getByText("Baubesprechung Hoffmann"),
    ).toBeVisible();
    await shot(page, "calendar-dark");
    await context.close();
  });

  test("Einladung in der Mail", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await deliverInvitation(address("jonas"), {
      uid: crypto.randomUUID(),
      title: "Abstimmung Elektroplanung Neubau",
    });
    await page.reload();
    await page
      .getByRole("list", { name: ui("mail_inbox") })
      .getByText("Einladung: Abstimmung Elektroplanung Neubau")
      .first()
      .click();
    await expect(page.getByRole("region", { name: ui("mail_invitation") })).toContainText(
      ui("mail_invitation_open_answer"),
    );
    await shot(page, "mail-invitation");
  });

  test("Angaben für die Signatur", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page.goto("/settings?section=profile");
    const card = page.getByRole("region", { name: ui("settings_signature_details") });
    await card.getByLabel(ui("settings_signature_position")).fill("Geschäftsführer");
    await card.getByLabel(ui("settings_signature_department")).fill("Kundendienst");
    await card.getByLabel(ui("settings_signature_phone")).fill("07223 4711-10");
    await card.getByLabel(ui("settings_signature_mobile")).fill("0170 1234567");
    await card.scrollIntoViewIfNeeded();
    await shot(page, "signature-details");
  });

  test("Vertretung", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    try {
      await login(page, "sandra");
      await page.goto("/settings?section=deputy");
      await choose(page.getByLabel(ui("deputy_colleague")), "Max Becker");
      await choose(page.getByLabel(ui("deputy_level"), { exact: true }), ui("sharing_edit"));
      await page.getByRole("button", { name: ui("deputy_grant"), exact: true }).click();
      await expect(
        page.getByRole("list", { name: ui("deputy_list_title") }).getByText("Max Becker"),
      ).toBeVisible();
      // The toast would cover the list.
      await expect(page.getByRole("status")).toHaveCount(0, { timeout: 10_000 });
      await shot(page, "deputy");
    } finally {
      await revokeDeputy("sandra", "max");
    }
  });

  test("App-Passwörter für CalDAV", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    const make = async (name: string) => {
      const response = await page.request.post("/api/app-passwords", {
        data: { name, password: DEV_PASSWORD },
      });
      return ((await response.json()) as { password: string }).password;
    };
    try {
      // One in use (Thunderbird synced), one not yet; a third is made in the form and shown once.
      const office = await make("Thunderbird Büro");
      await make("iPhone Jonas");
      await page.request.fetch("/dav/tasks/", {
        method: "PROPFIND",
        headers: {
          authorization: `Basic ${Buffer.from(`${address("jonas")}:${office}`).toString("base64")}`,
          depth: "1",
        },
      });
      await page.goto("/settings?section=sync");
      const card = page.getByRole("region", { name: ui("app_passwords_title") });
      await card.getByLabel(ui("app_passwords_name")).fill("Android Werkstatt");
      await card.getByLabel(ui("agents_password")).fill(DEV_PASSWORD);
      await card.getByRole("button", { name: ui("app_passwords_create") }).click();
      await expect(card.getByTestId("app-password")).toBeVisible();
      await expect(
        card.getByRole("listitem").filter({ hasText: "Thunderbird Büro" }),
      ).toContainText(uiMatch("agents_used"));
      await card.scrollIntoViewIfNeeded();
      await shot(page, "app-passwords");
    } finally {
      const listed = (await (await page.request.get("/api/app-passwords")).json()) as {
        appPasswords: { id: string }[];
      };
      for (const { id } of listed.appPasswords)
        await page.request.delete(`/api/app-passwords/${id}`);
    }
  });

  test(".eml-Dateien importieren", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const accountId = await personalAccountId("jonas");
    const client = jmapAs("jonas");
    const made = await client.call<{ created: Record<string, { id: string }> }>("Mailbox/set", {
      accountId,
      create: { f: { name: "Altablage 2024", parentId: null } },
    });
    const folderId = made.created.f!.id;
    const mail = (subject: string, date: string) => ({
      name: `${subject}.eml`,
      mimeType: "message/rfc822",
      buffer: Buffer.from(
        [
          "From: Petra Keller <petra@keller-elektro.test>",
          `To: ${address("jonas")}`,
          `Subject: ${subject}`,
          `Date: ${date}`,
          "Content-Type: text/plain; charset=utf-8",
          "",
          "Das Angebot im Anhang, wie besprochen.",
          "",
        ].join("\r\n"),
      ),
    });
    try {
      await login(page);
      await page.goto(`/mail/${accountId}/${folderId}`);
      await page
        .locator(`input[type="file"][aria-label="${ui("mail_import_eml")}"]`)
        .setInputFiles([
          mail("Angebot Wärmepumpe Haus Krämer", "Tue, 4 Mar 2025 09:15:00 +0100"),
          mail("Nachtrag Elektroarbeiten Bauabschnitt 2", "Fri, 14 Feb 2025 16:40:00 +0100"),
          mail("Abnahmeprotokoll Heizungsanlage", "Mon, 20 Jan 2025 11:05:00 +0100"),
          {
            name: "Rechnung Dezember.msg",
            mimeType: "application/vnd.ms-outlook",
            buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0]),
          },
        ]);
      await expect(page.getByText(ui("mail_import_done", { count: 3 }))).toBeVisible();
      await expect(
        page.getByRole("list", { name: "Altablage 2024" }).getByText("Abnahmeprotokoll"),
      ).toBeVisible();
      await shot(page, "eml-import");
    } finally {
      await client.call("Mailbox/set", {
        accountId,
        destroy: [folderId],
        onDestroyRemoveEmails: true,
      });
    }
  });

  test("Papierkorb leeren", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // Something in the Papierkorb: a mail of its own, so the other pictures keep the seed's.
    await addMail("jonas", "jonas", "Newsletter: Frühjahrsaktion Solarthermie", {
      name: "Großhandel Richter",
      email: "newsletter@richter-sanitaer.test",
    });
    await login(page);
    await page
      .getByRole("list", { name: ui("mail_inbox") })
      .getByText("Newsletter: Frühjahrsaktion Solarthermie")
      .click();
    await page
      .getByRole("button", { name: ui("mail_delete"), exact: true })
      .first()
      .click();
    await page.getByRole("link", { name: ui("mail_trash") }).click();
    await page.getByRole("button", { name: ui("mail_empty_trash") }).click();
    await expect(page.getByRole("dialog", { name: `${ui("mail_empty_trash")}?` })).toBeVisible();
    await shot(page, "empty-trash");
  });

  test("Mailliste sortieren", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page
      .getByRole("list", { name: ui("mail_inbox") })
      .getByText("Angebot Wartungsvertrag 2027")
      .click();
    await mailShown(page);
    const unread = ui("mail_sort_unread");
    await page
      .getByRole("button", { name: new RegExp(`^${uiMatch("mail_sort_label").source}`) })
      .click();
    await page.getByRole("menuitemradio", { name: unread }).click();
    await page.getByRole("button", { name: ui("mail_sort_label", { order: unread }) }).click();
    await expect(page.getByRole("menuitemradio", { name: unread })).toBeChecked();
    await shot(page, "mail-sort");
  });

  test("Einführung", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, "jonas", { tour: true });
    const tour = page.getByRole("dialog").filter({ hasText: uiMatch("tour_step") });
    for (let step = 1; step < 5; step++)
      await tour.getByRole("button", { name: ui("tour_next") }).click();
    await expect(tour.getByRole("heading", { name: ui("tour_calendar_title") })).toBeVisible();
    await shot(page, "tour");
  });

  test("Bild in der Mail", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page
      .getByRole("link", { name: ui("mail_compose") })
      .first()
      .click();
    await page
      .getByRole("combobox", { name: ui("mail_to"), exact: true })
      .fill("m.hoffmann@schreinerei-hoffmann.test");
    await page.keyboard.press("Enter");
    await page
      .getByLabel(ui("mail_subject"), { exact: true })
      .fill("Baustelle Rheinstraße – Stand heute");
    const body = page.getByRole("textbox", { name: ui("mail_body_placeholder") });
    await body.click();
    await page.keyboard.type("Hallo Herr Hoffmann,");
    await page.keyboard.press("Enter");
    await page.keyboard.type("so sieht der Rohbau heute aus:");
    await page.keyboard.press("Enter");
    await page.locator('input[type="file"][accept^="image/png"]').setInputFiles({
      name: "rohbau.png",
      mimeType: "image/png",
      buffer: buildingSitePng(),
    });
    const image = body.locator('img[alt="rohbau.png"]');
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(480);
    // Selected, so its corners for resizing show.
    await image.click();
    await page.mouse.move(1, 1);
    await shot(page, "compose-image");
  });

  test("Anhang vergessen", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page
      .getByRole("link", { name: ui("mail_compose") })
      .first()
      .click();
    await page.getByRole("combobox", { name: ui("mail_to"), exact: true }).fill("petra");
    await page.getByRole("option", { name: /Petra Keller/ }).click();
    await page.getByLabel(ui("mail_subject"), { exact: true }).fill("Angebot Wartungsvertrag 2027");
    await page
      .getByRole("textbox", { name: ui("mail_body_placeholder") })
      .fill("Hallo Frau Keller, anbei unser Angebot für den Wartungsvertrag.");
    await page.getByRole("button", { name: ui("mail_send"), exact: true }).click();
    await expect(page.getByRole("dialog", { name: ui("mail_attachment_forgotten") })).toBeVisible();
    await shot(page, "forgotten-attachment");
  });

  test("Als Anhang weiterleiten", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    const original = "Angebot Wartungsvertrag 2027";
    await page
      .getByRole("list", { name: ui("mail_inbox") })
      .getByText(original)
      .click();
    await page.getByRole("button", { name: ui("mail_more") }).click();
    await page.getByRole("menuitem", { name: ui("mail_forward_eml") }).click();
    await page
      .getByRole("combobox", { name: ui("mail_to"), exact: true })
      .fill("kanzlei@steuerberatung-mueller.test");
    await page.keyboard.press("Enter");
    await page
      .getByRole("textbox", { name: ui("mail_body_placeholder") })
      .fill("Hallo, anbei das Angebot als Mail für die Unterlagen.");
    await expect(page.getByText(`${original}.eml`)).toBeVisible();
    await shot(page, "forward-eml");
  });

  test("Textbaustein mit eigenen Feldern", async ({ page }) => {
    const title = "Auftragsbestätigung";
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await removeSnippet(page, title);
    await addSnippet(
      page,
      title,
      "Guten Tag {Name},\n\nvielen Dank für Ihren Auftrag {Auftragsnummer} vom {Datum}. Unser Monteur kommt am {Termin} zu Ihnen.\n\nViele Grüße\n{Absender}",
    );
    try {
      await page.goto("/mail");
      await page
        .getByRole("link", { name: ui("mail_compose") })
        .first()
        .click();
      await page.getByRole("combobox", { name: ui("mail_to"), exact: true }).fill("petra");
      await page.getByRole("option", { name: /Petra Keller/ }).click();
      await page
        .getByLabel(ui("mail_subject"), { exact: true })
        .fill("Ihr Auftrag bei Weber Haustechnik");
      await page.getByRole("button", { name: ui("snippets_insert") }).click();
      await page.getByRole("menuitem", { name: title }).click();
      const dialog = page.getByRole("dialog", { name: ui("snippets_fields_title") });
      await dialog.getByLabel("Auftragsnummer").fill("A-2027-0815");
      await dialog.getByLabel("Termin").fill("Dienstag, 8 Uhr");
      await shot(page, "snippet-fields");
    } finally {
      await removeSnippet(page, title);
    }
  });

  test("Pflichtangaben unter der Mail", async ({ page }) => {
    // Answered for this page only: set at the server, other tests' mails would carry them.
    await page.route("**/api/company/legal-footer", (route) =>
      route.request().method() === "GET"
        ? route.fulfill({
            json: {
              text: "Weber Haustechnik GmbH · Sitz: Bühl (Baden) · Amtsgericht Mannheim HRB 712345\nGeschäftsführer: Jonas Weber · USt-IdNr. DE 287 654 321",
            },
          })
        : route.fallback(),
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page
      .getByRole("link", { name: ui("mail_compose") })
      .first()
      .click();
    await page.getByRole("combobox", { name: ui("mail_to"), exact: true }).fill("petra");
    await page.getByRole("option", { name: /Petra Keller/ }).click();
    await page.getByLabel(ui("mail_subject"), { exact: true }).fill("Termin Heizungswartung");
    await page
      .getByRole("textbox", { name: ui("mail_body_placeholder") })
      .fill(
        "Hallo Frau Keller,\nwir kommen am Dienstag gegen 9 Uhr zur Wartung Ihrer Heizung.\nViele Grüße\nJonas Weber",
      );
    await expect(page.getByRole("region", { name: ui("mail_legal_footer") })).toBeVisible();
    await shot(page, "legal-footer");
    // No draft left behind.
    await discardWritten(page);
  });

  test("Antwort an", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page
      .getByRole("link", { name: ui("mail_compose") })
      .first()
      .click();
    await page.getByRole("combobox", { name: ui("mail_to"), exact: true }).fill("petra");
    await page.getByRole("option", { name: /Petra Keller/ }).click();
    const replyTo = ui("mail_reply_to_field");
    await page.getByRole("button", { name: replyTo, exact: true }).click();
    await page.getByRole("combobox", { name: replyTo, exact: true }).fill(address("info"));
    await page.keyboard.press("Enter");
    await page.getByLabel(ui("mail_subject"), { exact: true }).fill("Angebot Wartungsvertrag 2027");
    await page
      .getByRole("textbox", { name: ui("mail_body_placeholder") })
      .fill(
        "Hallo Frau Keller,\nIhre Antwort geht direkt an unser Büro, dort ist immer jemand erreichbar.\nViele Grüße\nJonas Weber",
      );
    await shot(page, "reply-to");
    // No draft left behind.
    await discardWritten(page);
  });

  test("Ähnliche Domain", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await openMailbox(page, "rechnung");
    await page
      .getByRole("list", { name: ui("mail_inbox") })
      .getByText("Neue Bankverbindung ab Dezember")
      .click();
    await mailShown(page);
    await expect(page.getByRole("alert")).toBeVisible();
    await shot(page, "lookalike-domain");
  });

  test("Kollegenname von fremder Adresse", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, "anna");
    await page
      .getByRole("list", { name: ui("mail_inbox") })
      .getByText("Eilt: Überweisung heute noch")
      .click();
    await mailShown(page);
    await expect(page.getByRole("alert")).toBeVisible();
    await shot(page, "colleague-name");
  });

  // Switched on for this page only (externalHintOn): the setting at the server stays as it is.
  test("Hinweis Extern", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await externalHintOn(page, { partners: ["braun-steuer.test"] });
    await login(page);
    await page
      .getByRole("list", { name: ui("mail_inbox") })
      .getByText("Angebot Wartungsvertrag 2027")
      .click();
    await mailShown(page);
    await page.getByRole("link", { name: uiMatch("mail_reply_to", { name: "Petra" }) }).click();
    const body = page.getByRole("textbox", { name: ui("mail_body_placeholder") });
    // The quote comes a moment later and would replace what was typed before it.
    await expect(body).toContainText("Halle 2");
    await body.fill("Hallo Frau Keller, Halle 2 nehmen wir mit auf. Viele Grüße, Jonas Weber");
    await page.getByRole("button", { name: ui("mail_send"), exact: true }).click();
    await expect(page.getByRole("dialog", { name: ui("mail_external_ask") })).toBeVisible();
    await shot(page, "external-hint");
  });

  // Switched on for this page only, like above: while writing, before anything is sent.
  test("Empfänger Extern", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await externalHintOn(page, { partners: ["braun-steuer.test"] });
    await login(page);
    await page
      .getByRole("link", { name: ui("mail_compose") })
      .first()
      .click();
    const to = page.getByRole("combobox", { name: ui("mail_to") });
    for (const [typed, picked] of [
      ["Anna", /Anna Weber/],
      ["Keller", /Petra Keller/],
    ] as const) {
      await to.fill(typed);
      await page.getByRole("option", { name: picked }).first().click();
    }
    await to.fill("Ma");
    await expect(page.getByRole("listbox")).toBeVisible();
    await shot(page, "external-recipients");
    // No draft left behind.
    await discardWritten(page);
  });

  test("Täuschender Link", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const subject = "Ihr Konto wurde eingeschränkt";
    await addMail(
      "jonas",
      "jonas",
      subject,
      { name: "Rheinbank Kundenservice", email: "service@rheinbank-kunden.example" },
      [
        "<p>Sehr geehrter Kunde,</p>",
        "<p>wegen ungewöhnlicher Anmeldungen haben wir Ihr Konto eingeschränkt. Bitte bestätigen",
        " Sie Ihre Daten innerhalb von 24 Stunden unter",
        ' <a href="https://konto-pruefung.example/login">https://www.rheinbank.example</a>.</p>',
        "<p>Viele Grüße<br>Ihr Kundenservice</p>",
      ].join(""),
    );
    try {
      await login(page);
      await page
        .getByRole("list", { name: ui("mail_inbox") })
        .getByText(subject)
        .click();
      await mailShown(page);
      await page
        .frameLocator("iframe")
        .getByRole("link", { name: "https://www.rheinbank.example" })
        .click();
      await expect(page.getByRole("dialog", { name: ui("mail_link_open") })).toBeVisible();
      await shot(page, "link-warning");
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("Riskanter Anhang", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const subject = "Rechnung 2026-1187";
    await deliverRiskyMail("jonas", subject);
    try {
      await login(page);
      await page
        .getByRole("list", { name: ui("mail_inbox") })
        .getByText(subject)
        .click();
      const attachments = page.getByRole("list", { name: ui("mail_attachments") });
      await expect(attachments).toContainText(ui("mail_risky_disguised"));
      await shot(page, "risky-attachment");
      await attachments
        .getByRole("button", { name: ui("mail_download", { name: RISKY_EXE }) })
        .click();
      await expect(page.getByRole("dialog", { name: ui("mail_risky_ask") })).toBeVisible();
      await shot(page, "risky-attachment-ask");
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("Abmelden nach Inaktivität", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // Set for this page only, and its clock runs the 15 minutes at once (e2e/idle-logout.spec.ts).
    await page.route("**/api/company/idle-logout", (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ json: { minutes: 15 } })
        : route.fallback(),
    );
    await page.clock.install();
    const read = page.waitForResponse("**/api/company/idle-logout");
    await login(page);
    await read;
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 200)));
    await page.clock.fastForward("14:15");
    const question = page.getByRole("dialog", { name: ui("idle_title") });
    await expect(question).toBeVisible();
    await shot(page, "idle-logout");
    // Kept signed in: the worker's next test reuses this session.
    await question.getByRole("button", { name: ui("idle_stay") }).click();
  });

  test("Erinnerung je Kalender", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page.goto("/calendar");
    await page
      .getByRole("button", { name: ui("calendar_manage") })
      .first()
      .click();
    await page
      .getByRole("dialog", { name: ui("calendar_manage") })
      .getByRole("button", { name: `${ui("calendar_default_reminder")}: ${ui("calendar_mine")}` })
      .click();
    const defaults = page.getByRole("dialog", {
      name: ui("calendar_default_reminder_title", { name: ui("calendar_mine") }),
    });
    await choose(
      defaults.getByLabel(ui("calendar_default_reminder_timed")),
      ui("calendar_reminder_minutes", { count: 30 }),
    );
    await choose(
      defaults.getByLabel(ui("calendar_default_reminder_all_day")),
      ui("calendar_reminder_day"),
    );
    await choose(
      defaults.getByLabel(ui("calendar_reminder_how")).last(),
      ui("calendar_reminder_email"),
    );
    await page.mouse.move(1, 1);
    await shot(page, "calendar-default-reminder");
  });

  test("Geburtstage im Kalender", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const month = berlinDay().slice(0, 7);
    const people: [string, string, string, number?][] = [
      ["Helga", "Brandt", "04", 61],
      ["Jens", "Krüger", "12"],
      ["Lea", "Hofmann", "19", 29],
      ["Uwe", "Schmid", "26", 45],
    ];
    const birthdays = await Promise.all(
      people.map(([given, surname, day, age]) =>
        addBirthday(given, `${month}-${day}`, age, surname),
      ),
    );
    try {
      await login(page);
      await page.goto(`/calendar?view=month&date=${berlinDay()}`);
      await expect(page.getByRole("link", { name: "Helga Brandt (61)" })).toBeVisible();
      await expect(
        page.getByRole("checkbox", {
          name: ui("calendar_show", { name: ui("calendar_birthdays") }),
        }),
      ).toBeChecked();
      await shot(page, "birthdays");
    } finally {
      await Promise.all(birthdays.map((birthday) => birthday.remove()));
    }
  });

  test("winmail.dat ausgepackt", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page.getByRole("link", { name: "Lieferanten" }).click();
    await page.getByRole("list", { name: "Lieferanten" }).getByText("Lieferschein 48211").click();
    const attachments = page.getByRole("list", { name: ui("mail_attachments") });
    const pdf = ui("mail_attachment_view", { name: "Lieferschein-48211.pdf" });
    await expect(attachments.getByRole("button", { name: pdf }).locator("img")).toBeVisible();
    await shot(page, "winmail");
  });

  test("Formatierung beim Schreiben", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page
      .getByRole("link", { name: ui("mail_compose") })
      .first()
      .click();
    await page.getByRole("combobox", { name: ui("mail_to"), exact: true }).fill("petra");
    await page.getByRole("option", { name: /Petra Keller/ }).click();
    await page.getByLabel(ui("mail_subject"), { exact: true }).fill("Preise Wartung 2027");
    await page.getByRole("textbox", { name: ui("mail_body_placeholder") }).click();
    await page.keyboard.type("Hallo Frau Keller,");
    await page.keyboard.press("Enter");
    await page.keyboard.type("hier die Preise für ");
    await formatWith(page, ui("fmt_color"), ui("fmt_color_blue"), "menuitemradio");
    await page.getByRole("button", { name: ui("fmt_bold") }).click();
    await page.keyboard.type("2027");
    await page.getByRole("button", { name: ui("fmt_bold") }).click();
    await formatWith(page, ui("fmt_color"), ui("fmt_color_auto"), "menuitemradio");
    await page.keyboard.type(":");
    await page.keyboard.press("Enter");
    await formatWith(page, ui("fmt_table"), ui("fmt_table_insert"));
    await formatWith(page, ui("fmt_table"), ui("fmt_table_header"));
    for (const cell of ["Leistung", "2026", "2027", "Wartung Heizung", "189 €", "199 €"]) {
      await page.keyboard.type(cell);
      await page.keyboard.press("Tab");
    }
    await page.keyboard.type("Notdienst");
    await page.keyboard.press("Tab");
    await page.keyboard.type("95 €");
    await page.keyboard.press("Tab");
    await formatWith(page, ui("fmt_highlight"), ui("fmt_highlight_yellow"), "menuitemradio");
    await page.keyboard.type("95 €");
    await page.getByRole("button", { name: ui("fmt_highlight") }).click();
    await page.mouse.move(1, 1);
    await shot(page, "compose-formatting");
  });

  test("Erinnerung am Termin", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page.goto(`/calendar?event=new&start=${berlinDay()}T14:00`);
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(ui("calendar_event_title")).fill("Wartung Heizung Becker");
    await dialog.getByLabel(ui("calendar_event_location")).fill("Lindenweg 12, Bühl");
    await choose(dialog.getByLabel(ui("calendar_reminder")), ui("calendar_reminder_day"));
    await choose(dialog.getByLabel(ui("calendar_reminder_how")), ui("calendar_reminder_email"));
    await dialog.getByLabel(ui("calendar_reminder")).scrollIntoViewIfNeeded();
    await shot(page, "event-reminder");
  });

  test("Termin duplizieren", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    const seeded = await seedDay();
    await page.goto(`/calendar?date=${seeded}`);
    await page.locator(`[data-day="${seeded}"]`).getByText("Baubesprechung Hoffmann").click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: ui("calendar_duplicate") }).click();
    await expect(dialog.getByLabel(ui("calendar_event_title"))).toHaveValue(
      "Baubesprechung Hoffmann",
    );
    await shot(page, "event-duplicate");
  });

  test("Kalender abonnieren", async ({ page }) => {
    const web = await calendarOnTheWeb();
    web.serve(["Pädagogischer Tag", "Bewegliche Ferientage"]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page.goto("/calendar");
    await page
      .getByRole("button", { name: ui("calendar_manage") })
      .first()
      .click();
    const dialog = page.getByRole("dialog", { name: ui("calendar_manage") });
    const url = dialog.getByLabel(ui("calendar_subscription_url"));
    const name = dialog.getByLabel(ui("calendar_subscription_name"), { exact: true });
    await url.fill(web.url);
    await name.fill("Schulferien Bühl");
    await dialog.getByRole("button", { name: ui("calendar_subscribe"), exact: true }).click();
    await expect(dialog.getByRole("list", { name: ui("calendar_subscriptions") })).toBeVisible();
    await url.fill("webcal://abfall.buehl.de/termine.ics");
    await name.fill("Müllabfuhr");
    await page.mouse.move(1, 1);
    await shot(page, "calendar-subscriptions");
    web.close();
  });

  test("Termine aus Datei", async ({ page }) => {
    // A supplier's dates as a file, a few weeks ahead; one is already in Jonas' calendar.
    const day = (offset: number) => berlinDay(offset).replaceAll("-", "");
    const client = jmapAs("jonas");
    const { list } = await client.call<{ list: { uid: string; title: string }[] }>(
      "CalendarEvent/get",
      { accountId: await personalAccountId("jonas"), properties: ["uid", "title"] },
      ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:calendars"],
    );
    const known = list.find((event) => event.title === "Baubesprechung Hoffmann")!;
    const event = (uid: string, title: string, start: string, end: string, extra = "") =>
      `BEGIN:VEVENT\r\nUID:${uid}\r\nDTSTAMP:20261001T100000Z\r\nDTSTART;TZID=Europe/Berlin:${start}\r\nDTEND;TZID=Europe/Berlin:${end}\r\nSUMMARY:${title}\r\n${extra}END:VEVENT\r\n`;
    const ics = [
      "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Richter Großhandel//DE\r\n",
      event(
        "hausmesse@richter",
        "Hausmesse Richter Großhandel",
        `${day(16)}T090000`,
        `${day(16)}T170000`,
      ),
      event(
        "schulung@richter",
        "Schulung Wärmepumpen-Inbetriebnahme",
        `${day(23)}T080000`,
        `${day(23)}T120000`,
      ),
      event(
        "runde@richter",
        "Lieferantenrunde Richter",
        `${day(9)}T100000`,
        `${day(9)}T110000`,
        "RRULE:FREQ=MONTHLY;COUNT=6\r\n",
      ),
      event(
        "abholung@richter",
        "Abholung Heizkörper Lager Bühl",
        `${day(12)}T070000`,
        `${day(12)}T073000`,
      ),
      event(known.uid, known.title, `${day(0)}T100000`, `${day(0)}T110000`),
      "END:VCALENDAR\r\n",
    ].join("");
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page.goto("/calendar");
    await page
      .getByRole("button", { name: ui("calendar_manage") })
      .first()
      .click();
    const dialog = page.getByRole("dialog", { name: ui("calendar_manage") });
    await dialog.getByLabel(ui("calendar_import_file"), { exact: true }).setInputFiles({
      name: "richter-termine.ics",
      mimeType: "text/calendar",
      buffer: Buffer.from(ics),
    });
    await expect(
      dialog.getByText(ui("calendar_import_summary", { fresh: 4, known: 1 })),
    ).toBeVisible();
    await dialog
      .getByRole("button", { name: ui("calendar_import_submit"), exact: true })
      .scrollIntoViewIfNeeded();
    await shot(page, "calendar-ics-import");
  });

  test("Serie ab einem Termin ändern", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page.goto(`/calendar?date=${berlinDay()}&view=agenda`);
    await page
      .getByRole("list", { name: ui("calendar_agenda"), exact: true })
      .getByText("Teambesprechung")
      .nth(1)
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: ui("contacts_edit") })
      .click();
    await page.getByRole("dialog").getByLabel(ui("calendar_scope_following")).check();
    await shot(page, "series-following");
  });

  test("Kalender gedruckt", async ({ page, browser }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    const seeded = await seedDay();
    await page.goto(`/calendar?view=week&date=${seeded}`);
    await expect(
      page.locator(`[data-day="${seeded}"]`).getByText("Baubesprechung Hoffmann"),
    ).toBeVisible();
    await recordPrints(page);
    await page.getByRole("button", { name: ui("calendar_print") }).click();
    await expect.poll(async () => (await printed(page)).length).toBe(1);
    // The sheet as on landscape A4 at 96 dpi; the page's margin (@page) drawn as padding.
    const sheet = await (
      await browser.newContext({ viewport: { width: 1123, height: 794 } })
    ).newPage();
    await sheet.setContent((await printed(page))[0]!);
    await sheet.emulateMedia({ media: "print" });
    await sheet.addStyleTag({ content: "body { padding: 10mm; }" });
    await shot(sheet, "calendar-print");
  });

  test("Handy", async ({ browser }) => {
    const context = await phoneContext(browser);
    const page = await context.newPage();
    await login(page);
    await expect(page.getByText("Angebot Wartungsvertrag 2027")).toBeVisible();
    await shot(page, "phone-mail", "narrow");
    await page.getByText("Angebot Wartungsvertrag 2027").click();
    await mailShown(page);
    await shot(page, "phone-read");
    await page.goto(`/calendar?date=${await seedDay()}`);
    await expect(page.getByText("Baubesprechung Hoffmann")).toBeVisible();
    await shot(page, "phone-calendar");
    await context.close();
  });

  test("Wischen am Handy", async ({ browser }) => {
    const context = await phoneContext(browser);
    const page = await context.newPage();
    await login(page);
    const line = page.getByRole("link", { name: /Angebot Wartungsvertrag 2027/ });
    await expect(line).toBeVisible();
    const at = (await line.boundingBox())!;
    const y = at.y + at.height / 2;
    const x = at.x + at.width - 40;
    // A finger halfway through a swipe to the left: held there for the picture, then let go of
    // as a cancel, so the mail stays.
    const cdp = await context.newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let step = 1; step <= 8; step++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x - step * 20, y }],
      });
    }
    await expect(page.locator("[data-swipe=archive]")).toBeVisible();
    await shot(page, "phone-swipe");
    await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    await context.close();
  });

  test("Verfügbarkeit, Vertraulich, Firma", async ({ browser }) => {
    const context = await desktopContext(browser);
    const page = await context.newPage();
    await login(page);

    await page.goto(`/calendar?date=${berlinDay()}&event=new&start=${berlinDay()}T14:00`);
    const meeting = page.getByRole("dialog");
    await meeting.getByLabel(ui("calendar_event_title")).fill("Abnahme Badsanierung Hoffmann");
    await addAttendees(meeting, "anna@weber-haustechnik.test, sandra@weber-haustechnik.test");
    await expect(meeting.getByRole("region", { name: ui("availability_title") })).toBeVisible();
    await shot(page, "availability");

    // "Send confidentially" needs the sender's own key (as in e2e/secure.spec.ts).
    await giveKey(page, "jonas");
    await page.goto("/mail");
    // From the customer's folder, so the list beside it shows his mails.
    await page.getByRole("link", { name: "Hoffmann", exact: true }).click();
    await expect(page.getByText("Re: Badsanierung Obergeschoss").first()).toBeVisible();
    await page
      .getByRole("link", { name: ui("mail_compose") })
      .first()
      .click();
    await page
      .getByRole("combobox", { name: ui("mail_to"), exact: true })
      .fill("markus.hoffmann@example.test");
    await page.keyboard.press(",");
    await page.getByLabel(ui("mail_subject"), { exact: true }).fill("Ihre Rechnung Badsanierung");
    await page
      .getByRole("textbox", { name: ui("mail_body_placeholder") })
      .fill("Guten Tag Herr Hoffmann,\n\nanbei Ihre Rechnung über die Badsanierung.");
    await page.getByRole("button", { name: ui("pgp_send_toggle") }).click();
    await page.getByRole("button", { name: ui("secure_choose_link") }).click();
    await expect(
      page.getByRole("status").filter({ hasText: ui("secure_note_link") }),
    ).toBeVisible();
    await shot(page, "confidential");

    await page.goto("/settings?section=employees");
    await expect(page.getByRole("main").getByText("Anna Weber")).toBeVisible();
    await shot(page, "settings-employees");
    await context.close();
  });

  test("Regeln", async ({ page }) => {
    type Rule = { field: string; value: string; folder?: string; read?: boolean };
    const [sender, subject] = [ui("rules_field_from"), ui("rules_field_subject")];
    const rules: Rule[] = [
      { field: sender, value: "kanzlei-brandt.test", folder: "Steuerberater" },
      { field: subject, value: "Lieferschein", folder: "Lieferanten", read: true },
      { field: sender, value: "newsletter@", read: true },
    ];
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page.goto("/settings?section=rules");
    const list = page.getByRole("list", { name: ui("settings_rules") });
    try {
      for (const rule of rules) {
        await page.getByRole("button", { name: ui("rules_add") }).click();
        const dialog = page.getByRole("dialog", { name: ui("rules_new_title") });
        await choose(dialog.getByLabel(ui("rules_field")), rule.field);
        await dialog.getByLabel(ui("rules_value")).fill(rule.value);
        if (rule.folder) {
          await dialog.getByLabel(ui("rules_action_move")).check();
          await choose(dialog.getByLabel(ui("rules_choose_folder")), rule.folder);
        }
        if (rule.read) await dialog.getByLabel(ui("rules_action_read")).check();
        await dialog.getByRole("button", { name: ui("rules_save") }).click();
        await expect(dialog).toBeHidden();
      }
      // Loaded afresh, without the notices of saving.
      await page.reload();
      await expect(list.getByRole("listitem")).toHaveCount(rules.length);
      await shot(page, "rules");
    } finally {
      // The rules are Jonas's own Sieve script: gone again for the pictures after this one.
      for (const rule of rules) {
        const row = page.getByRole("button", { name: new RegExp(rule.value) });
        if (!(await row.count())) continue;
        await row.first().click();
        const dialog = page.getByRole("dialog", { name: ui("rules_edit_title") });
        await dialog.getByRole("button", { name: ui("rules_delete") }).click();
        await dialog.getByRole("button", { name: ui("rules_delete_really") }).click();
        await expect(dialog).toBeHidden();
      }
      await expect(page.getByText(ui("rules_empty"))).toBeVisible();
    }
  });

  test("S/MIME-Stellen", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page.goto("/settings?section=company-smime");
    const remove = page.getByRole("button", {
      name: ui("company_smime_remove", { name: "Kontext Test-CA" }),
    });
    try {
      await page.getByLabel(ui("company_smime_add")).setInputFiles("e2e/smime-ca/root.pem");
      await expect(remove).toBeVisible();
      // Loaded afresh, without the notice of adding.
      await page.reload();
      await expect(remove).toBeVisible();
      await shot(page, "smime-authorities");
    } finally {
      // The test authority stays in SMIME_ROOTS only, not in the company's list.
      if (await remove.count()) {
        await remove.click();
        await page
          .getByRole("alertdialog")
          .getByRole("button", { name: ui("common_remove"), exact: true })
          .click();
        await expect(remove).toHaveCount(0);
      }
    }
  });

  test("Aufgaben und Chat", async ({ browser }) => {
    const { channelId, infoBoard } = await fillDemo();
    const context = await desktopContext(browser);
    const page = await context.newPage();
    await login(page);
    await page.goto("/tasks");
    await expect(page.getByText("Baubesprechung Hoffmann vorbereiten")).toBeVisible();
    await shot(page, "tasks");
    await page.goto(`/tasks?board=${encodeURIComponent(infoBoard)}&mode=board`);
    await expect(page.getByText("Angebot Wärmepumpe Lang erstellen")).toBeVisible();
    await shot(page, "tasks-board");
    await page.goto(`/chat?channel=${encodeURIComponent(channelId)}`);
    await expect(
      page
        .getByRole("list", { name: ui("chat_messages") })
        .getByText("Passt, ich messe morgen früh"),
    ).toBeVisible();
    await shot(page, "chat");

    // Any emoji: the picker behind "+" beside the newest message.
    const newest = page
      .getByRole("list", { name: ui("chat_messages") })
      .locator("[data-message]")
      .filter({ hasText: "Passt, ich messe morgen früh" });
    await newest.hover();
    await newest.getByRole("button", { name: ui("chat_react"), exact: true }).click();
    await page.getByRole("button", { name: ui("emoji_more") }).click();
    await expect(page.getByRole("searchbox", { name: ui("emoji_search") })).toBeVisible();
    await shot(page, "chat-emoji");
    await context.close();

    const phone = await phoneContext(browser);
    const handy = await phone.newPage();
    await login(handy);
    await handy.goto(`/chat?channel=${encodeURIComponent(channelId)}`);
    await expect(
      handy
        .getByRole("list", { name: ui("chat_messages") })
        .getByText("Passt, ich messe morgen früh"),
    ).toBeVisible();
    await shot(handy, "phone-chat");
    await phone.close();
  });

  test("Mehrere Kontakte", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    await page.goto("/contacts");
    await page.getByRole("link", { name: /Petra Keller/ }).click();
    await expect(page.getByRole("heading", { name: "Petra Keller" })).toBeVisible();
    // Only picked, nothing changed: the seed's contacts stay for the other pictures.
    for (const name of ["Sabine Braun", "Markus Hoffmann", "Petra Keller"])
      await page.getByRole("checkbox", { name: ui("contacts_select", { name }) }).click();
    await expect(page.getByText(ui("mail_selected", { count: 3 }))).toBeVisible();
    await page.getByRole("list", { name: ui("contacts_groups") }).scrollIntoViewIfNeeded();
    await shot(page, "contacts-bulk");
  });

  test("Telefonie", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    const box = await pairBox(page, 28098);
    try {
      await page.goto("/mail");
      await page
        .getByRole("list", { name: ui("mail_inbox") })
        .getByText("Angebot Wartungsvertrag 2027")
        .click();
      await mailShown(page);
      // Petra Keller calls: the card shows her contact, company, last mail and next appointment.
      const call = await box.ring("07223 81234");
      await expect(
        page.getByRole("dialog", { name: ui("phone_incoming", { name: "Petra Keller" }) }),
      ).toContainText("Keller Elektro GmbH");
      await shot(page, "phone-call");
      await box.hangup(call);
    } finally {
      box.stop();
    }
  });

  test("Zustellbericht", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await deliverReport("jonas", {
      subject: "Angebot Wartungsvertrag 2027",
      recipients: [
        { address: "petra@keller-elektro.test", action: "delivered" },
        {
          address: "p.keller@keller-elektro.test",
          action: "failed",
          diagnostic: "550 5.1.1 <p.keller@keller-elektro.test>: Recipient address rejected",
        },
      ],
    });
    await login(page);
    await page
      .getByRole("list", { name: ui("mail_inbox") })
      .getByText("Delivery Status Notification")
      .first()
      .click();
    await expect(page.getByRole("region", { name: ui("mail_dsn_report") })).toContainText(
      uiMatch("mail_dsn_failed", { name: "p.keller@keller-elektro.test" }),
    );
    await shot(page, "dsn");
  });

  test("Wiedervorlage für mehrere Mails", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const own = "Rückfrage Heizlastberechnung Lang";
    const shared = "Terminwunsch Wartung Gastherme";
    await addMail("jonas", "jonas", own, { name: "Familie Lang", email: "lang@beispiel.test" });
    await addMail("jonas", "info", shared, {
      name: "Sabine Ott",
      email: "s.ott@beispiel.test",
    });
    try {
      await login(page);
      await page.getByRole("link", { name: ui("mail_all_inboxes") }).click();
      for (const subject of [own, shared]) {
        await page.getByRole("checkbox", { name: ui("mail_select", { subject }) }).click();
      }
      await page.getByRole("button", { name: ui("mail_snooze") }).click();
      const tomorrow = uiMatch("mail_later_tomorrow", { time: "08:00" });
      await expect(
        page.getByRole("menuitem", { name: new RegExp(`^${tomorrow.source}`) }),
      ).toBeVisible();
      await shot(page, "snooze-many");
      await page.keyboard.press("Escape");
    } finally {
      await removeMails("jonas", "jonas", [own]);
      await removeMails("jonas", "info", [shared]);
    }
  });

  test("Regeln für Mitarbeiter", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    const employees = (await (await page.request.get("/api/company")).json()).employees as {
      id: string;
      email: string;
    }[];
    const path = `/api/company/employees/${employees.find((e) => e.email === address("anna"))!.id}/rules`;
    const before = (await (await page.request.get(path)).json()).rules;
    const rule = (id: string, field: string, value: string, action: object) => ({
      id,
      name: "",
      enabled: true,
      match: "all",
      conditions: [{ field, operator: "contains", value }],
      moveTo: null,
      markRead: false,
      flag: false,
      forwardTo: null,
      categories: [],
      stop: false,
      createTask: false,
      ...action,
    });
    await page.request.put(path, {
      data: {
        rules: [
          rule("lieferant", "from", "grosshandel-richter.test", { markRead: true }),
          rule("kunde", "subject", "Notdienst", { flag: true }),
        ],
      },
    });
    try {
      await page.goto("/settings?section=employees");
      await page.getByRole("button", { name: /^Anna Weber/ }).click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: ui("rules_open") })
        .click();
      await expect(
        page
          .getByRole("dialog", { name: ui("rules_employee_title", { name: "Anna Weber" }) })
          .getByRole("listitem"),
      ).toHaveCount(2);
      await shot(page, "employee-rules");
    } finally {
      await page.request.put(path, { data: { rules: before } });
    }
  });
});
