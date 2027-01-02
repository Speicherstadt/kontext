// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Invocation } from "./company/management";
import { CALENDAR_LINK_RIGHTS_HINT, calendarLinkRightsMessage, type Role } from "./stalwart-rights";
import { checkUserRights } from "./stalwart-user-rights";

describe("Rechte für Kalender-Links in den Standardrollen", () => {
  // Wie ein neuer Stalwart 1.4.0 sie anlegt (Changelog 1.4.0, „Add the new permissions“).
  const all = {
    calendarLinkPublish: true,
    sysCalendarLinkGet: true,
    sysCalendarLinkQuery: true,
    sysCalendarLinkCreate: true,
    sysCalendarLinkUpdate: true,
    sysCalendarLinkDestroy: true,
  };
  const role = (id: string, enabledPermissions: Record<string, boolean>): Role => ({
    id,
    description: id,
    enabledPermissions,
  });
  const message = (user: Record<string, boolean>, group: Record<string, boolean>) =>
    calendarLinkRightsMessage([role("b", user), role("c", group)], ["b"], ["c"]);

  it("meldet erlaubt auf einem neuen Stalwart 1.4.0", () => {
    expect(message(all, all)).not.toBe(CALENDAR_LINK_RIGHTS_HINT);
  });

  it("gibt den Hinweis auf einem vor 1.4.0 eingerichteten", () => {
    expect(message({ emailSend: true }, { emailSend: true })).toBe(CALENDAR_LINK_RIGHTS_HINT);
  });

  it("gibt den Hinweis, wenn nur der Rolle der gemeinsamen Postfächer das Recht fehlt", () => {
    const { calendarLinkPublish: _, ...group } = all;
    expect(message(all, group)).toBe(CALENDAR_LINK_RIGHTS_HINT);
  });

  it("gibt den Hinweis, wenn nur der Rolle der Benutzer ein Recht fehlt", () => {
    const { sysCalendarLinkDestroy: _, ...user } = all;
    expect(message(user, all)).toBe(CALENDAR_LINK_RIGHTS_HINT);
  });

  it("liest beide Standardrollen aus x:Authentication", async () => {
    const answer = (list: unknown[]) => [["ok", { list }, "0"]] as Invocation[];
    const result = await checkUserRights(async (calls: Invocation[]) =>
      calls[0]?.[0] === "x:Authentication/get"
        ? answer([{ defaultUserRoleIds: { b: true }, defaultGroupRoleIds: { c: true } }])
        : answer([role("b", all), role("c", {})]),
    );
    expect(result.ok && result.value).toContain(CALENDAR_LINK_RIGHTS_HINT);
  });
});
