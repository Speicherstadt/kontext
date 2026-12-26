/** Programme, die sich direkt beim Mailserver anmelden: was mit welchem Passwort noch geht. */
import { connect } from "node:net";
import { expect } from "@playwright/test";
import { STALWART } from "./helpers";
import { PORTS } from "./lane";
import { IMAP_PORT } from "./protocols";

/** Schickt Zeile um Zeile, je nach einer Antwort; zurück kommt die letzte, auch nach einer Trennung. */
const talk = (port: number, lines: string[], complete: RegExp): Promise<string> =>
  new Promise((resolve, reject) => {
    const socket = connect(port, "127.0.0.1");
    // let: Zustand des Gesprächs über die Ereignisse der Verbindung.
    let buffer = "";
    let sent = 0;
    socket.setEncoding("utf8");
    socket.setTimeout(10_000, () => socket.destroy(new Error(`Keine Antwort auf Port ${port}`)));
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      if (!complete.test(buffer)) return;
      const line = lines[sent];
      if (line === undefined) return socket.destroy();
      sent += 1;
      buffer = "";
      socket.write(`${line}\r\n`);
    });
    socket.on("close", () => resolve(buffer.trim()));
    socket.on("error", reject);
  });

const imapOpen = async (email: string, password: string) =>
  /^a OK/m.test(
    await talk(IMAP_PORT, [`a LOGIN "${email}" "${password}"`], /^(\* OK|a (OK|NO|BAD)).*\r\n/m),
  );

/**
 * Stalwart nimmt nur wenige Verbindungen je Sekunde von einer Adresse an und trennt weitere ohne
 * ein Wort: Das ist keine Ablehnung, also gleich noch einmal.
 */
const smtpOpen = async (email: string, password: string) => {
  const answer = () =>
    talk(
      PORTS.submission,
      ["EHLO test", `AUTH PLAIN ${btoa(`\0${email}\0${password}`)}`],
      /^\d{3} .*\r\n/m,
    );
  // let: die letzte Antwort, bis eine kommt.
  let last = "";
  await expect.poll(async () => (last = await answer()), { intervals: [300] }).not.toBe("");
  return /^235/m.test(last);
};

const caldavOpen = async (email: string, password: string) =>
  (
    await fetch(`${STALWART}/dav/cal/${encodeURIComponent(email)}/`, {
      method: "PROPFIND",
      headers: { authorization: `Basic ${btoa(`${email}:${password}`)}`, depth: "0" },
    })
  ).status === 207;

/** Wo sich ein Programm mit diesem Passwort anmelden kann. */
export const openWith = async (email: string, password: string): Promise<string[]> => {
  const [imap, smtp, caldav] = await Promise.all([
    imapOpen(email, password),
    smtpOpen(email, password),
    caldavOpen(email, password),
  ]);
  return [imap && "IMAP", smtp && "SMTP", caldav && "CalDAV"].filter((name) => name !== false);
};

export const EVERYWHERE = ["IMAP", "SMTP", "CalDAV"];
