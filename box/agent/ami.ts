/**
 * Asterisk's manager interface (AMI): a text protocol on localhost, "Key: Value" lines and a blank
 * line per message. The agent logs in, sends actions (answer by moving the call, originate, hang
 * up, reload) and hears the dialplan's KontextCall user events and the Fritzbox registration.
 */
import { CALL_STATES, type CallEvent } from "../../server/model/phone-protocol";

export type Frame = Record<string, string>;

/** Messages from what arrived so far, and the unfinished rest. Pure. */
export const parseFrames = (buffer: string): { frames: Frame[]; rest: string } => {
  const blocks = buffer.split("\r\n\r\n");
  const rest = blocks.pop() ?? "";
  const frames = blocks
    .map((block) =>
      Object.fromEntries(
        block
          .split("\r\n")
          .map((line) => {
            const colon = line.indexOf(": ");
            return colon > 0 ? [line.slice(0, colon), line.slice(colon + 2)] : null;
          })
          .filter((pair): pair is [string, string] => pair !== null),
      ),
    )
    .filter((frame) => Object.keys(frame).length > 0);
  return { frames, rest };
};

/** One action as AMI reads it; values cannot break into the next line. */
export const formatAction = (fields: [string, string][]): string =>
  `${fields.map(([key, value]) => `${key}: ${value.replace(/[\r\n]/g, "")}`).join("\r\n")}\r\n\r\n`;

/**
 * Why a call out was not answered, as Q.850 (Dial's DIALSTATUS): the hangup handler of the line
 * into Kontext only knows its own cause.
 */
const DIAL_CAUSES: Record<string, number> = {
  BUSY: 17,
  NOANSWER: 19,
  CANCEL: 19,
  CONGESTION: 34,
  CHANUNAVAIL: 34,
};

/** The dialplan's report of a call step, as a call event for Kontext; null for anything else. */
export const callEventOf = (frame: Frame, now: Date): Omit<CallEvent, "type" | "seq"> | null => {
  if (frame.Event !== "UserEvent" || frame.UserEvent !== "KontextCall") return null;
  const state = frame.State;
  const direction = frame.Direction;
  if (!frame.Call || !(CALL_STATES as readonly string[]).includes(state ?? "")) return null;
  if (direction !== "in" && direction !== "out") return null;
  const cause = DIAL_CAUSES[frame.DialStatus ?? ""] ?? Number(frame.Cause);
  return {
    call: frame.Call,
    state: state as CallEvent["state"],
    direction,
    remote: frame.Remote ?? "",
    local: frame.Local ?? "",
    ...(Number.isFinite(cause) && (frame.Cause || frame.DialStatus) ? { cause } : {}),
    // Answered at the mobile phone (through the Fritzbox) or a desk phone, not in Kontext.
    ...(frame.Endpoint?.startsWith("fritzbox") ? { forwarded: true } : {}),
    ...(frame.Endpoint?.startsWith("desk-") ? { desk: frame.Endpoint.slice(5) } : {}),
    ...(frame.Desk ? { desk: frame.Desk } : {}),
    ...(/^[0-9]$/.test(frame.Choice ?? "") ? { choice: frame.Choice } : {}),
    ...(frame.Line ? { line: frame.Line } : {}),
    at: now.toISOString(),
  };
};

/** Whether the box is signed in at the Fritzbox, from a registration event; null if unrelated. */
export const registrationOf = (frame: Frame): { registered: boolean; detail: string } | null => {
  if (frame.Event === "Registry" && frame.ChannelType === "PJSIP") {
    return { registered: frame.Status === "Registered", detail: frame.Status ?? "" };
  }
  if (frame.Event === "OutboundRegistrationDetail") {
    return { registered: frame.Status === "Registered", detail: frame.Status ?? "" };
  }
  return null;
};

/**
 * Why Asterisk refused an action, or null when it did not. A refused `core reload` (the manager
 * user without the "command" right) otherwise goes unnoticed and the old configuration stays.
 */
export const refusalOf = (frame: Frame): string | null =>
  frame.Response === "Error" ? frame.Message || "refused" : null;

export type Ami = {
  action: (fields: [string, string][]) => Promise<Frame>;
  close: () => void;
};

/** Connects and logs in; events go to `onFrame`. Rejects when Asterisk cannot be reached. */
export const connectAmi = ({
  port,
  username,
  secret,
  onFrame,
  onClose,
}: {
  port: number;
  username: string;
  secret: string;
  onFrame: (frame: Frame) => void;
  onClose: () => void;
}): Promise<Ami> =>
  new Promise((resolve, reject) => {
    // let: lebt über die Datenereignisse der Verbindung; der Anfang eines Rahmens wartet hier.
    let buffer = "";
    // let: Zähler über alle Aktionen der Verbindung, damit jede Antwort zu ihrer ActionID findet.
    let nextId = 0;
    const waiting = new Map<string, (frame: Frame) => void>();
    void Bun.connect({
      hostname: "127.0.0.1",
      port,
      socket: {
        data: (_socket, data) => {
          const { frames, rest } = parseFrames(buffer + data.toString());
          buffer = rest;
          for (const frame of frames) {
            const answer = frame.ActionID ? waiting.get(frame.ActionID) : undefined;
            if (answer && frame.Response) {
              waiting.delete(frame.ActionID!);
              answer(frame);
            } else onFrame(frame);
          }
        },
        close: onClose,
        error: onClose,
      },
    })
      .then(async (socket) => {
        const action: Ami["action"] = (fields) =>
          new Promise((done) => {
            const id = `kontext-${++nextId}`;
            waiting.set(id, done);
            socket.write(formatAction([...fields, ["ActionID", id]]));
          });
        const login = await action([
          ["Action", "Login"],
          ["Username", username],
          ["Secret", secret],
        ]);
        if (login.Response !== "Success") {
          socket.end();
          reject(new Error(login.Message ?? "AMI login refused"));
          return;
        }
        resolve({ action, close: () => socket.end() });
      })
      .catch(reject);
  });
