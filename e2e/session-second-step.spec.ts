/**
 * Womit eine Sitzung angemeldet wurde (`stalwart_grant.second_step`), am echten Stalwart. In der
 * Oberfläche ist davon nichts zu sehen; der Test liest die Datenbank des Servers.
 */
import { DatabaseSync } from "node:sqlite";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { STALWART_ADMIN } from "../dev/config";
import { provenSecondStep } from "../server/second-step";
import { loginAtStalwart } from "../server/stalwart";
import { totp } from "../src/lib/totp";
import { signInWith } from "./company-helpers";
import { login, STALWART } from "./helpers";
import { addPasskey, signInWithPasskey, withAuthenticator } from "./passkey-helpers";
import { createPerson, type Person, turnOnCode } from "./second-step-helpers";

/** DATABASE_PATH in playwright.config.ts */
const DATABASE = ".dev/e2e-server/kontext.db";
const INVENTED = "123456";

const inDatabase = <T>(work: (sqlite: DatabaseSync) => T): T => {
  const sqlite = new DatabaseSync(DATABASE, { timeout: 5_000 });
  try {
    return work(sqlite);
  } finally {
    sqlite.close();
  }
};

const grantOf = (session: string) =>
  inDatabase((sqlite) =>
    sqlite.prepare("SELECT * FROM stalwart_grant WHERE session_id = ?").get(session),
  );

/** Der Vermerk; ohne Zugang schlägt der Test fehl, statt „leer“ zu melden. */
const markOf = (session: string) => {
  const grant = grantOf(session);
  expect(grant, `kein Zugang für ${session}`).toBeDefined();
  return grant?.second_step;
};

const sessionBehind = (table: "mcp_key" | "app_password", id: string) =>
  inDatabase((sqlite) =>
    String(sqlite.prepare(`SELECT session_id FROM ${table} WHERE id = ?`).get(id)?.session_id),
  );

/** Meldet in einem eigenen Browser an, über die Route der App; zurück kommt die Kennung der Sitzung. */
const signIn = async (
  page: Page,
  { email, password }: Pick<Person, "email" | "password">,
  code?: string,
): Promise<string> => {
  const response = await page.request.post("/api/auth/sign-in/stalwart", {
    // Mit einem Cookie von vorher verlangt Better Auth die Herkunft, die ein Browser mitschickt.
    headers: { origin: test.info().project.use.baseURL ?? "" },
    data: { email, password, code },
  });
  const body = await response.json();
  expect(body, JSON.stringify(body)).toMatchObject({ status: "ok" });
  return body.session;
};

const ownBrowser = async (browser: Browser) => (await browser.newContext()).newPage();

/** Legt einen Agenten und ein App-Passwort an und nennt deren Vermerke. */
const connect = async (page: Page, { password }: Person, code?: string) => {
  const data = { name: "Vermerk", password, code };
  const agent = await (await page.request.post("/api/mcp-keys", { data })).json();
  const app = await (await page.request.post("/api/app-passwords", { data })).json();
  expect([agent.status, app.status]).toEqual(["ok", "ok"]);
  return [
    markOf(sessionBehind("mcp_key", agent.info.id)),
    markOf(sessionBehind("app_password", app.info.id)),
  ];
};

test.describe("Vermerk der zweiten Stufe", () => {
  test("Code: nur ein geprüfter zählt, auch nach dem Erneuern", async ({ page, browser }) => {
    test.setTimeout(90_000);
    await login(page, "jonas");
    const person = await createPerson(page, "Conny Code");
    const own = await ownBrowser(browser);

    expect(markOf(await signIn(own, person))).toBeNull();
    // Stalwart nimmt den erfundenen Code an, weil das Konto keinen hat.
    expect(markOf(await signIn(own, person, INVENTED))).toBeNull();
    expect(await connect(own, person, INVENTED)).toEqual([null, null]);

    const secret = await turnOnCode(person);
    // Dieselbe Sitzung ohne Vermerk, aber der Code zählt jetzt beim Anlegen.
    expect(await connect(own, person, await totp(secret))).toEqual(["code", "code"]);

    const session = await signIn(own, person, await totp(secret));
    expect(markOf(session)).toBe("code");
    const before = grantOf(session);
    inDatabase((sqlite) =>
      sqlite
        .prepare("UPDATE stalwart_grant SET access_expires_at = 0 WHERE session_id = ?")
        .run(session),
    );
    expect((await own.request.get("/jmap/session")).status()).toBe(200);
    expect(grantOf(session)?.access_token).not.toBe(before?.access_token);
    expect(Number(grantOf(session)?.access_expires_at)).toBeGreaterThan(Date.now());
    expect(markOf(session)).toBe("code");
  });

  test("ein erfundener Code zählt nicht, wenn die Person ihren gerade einrichtet", async ({
    page,
  }) => {
    await login(page, "jonas");
    const person = await createPerson(page, "Wanda Wettlauf");
    const invented = { email: person.email, password: person.password, code: INVENTED };
    const early = await loginAtStalwart(STALWART, invented);
    if (early.status !== "ok") throw new Error(`Anmeldung: ${early.status}`);
    const secret = await turnOnCode(person);

    const { accessToken } = early.tokens;
    expect(await provenSecondStep(STALWART, invented, accessToken)).toBeNull();
    const real = { ...invented, code: await totp(secret) };
    expect(await provenSecondStep(STALWART, real, accessToken)).toBe("code");
  });

  test("eine stellvertretende Anmeldung trägt nicht den Code der Person", async ({
    page,
    browser,
  }) => {
    await login(page, "jonas");
    const person = await createPerson(page, "Vera Vertreten");
    await turnOnCode(person);
    const session = await signIn(
      await ownBrowser(browser),
      { email: `${person.email}%${STALWART_ADMIN.user}`, password: STALWART_ADMIN.password },
      INVENTED,
    );
    expect(markOf(session)).toBeNull();
  });

  test("Passkey: die Anmeldung damit zählt, das Passwort daneben nicht", async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    await login(page, "jonas");
    const person = await createPerson(page, "Paul Passkey");
    const own = await ownBrowser(browser);
    await withAuthenticator(own);
    await signInWith(own, person.email, person.password);
    await expect(own).toHaveURL(/\/mail\//);
    await addPasskey(own, "Büro-PC", person.password);

    const answered = own.waitForResponse(
      (response) => new URL(response.url()).pathname === "/api/auth/sign-in/stalwart",
    );
    await signInWithPasskey(own);
    const { session } = await (await answered).json();
    expect(markOf(session)).toBe("passkey");
    // Beim Anlegen reicht das Passwort; es zählt die Sitzung, in der es geschieht.
    expect(await connect(own, person)).toEqual(["passkey", "passkey"]);

    const other = await ownBrowser(browser);
    expect(markOf(await signIn(other, person))).toBeNull();
    expect(markOf(await signIn(other, person, INVENTED))).toBeNull();
    expect(await connect(other, person)).toEqual([null, null]);
  });
});
