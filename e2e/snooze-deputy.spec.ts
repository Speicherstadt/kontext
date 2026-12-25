/**
 * Wiedervorlage und Erinnerung, wenn die Person abgemeldet ist und nur ihre Vertretung angemeldet
 * (#740): Stalwart zeigt der Vertretung keinen Ordner, der ihr nicht freigegeben ist. Einen neuen
 * Ordner „Wiedervorlage“ teilt Kontext wie den Posteingang; einer von früher kann ohne Freigabe sein.
 */
import { type Browser, expect, type Page, test } from "@playwright/test";
import { RESURFACED } from "../server/snooze/snooze";
import { assertSetOk, createJmapClient } from "../src/jmap/client";
import { applyDeputyPatches, loadDeputyObjects } from "../src/jmap/deputy";
import { grantPatches, revokePatches } from "../src/lib/deputy";
import { newEmployee, signInWith, stamp } from "./company-helpers";
import {
  addMail,
  address,
  givenKeywords,
  jmapAs,
  login,
  mailboxWithRole,
  personalAccountId,
  removeMails,
  STALWART,
  unique,
} from "./helpers";

type Folders = { list: { id: string; role: string | null }[] };
type Mails = { list: { mailboxIds: object; keywords: object }[]; notFound: string[] };

/** Nimmt nach jedem Test alles zurück: Die Freigaben stünden sonst in den Tests danach. */
const cleanups: (() => Promise<unknown>)[] = [];

const newPage = async (browser: Browser) => (await browser.newContext()).newPage();

