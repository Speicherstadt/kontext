/**
 * Stalwart 1.3 brings its own booking pages and polls, both on by default (`bookingEnable`,
 * `pollEnable` in x:CalendarScheduling, crates/registry/src/schema/structs.rs and
 * structs_impl.rs of stalwartlabs/stalwart v1.3.1). Kontext does not support them yet and Caddy
 * does not route their public pages (`/book`, `/poll`), so the setup command turns both off until
 * it does (#577). Only the two switches change, no booking or poll; turning them on again in
 * Stalwart brings everything back. Older versions answer without the properties.
 */
import type { Result } from "./company/accounts";
import type { Invocation } from "./company/management";
import { getList, type Plan, type Request, withMessage } from "./stalwart-setup";

export type Scheduling = { bookingEnable?: boolean; pollEnable?: boolean };

const SWITCHES = ["bookingEnable", "pollEnable"] as const;

export const bookingAndPollsPlan = (scheduling: Scheduling): Plan => {
  const on = SWITCHES.filter((name) => scheduling[name] === true);
  if (on.length === 0)
    return { calls: [], message: "Buchungsseiten und Umfragen von Stalwart sind schon aus." };
  const off = Object.fromEntries(on.map((name) => [name, false]));
  const calls: Invocation[] = [
    ["x:CalendarScheduling/set", { update: { singleton: off } }, "0"],
    ["x:Action/set", { create: { r: { "@type": "ReloadSettings" } } }, "1"],
  ];
  return {
    calls,
    message:
      "Buchungsseiten und Umfragen von Stalwart abgeschaltet, bis Kontext sie unterstützt; Einstellungen neu geladen.",
  };
};

export const ensureBookingAndPollsOff = async (request: Request): Promise<Result<string>> => {
  const [scheduling = {}] = await getList<Scheduling>(request, [
    "x:CalendarScheduling/get",
    { ids: ["singleton"], properties: [...SWITCHES] },
    "0",
  ]);
  return withMessage(request, bookingAndPollsPlan(scheduling), "Buchungen und Umfragen");
};
