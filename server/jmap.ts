/**
 * Small pieces of JMAP both the app and the server need: filling Stalwart's URL templates and
 * reading its event stream (RFC 8620 §7.3). Pure.
 */

export const fillTemplate = (template: string, values: Record<string, string>): string =>
  template.replace(/\{([a-zA-Z]+)\}/g, (_, key: string) => encodeURIComponent(values[key] ?? ""));

/**
 * Dieselbe Adresse an dem Stalwart, mit dem der Server spricht: Die JMAP-Sitzung nennt womöglich
 * den öffentlichen Namen.
 */
export const onStalwart = (stalwartUrl: string, url: string): string => {
  const { pathname, search } = new URL(url);
  return `${stalwartUrl}${pathname}${search}`;
};

/** Splits a server-sent-events buffer into complete events and the unfinished rest. */
export const parseEvents = (
  buffer: string,
): { events: { type: string; data: string }[]; rest: string } => {
  const blocks = buffer.replace(/\r\n/g, "\n").split("\n\n");
  const rest = blocks.pop() ?? "";
  const events = blocks
    .map((block) => {
      const lines = block.split("\n");
      // Ohne Feld `event` heißt ein Ereignis „message“; das letzte `event` gilt.
      const type = lines
        .findLast((line) => line.startsWith("event:"))
        ?.slice(6)
        .trim();
      const data = lines
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart());
      return { type: type ?? "message", data: data.join("\n") };
    })
    .filter((event) => event.data);
  return { events, rest };
};