/** Vera ist neu und nur im Browser dieses Tests angemeldet. */
const newVera = async (page: Page, browser: Browser) => {
  const email = address(`vera-${stamp()}`);
  await login(page);
  const password = await newEmployee(page, email.split("@")[0]!, "Vera Vertreten");
  const client = createJmapClient({
    origin: STALWART,
    credentials: { username: email, password },
  });
  const { accounts } = await client.getSession();
  const accountId = Object.entries(accounts).find(([, { name }]) => name === email)![0];
  /** Gibt alle Ordner frei, die es gerade gibt, wie Einstellungen → Vertretung. */
  const share = async (level: "read" | "edit" = "edit", deputy = "max") => {
    const deputyId = await personalAccountId(deputy);
    const objects = await loadDeputyObjects(client, accountId);
    cleanups.push(async () => {
      const now = await loadDeputyObjects(client, accountId);
      await applyDeputyPatches(client, accountId, revokePatches(now, deputyId, []));
    });
    await applyDeputyPatches(
      client,
      accountId,
      grantPatches(objects, deputyId, level, ["mailbox"]),
    );
  };

  const vera = await newPage(browser);
  const signIn = async () => {
    await signInWith(vera, email, password);
    await expect(vera).toHaveURL(/\/mail\//);
  };
  await signIn();

  /** Nimmt der Vertretung einen Ordner wieder weg. */
  const hide = async (role: string, deputy = "max") => {
    const deputyId = await personalAccountId(deputy);
    const folder = await mailboxWithRole(client, accountId, role);
    const update = { [folder]: { [`shareWith/${deputyId}`]: null } };
    assertSetOk(await client.call("Mailbox/set", { accountId, update }), "Mailbox/set");
  };

  const addTo = async (role: string, subject: string) => {
    const folder = await mailboxWithRole(client, accountId, role);
    const result = await client.call<{ created: { m: { id: string } } }>("Email/set", {
      accountId,
      create: {
        m: {
          mailboxIds: { [folder]: true },
          keywords: { $seen: true },
          from: [{ email: role === "sent" ? email : "erika@example.test" }],
          to: [{ email: role === "sent" ? address("anna") : email }],
          subject,
          messageId: [`${Date.now()}.vertretung@weber-haustechnik.test`],
          bodyValues: { b: { value: "Passt der Termin?" } },
          textBody: [{ partId: "b", type: "text/plain" }],
        },
      },
    });
    assertSetOk(result, "Email/set");
    return result.created.m.id;
  };

  /** Die Rollen der Ordner, in denen die Mail liegt, und ihre Schlüsselwörter. */
  const where = async (emailId: string) => {
    const { list } = await client.call<Folders>("Mailbox/get", { accountId, ids: null });
    const got = await client.call<Mails>("Email/get", { accountId, ids: [emailId] });
    const { mailboxIds, keywords } = got.list[0]!;
    const roles = list.filter(({ id }) => id in mailboxIds).map(({ role }) => role);
    return { folders: roles.sort(), keywords: givenKeywords(keywords) };
  };

  const signOut = async () => {
    await vera
      .getByRole("navigation", { name: "Apps" })
      .getByRole("button", { name: /vera/i })
      .click();
    await vera.getByRole("menuitem", { name: "Abmelden" }).click();
    await expect(vera).toHaveURL(/\/login/);
  };
  return { accountId, vera, share, hide, signIn, signOut, addTo, where };
};

/** Zeit genug, um sich vorher abzumelden. */
const DUE_MS = 6000;

type Snoozed = { accountId: string; emailId: string };

const remember = async (page: Page, mail: Snoozed, inMs: number, noReply = false) => {
  const until = new Date(Date.now() + inMs).toISOString();
  const data = { accountId: mail.accountId, emailIds: [mail.emailId], until, noReply };
  expect((await page.request.put("/api/snoozes", { data })).ok()).toBe(true);
};

const isRemembered = async (page: Page, { accountId, emailId }: Snoozed) => {
  const response = await page.request.get(
    `/api/snoozes?accountId=${encodeURIComponent(accountId)}`,
  );
  const { snoozes } = (await response.json()) as { snoozes: { emailId: string }[] };
  return snoozes.some((snooze) => snooze.emailId === emailId);
};

/** Was die Vertretung am echten Stalwart von Ordner und Mail sieht. */
const seenByMax = async ({ accountId, emailId }: Snoozed, role: string) => {
  const max = jmapAs("max");
  const { ids } = await max.call<{ ids: string[] }>("Mailbox/query", {
    accountId,
    filter: { role },
  });
  const { list, notFound } = await max.call<Mails>("Email/get", { accountId, ids: [emailId] });
  return { folders: ids.length, mails: list.length, notFound };
};

/**
 * Wartet, bis der Server alles behandelt hat, was bis jetzt fällig ist: Er geht nach der Zeit, und
 * eine eigene Mail von Max, die nicht in „Wiedervorlage“ liegt, vergisst er dann.
 */
const everythingDueTried = async (max: Page) => {
  const subject = unique("Danach dran");
  cleanups.push(() => removeMails("max", "max", [subject]));
  await addMail("max", "max", subject);
  const accountId = await personalAccountId("max");
  const { ids } = await jmapAs("max").call<{ ids: string[] }>("Email/query", {
    accountId,
    sort: [{ property: "receivedAt", isAscending: false }],
    limit: 1,
  });
  const last = { accountId, emailId: ids[0]! };
  await remember(max, last, DUE_MS);
  await expect.poll(() => isRemembered(max, last), { timeout: 20_000 }).toBe(false);
};

const snoozeInApp = async (vera: Page, subject: string) => {
  await vera.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
  await vera.getByRole("button", { name: "Wiedervorlage" }).click();
  await vera.getByRole("menuitem", { name: /^Morgen 08:00/ }).click();
  await expect(
    vera.getByRole("status").filter({ hasText: /^Kommt .* 08:00 wieder/ }),
  ).toBeVisible();
};

test.describe("Nur die Vertretung ist angemeldet", () => {
  test.setTimeout(90_000);
  test.afterEach(async () => {
    for (const cleanUp of cleanups.splice(0)) await cleanUp();
  });

  test("sieht sie „Wiedervorlage“ nicht, bleibt die Zeit, bis die Person wieder da ist; sonst holt sie die Mail zurück", async ({
    page,
    browser,
  }) => {
    const { accountId, vera, share, hide, signIn, signOut, addTo, where } = await newVera(
      page,
      browser,
    );
    const put = async (subject: string) => {
      const mail = { accountId, emailId: await addTo("inbox", subject) };
      await snoozeInApp(vera, subject);
      await expect.poll(async () => (await where(mail.emailId)).folders).toEqual(["snoozed"]);
      return mail;
    };
    const max = await newPage(browser);
    await share();
    const hidden = await put(unique("Vertretung sieht nichts"));
    // Wie ein Ordner aus der Zeit, als Kontext ihn noch ohne Freigaben anlegte.
    await hide("snoozed");
    expect(await seenByMax(hidden, "snoozed")).toEqual({
      folders: 0,
      mails: 0,
      notFound: [hidden.emailId],
    });
    await remember(vera, hidden, DUE_MS);
    await signOut();
    await login(max, "max");
    await everythingDueTried(max);
    expect((await where(hidden.emailId)).folders).toEqual(["snoozed"]);
    expect(await isRemembered(max, hidden)).toBe(true);

    await signIn();
    const back = { folders: ["inbox"], keywords: [RESURFACED] };
    await expect.poll(() => where(hidden.emailId), { timeout: 20_000 }).toEqual(back);
    expect(await isRemembered(max, hidden)).toBe(false);

    // Noch einmal freigegeben, jetzt mit „Wiedervorlage“: Max' Anmeldung reicht.
    const seen = await put(unique("Vertretung sieht sie"));
    await share();
    await remember(vera, seen, DUE_MS);
    await signOut();
    await expect.poll(() => where(seen.emailId), { timeout: 20_000 }).toEqual(back);
    expect(await isRemembered(max, seen)).toBe(false);
  });

  test("gilt die Freigabe auch für „Wiedervorlage“, die erst danach entsteht", async ({
    page,
    browser,
  }) => {
    const { accountId, vera, share, signOut, addTo, where } = await newVera(page, browser);
    const subject = unique("Vertretung sieht gleich mit");
    const mail = { accountId, emailId: await addTo("inbox", subject) };
    await share();
    await snoozeInApp(vera, subject);
    await expect.poll(() => seenByMax(mail, "snoozed")).toMatchObject({ folders: 1, mails: 1 });
    // Wer den Posteingang nicht sieht, sieht auch den neuen Ordner nicht: Das Konto ist verborgen.
    await expect(
      jmapAs("sandra").call("Mailbox/query", { accountId, filter: { role: "snoozed" } }),
    ).rejects.toThrow();

    await login(await newPage(browser), "max");
    await remember(vera, mail, DUE_MS);
    await signOut();
    await expect
      .poll(() => where(mail.emailId), { timeout: 20_000 })
      .toEqual({ folders: ["inbox"], keywords: [RESURFACED] });
  });

  test("sieht sie „Gesendet“ nicht, bleibt die Erinnerung, bis die Person wieder da ist", async ({
    page,
    browser,
  }) => {
    const { accountId, vera, share, hide, signIn, signOut, addTo, where } = await newVera(
      page,
      browser,
    );
    const max = await newPage(browser);
    await share();
    await hide("sent");
    const mail = { accountId, emailId: await addTo("sent", unique("Vertretung erinnert")) };
    expect(await seenByMax(mail, "sent")).toMatchObject({ folders: 0, mails: 0 });
    await remember(vera, mail, DUE_MS, true);
    await signOut();
    await login(max, "max");
    await everythingDueTried(max);
    expect(await isRemembered(max, mail)).toBe(true);

    await signIn();
    await expect
      .poll(() => where(mail.emailId), { timeout: 20_000 })
      .toEqual({ folders: ["inbox", "sent"], keywords: [RESURFACED] });
    expect(await isRemembered(max, mail)).toBe(false);
  });

  test("darf die zuletzt Angemeldete nur lesen, holt die andere Vertretung die Mail zurück", async ({
    page,
    browser,
  }) => {
    const subject = unique("Zwei Vertretungen");
    const { accountId, vera, share, signOut, addTo, where } = await newVera(page, browser);
    const mail = { accountId, emailId: await addTo("inbox", subject) };
    await snoozeInApp(vera, subject);
    await share("edit", "sandra");
    await share("read", "max");
    await login(await newPage(browser), "sandra");
    await login(await newPage(browser), "max");
    await remember(vera, mail, DUE_MS);
    await signOut();
    await expect
      .poll(() => where(mail.emailId), { timeout: 20_000 })
      .toEqual({ folders: ["inbox"], keywords: [RESURFACED] });
  });
});
