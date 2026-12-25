/** Ein volles Postfach ist kein Fehler des Servers: Der Agent erfährt, dass und warum nichts gespeichert ist. */
import { toolError } from "@speicherstadt/mcp";
import { isJmapError } from "@/jmap/client";

/** `write` in dieses Konto; ist dessen Speicher voll (`overQuota`, RFC 8620 §5.3), sagt der Fehler es. */
export const into =
  <Args extends unknown[], T>(account: { name: string }, write: (...args: Args) => Promise<T>) =>
  async (...args: Args): Promise<T> => {
    try {
      return await write(...args);
    } catch (error) {
      if (!isJmapError(error) || error.type !== "overQuota") throw error;
      throw toolError(
        `Nichts gespeichert: Der Speicher von ${account.name} ist voll. Erst muss dort jemand Platz schaffen, etwa Mails mit großen Anhängen löschen und den Papierkorb leeren.`,
      );
    }
  };
