import { defineConfig, devices } from "@playwright/test";
import { SCHREIBZEUG_DEV_SECRET } from "./dev/config";
import { APP, DATABASE, PORTS, SERVER_DIR, STALWART_INSTANCE } from "./e2e/lane";
import { PICTURE_LOCALE } from "./e2e/ui-text";

/**
 * E2E tests run against their own Stalwart (port 28080, fresh data, seeded), their own Kontext
 * server (28090) and their own Vite (5174), so a running dev setup is not touched. Further lanes
 * (e2e/lane.ts) have their own of each.
 */
const {
  stalwart: STALWART_PORT,
  server: SERVER_PORT,
  app: APP_PORT,
  graph: GRAPH_PORT,
  livekit: LIVEKIT_PORT,
  schreibzeug: SCHREIBZEUG_PORT,
  places: PLACES_PORT,
} = PORTS;

const launchOptions = {
  ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
  args: [
    // Calls: a test pattern as camera and a tone as microphone, without asking.
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    // Drucken: Ein volles Chromium (PW_CHROMIUM_PATH) öffnet bei print() eine unsichtbare
    // Druckvorschau, die kurz die Tastatur hält; eine Taste gleich danach geht verloren (#491).
    // Ohne Vorschau druckt es sofort, wie Playwrights Headless-Shell in der CI (Schalter
    // kDisablePrintPreview, chrome/common/chrome_switches.cc).
    "--disable-print-preview",
  ],
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never" }], ["./e2e/duration-reporter.ts"]]
    : "list",
  timeout: 30_000,
  expect: { timeout: 8_000 },
  use: {
    baseURL: APP,
    locale: "de-DE",
    timezoneId: "Europe/Berlin",
    // Recording costs every test time, the green ones too: in the CI only the second attempt does.
    // Nightly there is none; dev/e2e-part.ts is told to record there.
    trace: process.env.CI ? "on-first-retry" : "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions,
  },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        launchOptions,
        // The built app brings its service worker; the PWA tests have their own (project "pwa").
        serviceWorkers: "block",
      },
      grepInvert: /@phone|@screenshots/,
      testIgnore: /pwa\.spec\.ts/,
    },
    {
      name: "phone",
      use: { ...devices["Pixel 7"], launchOptions, serviceWorkers: "block" },
      grep: /@phone/,
      testIgnore: /pwa\.spec\.ts/,
    },
    // The built app as in production (service worker, manifest, caching), served by the server.
    {
      name: "pwa",
      use: {
        ...devices["Desktop Chrome"],
        baseURL: `http://localhost:${SERVER_PORT}`,
        launchOptions,
      },
      testMatch: /pwa\.spec\.ts/,
    },
    // Pictures for the README and the docs: `bun run screenshots` (or the workflow).
    {
      name: "screenshots",
      // The app in the run's language (SCREENSHOT_LANG, e2e/ui-text.ts) with the German test
      // data. British English: the day before the month and the 24-hour clock, so date and time
      // fields read 28/10/2026 and 10:00, not 10/28/2026 10:00 AM.
      use: {
        ...devices["Desktop Chrome"],
        locale: PICTURE_LOCALE,
        // Chromium on Linux takes the language of its fields from LANG, not from --lang.
        launchOptions: {
          ...launchOptions,
          env: {
            ...process.env,
            LANG: `${PICTURE_LOCALE.replace("-", "_")}.UTF-8`,
          },
        },
      },
      grep: /@screenshots/,
      // No retry: a new worker would fill the demo's tasks and chat a second time
      // (e2e/demo-data.ts remembers it per worker), and every later picture would show them twice.
      retries: 0,
    },
  ],
  webServer: [
    {
      command: `bun dev/stalwart.ts --instance ${STALWART_INSTANCE} --http ${STALWART_PORT} --smtp ${PORTS.smtp} --imap ${PORTS.imap} --submission ${PORTS.submission} --app ${APP_PORT} --fresh --seed`,
      wait: { stdout: /Testdaten bereit/ },
      timeout: 180_000,
      reuseExistingServer: false,
      stdout: "pipe",
    },
    {
      command: `bun dev/livekit.ts --port ${LIVEKIT_PORT} --server ${SERVER_PORT}`,
      wait: { stdout: /LiveKit .* bereit/ },
      timeout: 120_000,
      reuseExistingServer: false,
    },
    {
      command: `bun dev/fake-graph.ts --port ${GRAPH_PORT}`,
      url: `http://127.0.0.1:${GRAPH_PORT}/`,
      reuseExistingServer: false,
    },
    {
      // Documents: a stand-in for Schreibzeug that signs in through Kontext (dev/fake-schreibzeug.ts).
      command: `bun dev/fake-schreibzeug.ts --port ${SCHREIBZEUG_PORT} --kontext http://localhost:${APP_PORT}`,
      url: `http://localhost:${SCHREIBZEUG_PORT}/api/health`,
      reuseExistingServer: false,
    },
    {
      // Place suggestions: a stand-in for Photon (dev/fake-places.ts), no lookups on the internet.
      command: `bun dev/fake-places.ts --port ${PLACES_PORT}`,
      url: `http://127.0.0.1:${PLACES_PORT}/`,
      reuseExistingServer: false,
    },
    {
      command: `rm -rf ${SERVER_DIR} && bun server/main.ts`,
      url: `http://127.0.0.1:${SERVER_PORT}/healthz`,
      env: {
        PORT: String(SERVER_PORT),
        STALWART_URL: `http://127.0.0.1:${STALWART_PORT}`,
        BETTER_AUTH_URL: APP,
        DATABASE_PATH: DATABASE,
        // The built app (`bun run e2e` builds it first) for the pwa project.
        STATIC_DIR: "dist",
        SIGN_IN_PER_MINUTE: "1000",
        // The move tests use the local Stalwart's IMAP (no TLS) as the "old provider".
        MAIL_SYNC_ALLOW_PLAIN: "true",
        PUSH_ANY_ENDPOINT: "true",
        LIVEKIT_URL: `http://127.0.0.1:${LIVEKIT_PORT}`,
        SNOOZE_TICK_MS: "1000",
        SECOND_STEP_TICK_MS: "1000",
        REMINDER_TICK_MS: "1000",
        RULE_TASK_TICK_MS: "1000",
        OVERDUE_TICK_MS: "250",
        UNSUBSCRIBE_ANY_TARGET: "true",
        CALENDAR_SUBSCRIBE_ANY_TARGET: "true",
        // No lookups on the internet in the tests: the check finds nothing set.
        DOH_URL: "http://127.0.0.1:9/dns-query",
        // An authority of the tests' own, trusted for S/MIME (e2e/smime-ca, test keys only).
        SMIME_ROOTS: "e2e/smime-ca/root.pem",
        // Microsoft's sign-in and Graph: the stand-in below
        M365_LOGIN_URL: `http://127.0.0.1:${GRAPH_PORT}`,
        GRAPH_URL: `http://127.0.0.1:${GRAPH_PORT}/v1.0`,
        SCHREIBZEUG_URL: `http://localhost:${SCHREIBZEUG_PORT}`,
        SCHREIBZEUG_CLIENT_SECRET: SCHREIBZEUG_DEV_SECRET,
        PLACES_URL: `http://127.0.0.1:${PLACES_PORT}/api/`,
      },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      // `bun run e2e` builds the app first (E2E_BUILT): the built one loads at once, while Vite's
      // dev server translates every module on its first request. Without it, the dev server.
      // --bypass-lock: Vite 8.4 sperrt pro Projekt statt pro Port; ein laufendes `bun run dev` oder
      // ein beendeter, noch nicht abgeräumter Prozess aus einem vorigen E2E-Durchlauf blockiert
      // sonst den Start (strictPort schützt Port 5174 weiterhin).
      command: process.env.E2E_BUILT
        ? `bunx vite preview --port ${APP_PORT} --bypass-lock`
        : `bunx vite --port ${APP_PORT} --bypass-lock`,
      url: `http://localhost:${APP_PORT}`,
      env: {
        KONTEXT_SERVER: `http://127.0.0.1:${SERVER_PORT}`,
        KONTEXT_LIVEKIT: `http://127.0.0.1:${LIVEKIT_PORT}`,
        PORT: String(APP_PORT),
      },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
