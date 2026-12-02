import { describe, expect, it } from "vitest";
import { externalIdentity } from "@/external-accounts/api";
import type { EmailDetail, Identity } from "@/jmap/types";
import type { ComposeMode } from "@/lib/compose";
import { startingIdentity } from "./composer-fill";

const MAIN = "jonas@weber-haustechnik.test";
const ALIAS = "jonas@weber-solar.test";

const identity = (id: string, email: string): Identity => ({
  id,
  name: "Jonas Weber",
  email,
  replyTo: null,
  bcc: null,
  textSignature: "",
  htmlSignature: "",
});

const main = identity("main", MAIN);
const alias = identity("alias", ALIAS);
const info = identity("info", "info@weber-haustechnik.test");
const gmail = externalIdentity({
  id: "g1",
  name: "Jonas",
  email: "jonas.weber@gmail.test",
} as never);

const to = (...emails: string[]) => emails.map((email) => ({ name: null, email }));

const mail = (fields: Partial<EmailDetail>) =>
  ({ id: "m1", to: null, cc: null, ...fields }) as EmailDetail;

/** The own mailbox of Jonas: his two addresses, and info@ he may send from. */
const own = (mode: ComposeMode, source: EmailDetail | null, identities = [main, info, alias]) =>
  startingIdentity(
    {
      mode,
      source,
      identities,
      ownAddresses: [MAIN, ALIAS],
      sendAccountId: "jonas",
      accountId: "jonas",
      account: { isPersonal: true, name: MAIN },
      username: MAIN,
    },
    null,
  );

describe("startingIdentity", () => {
  it.each(["reply", "replyAll", "forward"] as const)(
    "%s goes out from the second address the mail went to",
    (mode) => {
      expect(own(mode, mail({ to: to(ALIAS) }))?.id).toBe("alias");
    },
  );

  it("answers a subaddress from its base address", () => {
    expect(own("reply", mail({ to: to("jonas+shop@weber-solar.test") }))?.id).toBe("alias");
  });

  it("answers from the address in Cc", () => {
    expect(
      own("replyAll", mail({ to: to("anna@weber-haustechnik.test"), cc: to(ALIAS) }))?.id,
    ).toBe("alias");
  });

  it("answers a mail sent by Bcc from the address in Delivered-To", () => {
    const bcc = mail({
      to: to("kunden@lieferant.test"),
      "header:Delivered-To:asText:all": [ALIAS],
    });
    expect(own("reply", bcc)?.id).toBe("alias");
  });

  it("answers from the main address when the mail went to it", () => {
    expect(own("reply", mail({ to: to(MAIN) }))?.id).toBe("main");
  });

  it("falls back to the login address when no own address is among the recipients", () => {
    expect(own("reply", mail({ to: to("liste@lieferant.test") }))?.id).toBe("main");
  });

  it("does not pick a shared mailbox's address in the own mailbox", () => {
    expect(own("reply", mail({ to: to("info@weber-haustechnik.test") }))?.id).toBe("main");
  });

  it("answers a mail fetched from another mailbox from there", () => {
    const fetched = mail({ to: to("jonas.weber@gmail.test", ALIAS) });
    expect(own("reply", fetched, [main, alias, gmail])?.id).toBe(gmail.id);
  });

  it("keeps the sender of a draft", () => {
    const start = startingIdentity(
      {
        mode: "draft",
        source: mail({ to: to(ALIAS) }),
        identities: [main, alias],
        ownAddresses: [MAIN, ALIAS],
        sendAccountId: "jonas",
        accountId: "jonas",
        account: { isPersonal: true, name: MAIN },
        username: MAIN,
      },
      MAIN,
    );
    expect(start?.id).toBe("main");
  });

  it("starts a new mail from the login address", () => {
    expect(own("new", null)?.id).toBe("main");
  });

  it("answers in a shared mailbox from its address", () => {
    const start = startingIdentity(
      {
        mode: "reply",
        source: mail({ to: to("info@weber-haustechnik.test") }),
        identities: [info],
        ownAddresses: ["info@weber-haustechnik.test"],
        sendAccountId: "info",
        accountId: "info",
        account: { isPersonal: false, name: "info@weber-haustechnik.test" },
        username: MAIN,
      },
      null,
    );
    expect(start?.id).toBe("info");
  });
});
