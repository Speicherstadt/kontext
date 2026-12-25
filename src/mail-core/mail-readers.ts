/**
 * Wer in den gemeinsamen Postfächern gerade welche Mail offen hat oder beantwortet: was die
 * Live-Verbindung darüber sagt (features/live), und was dieses Fenster selbst meldet. Gemeldet wird
 * erst, wobei man kurz bleibt, danach nur noch ab und zu, dass es noch gilt; der Server vergisst, wer
 * sich nicht mehr meldet (server/live/mail-readers.ts).
 */
import { useEffect } from "react";
import { lastingId } from "@/lib/mail-id";
import { BEAT_MS, type MailReader, type MailReaders, type Reading } from "@/lib/mail-readers";
import { createStore } from "@/lib/store";

const PATH = "/api/mail-readers";

/** Der Stand je Postfach; ohne Eintrag ist er noch nicht bekannt. */
export const mailReaders = createStore<Record<string, MailReaders>>({});

/** Übernimmt, was der Server sagt; ein älterer Stand, der später ankommt, zählt nicht. */
export const heardReaders = (heard: Record<string, MailReaders>) => {
  const known = mailReaders.get();
  const newer = Object.entries(heard).filter(([id, { seq }]) => seq >= (known[id]?.seq ?? 0));
  if (newer.length) mailReaders.set({ ...known, ...Object.fromEntries(newer) });
};

export type Others = { replying: string[]; reading: string[] };

/**
 * Die anderen an einer Mail, jede Person einmal. Mit `threadId` zählt die ganze Unterhaltung: So
 * zeigt sie der Lesebereich, und doppelt beantwortet wird sie auch über eine andere Mail darin.
 */
export const othersAt = (
  readers: readonly MailReader[],
  me: string | undefined,
  { emailId, threadId }: { emailId: string; threadId?: string },
): Others => {
  const here = readers.filter(
    (reader) =>
      reader.memberId !== me &&
      (lastingId(reader.emailId) === lastingId(emailId) || reader.threadId === threadId),
  );
  const idsOf = (list: MailReader[]) => [...new Set(list.map((reader) => reader.memberId))];
  const replying = idsOf(here.filter((reader) => reader.state === "reply"));
  return { replying, reading: idsOf(here).filter((id) => !replying.includes(id)) };
};

/** Bleibt man kürzer bei einer Mail, erfährt es niemand: So meldet Durchblättern nichts. */
const SETTLE_MS = 700;

/** Was dieses Fenster zeigt, was der Server davon weiß, und die laufenden Uhren. */
const own: {
  tab: string;
  reading: Reading | null;
  told: string;
  settle?: ReturnType<typeof setTimeout>;
  beat?: ReturnType<typeof setInterval>;
  listening: boolean;
} = { tab: crypto.randomUUID(), reading: null, told: "null", listening: false };

const send = (mail: Reading | null) =>
  // keepalive: Die letzte Meldung überlebt das Schließen des Tabs.
  void fetch(PATH, {
    method: "POST",
    credentials: "same-origin",
    keepalive: true,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tab: own.tab, mail }),
  }).catch(() => undefined);

const tell = (mail: Reading | null) => {
  clearTimeout(own.settle);
  const next = JSON.stringify(mail);
  if (next === own.told) return;
  own.told = next;
  clearInterval(own.beat);
  send(mail);
  if (mail) own.beat = setInterval(() => send(mail), BEAT_MS);
};

/** Im Hintergrund liest niemand; eine angefangene Antwort bleibt eine. */
const shown = () =>
  document.visibilityState === "hidden" && own.reading?.state !== "reply" ? null : own.reading;

const tellSoon = () => {
  clearTimeout(own.settle);
  own.settle = setTimeout(() => tell(shown()), SETTLE_MS);
};

const listen = () => {
  if (own.listening) return;
  own.listening = true;
  document.addEventListener("visibilitychange", tellSoon);
  window.addEventListener("pagehide", () => tell(null));
  // Zurück aus dem Vor/Zurück-Speicher des Browsers.
  window.addEventListener("pageshow", tellSoon);
};

/** Meldet, was dieses Fenster zeigt, solange es das tut; null für nichts, das andere angeht. */
export const useReportReading = (reading: Reading | null) => {
  const key = JSON.stringify(reading);
  useEffect(() => {
    // Die Demo hat keine Live-Verbindung und keine Kollegen.
    if (key === "null" || typeof EventSource === "undefined") return;
    listen();
    const mine: Reading = JSON.parse(key);
    own.reading = mine;
    tellSoon();
    return () => {
      // Das nächste (die Antwort auf diese Mail) kann schon dran sein.
      if (own.reading !== mine) return;
      own.reading = null;
      tellSoon();
    };
  }, [key]);
};

/** Nach dem (neuen) Verbinden: der ganze Stand; und der Server kann diesen hier vergessen haben. */
export const catchUpReaders = async () => {
  // Bis die Antwort da ist, bleibt stehen, was man weiß; gezählt wird neu, falls der Server neu ist.
  const known = Object.entries(mailReaders.get());
  mailReaders.set(Object.fromEntries(known.map(([id, { readers }]) => [id, { seq: 0, readers }])));
  if (own.told !== "null") {
    own.told = "";
    tellSoon();
  }
  const response = await fetch(PATH, { credentials: "same-origin" }).catch(() => null);
  const answer: { accounts?: Record<string, MailReaders> } = response?.ok
    ? await response.json()
    : {};
  const accounts = answer.accounts ?? {};
  // Ein Postfach, das die Antwort nicht nennt, kann man nicht mehr öffnen.
  const kept = Object.entries(mailReaders.get()).filter(([id]) => accounts[id]);
  mailReaders.set(Object.fromEntries(kept));
  heardReaders(accounts);
};
