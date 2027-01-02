/**
 * Vor allen Routen: Ab dem Stichtag kommt eine Sitzung ohne zweite Stufe nur zu dem, was in OPEN_ROUTES
 * steht (mit Methode und genauer Adresse), und zu den Dateien der App. Alles andere ist zu, auch jede
 * neue Route (middleware.test.ts zählt sie). Anfragen ohne Sitzung gehen weiter; ihre Routen fragen
 * selbst, wer da ist, und Agenten wie App-Passwörter hält der Zugang zu Stalwart auf (gate.ts).
 */
import type { Context, MiddlewareHandler } from "hono";
import { matchedRoutes } from "hono/route";
import { SECOND_STEP_REQUIRED } from "@/lib/second-step-required";
import type { SecondStepGate } from "../second-step-gate/gate";

/** Anmelden, abmelden, einrichten; dazu, was ohne Anmeldung jeder sieht. */
export const OPEN_ROUTES: ReadonlySet<string> = new Set([
  "GET /healthz",
  "GET /api/version",
  "GET /api/app",
  "GET /api/auth/get-session",
  "GET /api/auth/sso/callback",
  "GET /api/auth/sign-in/sso",
  "POST /api/auth/sign-in/sso/check",
  "POST /api/auth/sign-in/stalwart",
  "POST /api/auth/sign-in/stalwart/passkey-options",
  "POST /api/auth/sign-out",
  "GET /api/second-step",
  "GET /api/second-step/methods",
  "POST /api/second-step/code",
  "POST /api/second-step/passkey",
  "POST /api/second-step/passkey/options",
]);

const SETUP_PAGE = "/second-step";

/** Unter diesen Mustern hängen nur die Middleware und die Dateien der App (wiring/static.ts). */
const STATIC_PATTERNS = ["/*", "/assets/*"];
const isStatic = (c: Context) =>
  matchedRoutes(c).every(({ path }) => STATIC_PATTERNS.includes(path));

/** So oft fragt eine offene Verbindung nach, auch wenn nichts kommt. */
const CHECK_EVERY_MS = 10_000;

export const unreadable = () =>
  Response.json(
    {
      error:
        "Kontext kann gerade nicht feststellen, ob die zweite Stufe Pflicht ist, und lässt deshalb niemanden hinein. Bitte wenden Sie sich an die Person, die den Server betreut.",
      code: SECOND_STEP_REQUIRED,
    },
    { status: 503 },
  );

/** Die Antwort an eine gesperrte Sitzung; ein Aufruf der Seite selbst geht gleich zur Einrichtung. */
const lockedAnswer = (request: Request): Response =>
  request.method === "GET" && request.headers.get("sec-fetch-dest") === "document"
    ? new Response(null, { status: 302, headers: { location: SETUP_PAGE } })
    : Response.json(
        {
          error: "Ihre Firma verlangt eine zweite Stufe bei der Anmeldung.",
          code: SECOND_STEP_REQUIRED,
        },
        { status: 403 },
      );

/** Die Absage, wenn `locked` gilt oder sich nicht lesen lässt; sonst null. */
const refusalIf = (locked: Promise<boolean>, request: Request): Promise<Response | null> =>
  locked.then(
    (isLocked) => (isLocked ? lockedAnswer(request) : null),
    (error: Error) => {
      console.error(`Zweite Stufe: ${error.message}`);
      return unreadable();
    },
  );

/**
 * Dasselbe für eine Anfrage, die schon hinter der Sperre ist (jmap-proxy.ts). Null auch für eine Sitzung,
 * deren Zugang zu Stalwart endete: Sie ist zu Ende, mit oder ohne zweite Stufe.
 */
export const lockedResponse = (
  gate: Pick<SecondStepGate, "awaitsSetup">,
  sessionId: string,
  request: Request,
): Promise<Response | null> => refusalIf(gate.awaitsSetup(sessionId), request);

/** Der Strom endet, sobald `closed` es sagt: vor jedem Stück und in festen Abständen. */
const untilClosed = (
  source: ReadableStream<Uint8Array>,
  closed: () => Promise<boolean>,
): ReadableStream<Uint8Array> => {
  const reader = source.getReader();
  // let: der Takt lebt vom Öffnen bis zum Ende des Stroms
  let timer: ReturnType<typeof setInterval> | undefined;
  const end = (controller: ReadableStreamDefaultController<Uint8Array>) => {
    clearInterval(timer);
    void reader.cancel().catch(() => undefined);
    try {
      controller.close();
    } catch {
      // Schon zu, weil Takt und Stück zugleich kamen.
    }
  };
  return new ReadableStream<Uint8Array>({
    start: (controller) => {
      timer = setInterval(
        () => void closed().then((isClosed) => (isClosed ? end(controller) : undefined)),
        CHECK_EVERY_MS,
      );
    },
    pull: async (controller) => {
      try {
        const { value, done } = await reader.read();
        if (done || (await closed())) end(controller);
        else controller.enqueue(value);
      } catch {
        // Die Quelle ist abgebrochen, meist weil die Gegenseite ging; EventSource verbindet sich neu.
        end(controller);
      }
    },
    cancel: (reason) => {
      clearInterval(timer);
      // Die Gegenseite ist weg: Dass die Quelle dabei abbricht, ist kein Fehler.
      return reader.cancel(reason).catch(() => undefined);
    },
  });
};

export const createSecondStepMiddleware = ({
  gate,
  sessionOf,
}: {
  gate: Pick<SecondStepGate, "locked" | "inForce">;
  /** Die Sitzung hinter dem Cookie, oder null. */
  sessionOf: (request: Request) => Promise<string | null>;
}): MiddlewareHandler => {
  const lockedSession = async (request: Request): Promise<boolean> => {
    if (!(await gate.inForce())) return false;
    const sessionId = await sessionOf(request);
    return sessionId !== null && gate.locked(sessionId);
  };
  return async (c, next) => {
    if (!OPEN_ROUTES.has(`${c.req.method} ${c.req.path}`) && !isStatic(c)) {
      const refused = await refusalIf(lockedSession(c.req.raw), c.req.raw);
      if (refused) return refused;
    }
    await next();
    const { body } = c.res;
    if (!body || !c.res.headers.get("content-type")?.startsWith("text/event-stream")) return;
    const sessionId = await sessionOf(c.req.raw);
    if (!sessionId) return;
    c.res = new Response(
      untilClosed(body, () => gate.locked(sessionId).catch(() => true)),
      c.res,
    );
  };
};
