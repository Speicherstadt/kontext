// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { Invocation } from "./company/management";
import {
  CALENDAR_SETTINGS_RIGHTS,
  CALENDAR_SETTINGS_RIGHTS_HINT,
  calendarSettingsRightsMessage,
  KONTEXT_SERVER_RIGHTS,
  PASSKEY_RIGHTS,
  PASSKEY_RIGHTS_HINT,
  passkeyRightsMessage,
  type Role,
} from "./stalwart-rights";
import {
  type Account,
  accountPlan,
  directoryQueriesPlan,
  ensureRole,
  ensureServerAccount,
  freeBusyPlan,
  hasApiKey,
  oauthClientPlan,
  pickDomain,
  type Request,
  rolePlan,
} from "./stalwart-setup";

const domain = { id: "d1", name: "firma.de" };

describe("the OAuth client", () => {
  it("is created with the redirect URI and the scope full", () => {
    const plan = oauthClientPlan([{ id: "x", clientId: "other" }]);
    expect(plan.calls).toEqual([
      [
        "x:OAuthClient/set",
        {
          create: {
            kontext: {
              clientId: "kontext",
              description: "Kontext",
              redirectUris: { "https://kontext.invalid/oauth": true },
              scopes: { full: true },
            },
          },
        },
        "0",
      ],
    ]);
  });

  it("gets full added when it was made before Stalwart 1.0.3", () => {
    const plan = oauthClientPlan([{ id: "b", clientId: "kontext", scopes: {} }]);
    expect(plan.calls).toEqual([
      ["x:OAuthClient/set", { update: { b: { "scopes/full": true } } }, "0"],
    ]);
  });

  it("stays as it is with full", () => {
    expect(
      oauthClientPlan([{ id: "b", clientId: "kontext", scopes: { full: true } }]).calls,
    ).toEqual([]);
  });
});

describe("directory queries", () => {
  it("are allowed and the settings reloaded", () => {
    const names = directoryQueriesPlan({ allowDirectoryQueries: false }).calls.map(([n]) => n);
    expect(names).toEqual(["x:Sharing/set", "x:Action/set"]);
  });

  it("change nothing when allowed", () => {
    expect(directoryQueriesPlan({ allowDirectoryQueries: true }).calls).toEqual([]);
  });
});

describe("free/busy", () => {
  it("is switched off server-wide, so only the calendars' sharing counts", () => {
    const { calls } = freeBusyPlan({ shareFreeBusy: true });
    expect(calls).toEqual([
      ["x:Calendar/set", { update: { singleton: { shareFreeBusy: false } } }, "0"],
      ["x:Action/set", { create: { r: { "@type": "ReloadSettings" } } }, "1"],
    ]);
  });

  it("changes nothing when off or unknown (before Stalwart 1.2)", () => {
    expect(freeBusyPlan({ shareFreeBusy: false }).calls).toEqual([]);
    expect(freeBusyPlan({}).calls).toEqual([]);
  });
});

describe("the role Kontext-Server", () => {
  const current = Object.fromEntries(KONTEXT_SERVER_RIGHTS.map((right) => [right, true]));
  const retired = {
    sysEnterpriseUpdate: true,
    sysCalendarAlarmGet: true,
    sysCalendarAlarmUpdate: true,
    sysCalendarSchedulingGet: true,
    sysCalendarSchedulingUpdate: true,
    actionInvalidateCaches: true,
  };

  it("is created inheriting User, with exactly the documented rights", () => {
    const [[, args]] = rolePlan([{ id: "b", description: "User" }], ["b"]).calls as [Invocation];
    expect(args).toEqual({
      create: {
        role: {
          description: "Kontext-Server",
          roleIds: { b: true },
          enabledPermissions: current,
        },
      },
    });
    for (const right of Object.keys(retired)) expect(current).not.toHaveProperty(right);
  });

  it("entfernt genau die sechs abgelösten Rechte und ändert beim zweiten Lauf nichts", () => {
    const enabledPermissions: Record<string, boolean> = {
      ...current,
      ...retired,
      sysRoleUpdate: true,
    };
    const role = {
      id: "f",
      description: "Kontext-Server",
      roleIds: { b: true, extra: true },
      enabledPermissions,
    };
    const plan = rolePlan([role], ["b"]);
    expect(plan.calls).toEqual([
      [
        "x:Role/set",
        {
          update: {
            f: {
              "enabledPermissions/sysEnterpriseUpdate": null,
              "enabledPermissions/sysCalendarAlarmGet": null,
              "enabledPermissions/sysCalendarAlarmUpdate": null,
              "enabledPermissions/sysCalendarSchedulingGet": null,
              "enabledPermissions/sysCalendarSchedulingUpdate": null,
              "enabledPermissions/actionInvalidateCaches": null,
            },
          },
        },
        "0",
      ],
    ]);
    expect(plan.message).toBe(
      "Rolle „Kontext-Server“ gibt es schon; entfernt: sysEnterpriseUpdate, sysCalendarAlarmGet, sysCalendarAlarmUpdate, sysCalendarSchedulingGet, sysCalendarSchedulingUpdate, actionInvalidateCaches.",
    );

    const update = plan.calls[0]![1].update as { f: Record<string, null> };
    for (const path of Object.keys(update.f))
      delete enabledPermissions[path.slice("enabledPermissions/".length)];
    const again = rolePlan([role], ["b"]);
    expect(again.calls).toEqual([]);
    expect(again.message).not.toContain("entfernt");
  });

  it("meldet nur direkt entfernte Rechte und ergänzt fehlende Rechte und Vererbung zugleich", () => {
    const role = {
      id: "f",
      description: "Kontext-Server",
      roleIds: { extra: true },
      enabledPermissions: { sysCalendarAlarmGet: true, sysRoleUpdate: true },
      disabledPermissions: { sysEnterpriseUpdate: true },
    };
    const extra = {
      id: "extra",
      description: "Zusatz",
      enabledPermissions: { actionInvalidateCaches: true },
    };
    const plan = rolePlan([extra, role], ["b"], ["impersonate"]);
    expect(plan.calls).toEqual([
      [
        "x:Role/set",
        {
          update: {
            f: {
              "enabledPermissions/impersonate": true,
              "enabledPermissions/sysCalendarAlarmGet": null,
              "roleIds/b": true,
            },
          },
        },
        "0",
      ],
    ]);
    expect(plan.message).toBe(
      "Rolle „Kontext-Server“ gibt es schon; ergänzt: impersonate, erbt User; entfernt: sysCalendarAlarmGet.",
    );
  });

  it("gets only the missing rights and the inherited role", () => {
    const enabled = Object.fromEntries(
      KONTEXT_SERVER_RIGHTS.filter((r) => r !== "impersonate").map((r) => [r, true]),
    );
    const role = { id: "f", description: "Kontext-Server", enabledPermissions: enabled };
    const plan = rolePlan([role], ["b"]);
    expect(plan.calls).toEqual([
      [
        "x:Role/set",
        { update: { f: { "enabledPermissions/impersonate": true, "roleIds/b": true } } },
        "0",
      ],
    ]);
    expect(plan.message).toContain("impersonate");
    expect(plan.message).not.toContain("entfernt");
  });

  it("stays as it is when complete", () => {
    const role = {
      id: "f",
      description: "Kontext-Server",
      roleIds: { b: true },
      enabledPermissions: current,
    };
    expect(rolePlan([role], ["b"]).calls).toEqual([]);
  });
});

describe("the domain", () => {
  it("is the only one, or the one asked for", () => {
    expect(pickDomain([domain])).toEqual({ ok: true, value: domain });
    const other = { id: "d2", name: "zweit.de" };
    expect(pickDomain([domain, other], "Zweit.de")).toEqual({ ok: true, value: other });
  });

  it("must be chosen among several, and must exist", () => {
    const several = pickDomain([domain, { id: "d2", name: "zweit.de" }]);
    expect(several.ok === false && several.error).toContain("--domain");
    expect(pickDomain([]).ok).toBe(false);
    expect(pickDomain([domain], "fehlt.de").ok).toBe(false);
  });
});

const serverAccount = (extra: Partial<Account> = {}): Account => ({
  id: "a1",
  "@type": "User",
  name: "kontext-server",
  domainId: "d1",
  roles: { "@type": "Custom", roleIds: { f: true } },
  credentials: { "0": { "@type": "Password" } },
  ...extra,
});

describe("the account kontext-server", () => {
  it("is created with the role and the password", () => {
    const [[, args]] = accountPlan(undefined, domain, "f", "pw").calls as [Invocation];
    expect(args).toMatchObject({
      create: {
        account: {
          "@type": "User",
          name: "kontext-server",
          domainId: "d1",
          roles: { "@type": "Custom", roleIds: { f: true } },
          credentials: { "0": { "@type": "Password", secret: "pw" } },
        },
      },
    });
  });

  it("gets the role when it has another one", () => {
    const account = serverAccount({ roles: { "@type": "User" } });
    expect(accountPlan(account, domain, "f", "pw").calls).toEqual([
      [
        "x:Account/set",
        { update: { a1: { roles: { "@type": "Custom", roleIds: { f: true } } } } },
        "0",
      ],
    ]);
  });

  it("stays as it is with the role", () => {
    expect(accountPlan(serverAccount(), domain, "f", "pw").calls).toEqual([]);
  });

  it("tells whether it has an API key", () => {
    expect(hasApiKey(serverAccount())).toBe(false);
    const withKey = serverAccount({
      credentials: { "0": { "@type": "Password" }, "1": { "@type": "ApiKey" } },
    });
    expect(hasApiKey(withKey)).toBe(true);
  });
});

/** A Stalwart that answers each method with the given argument object. */
const stalwart = (answers: Record<string, Record<string, unknown>>): Request =>
  vi.fn(async (calls: Invocation[]) =>
    calls.map(([name, , id]): Invocation => [name, answers[name] ?? {}, id]),
  );

describe("setting up the account and its key", () => {
  const newPassword = () => "random";

  it("creates the account and signs in as it for the key", async () => {
    const admin = stalwart({
      "x:Domain/get": { list: [domain] },
      "x:Account/get": { list: [] },
      "x:Account/set": { created: { account: { id: "a1" } } },
    });
    const asAccount = stalwart({
      "x:ApiKey/set": { created: { key: { id: "k", secret: "API_new" } } },
    });
    const requestAs = vi.fn(() => asAccount);
    const result = await ensureServerAccount(admin, requestAs, { roleId: "f", newPassword });
    expect(result).toMatchObject({ ok: true, value: { key: "API_new" } });
    expect(requestAs).toHaveBeenCalledWith("kontext-server@firma.de", "random");
  });

  it("makes no second key", async () => {
    const withKey = serverAccount({ credentials: { "1": { "@type": "ApiKey" } } });
    const admin = stalwart({
      "x:Domain/get": { list: [domain] },
      "x:Account/get": { list: [withKey] },
    });
    const requestAs = vi.fn(() => stalwart({}));
    const result = await ensureServerAccount(admin, requestAs, { roleId: "f", newPassword });
    expect(result.ok && result.value.key).toBe(undefined);
    expect(requestAs).not.toHaveBeenCalled();
  });

  it("runs again without --domain once a second domain was added", async () => {
    const withKey = serverAccount({ credentials: { "1": { "@type": "ApiKey" } } });
    const admin = stalwart({
      "x:Domain/get": { list: [domain, { id: "d2", name: "zweit.de" }] },
      "x:Account/get": { list: [withKey] },
    });
    const requestAs = vi.fn(() => stalwart({}));
    const result = await ensureServerAccount(admin, requestAs, { roleId: "f", newPassword });
    expect(result.ok).toBe(true);
    expect(requestAs).not.toHaveBeenCalled();
  });

  it("passes on Stalwart's refusal as a value", async () => {
    const admin = stalwart({
      "x:Domain/get": { list: [domain] },
      "x:Account/get": { list: [] },
      "x:Account/set": {
        notCreated: { account: { type: "invalidProperties", description: "Nein" } },
      },
    });
    const result = await ensureServerAccount(admin, vi.fn(), { roleId: "f", newPassword });
    expect(result).toEqual({ ok: false, error: "Konto kontext-server@firma.de: Nein" });
  });
});

/**
 * Stalwart's admin may only grant rights it holds itself (validate_role and can_grant_permissions
 * in crates/jmap/src/registry/mapping/principal.rs, crates/common/src/auth/permissions.rs); on a
 * Stalwart updated from before 1.0.2 its role lacks the encryption rights (CHANGELOG.md, 1.0.2).
 */
const adminWithoutEncryptionRights = (roles: unknown[]) => {
  const sets: Record<string, unknown>[] = [];
  const refusal = {
    type: "forbidden",
    description: "You are not authorized to grant permissions: sysEncryptionGet",
  };
  const answer = (args: Record<string, unknown>): Record<string, unknown> => {
    sets.push(args);
    const refused = /sysEncryption|sysExternalPublicKey/.test(JSON.stringify(args));
    if (args.create)
      return refused ? { notCreated: { role: refusal } } : { created: { role: { id: "f" } } };
    return refused ? { notUpdated: { f: refusal } } : { updated: { f: null } };
  };
  const request: Request = vi.fn(async (calls: Invocation[]) =>
    calls.map(([name, args, id]): Invocation => {
      if (name === "x:Authentication/get")
        return [name, { list: [{ defaultUserRoleIds: { b: true } }] }, id];
      if (name === "x:Role/get") return [name, { list: roles }, id];
      return [name, name === "x:Role/set" ? answer(args) : {}, id];
    }),
  );
  return { request, sets };
};

describe("the role on a Stalwart updated from before 1.0.2", () => {
  it("gets every other right and a hint instead of stopping the setup", async () => {
    const role = {
      id: "f",
      description: "Kontext-Server",
      roleIds: { b: true },
      enabledPermissions: { sysAccountGet: true, sysRoleGet: true },
    };
    const { request, sets } = adminWithoutEncryptionRights([role]);
    const result = await ensureRole(request);
    expect(result).toMatchObject({ ok: true, value: { id: "f" } });
    expect(result.ok && result.value.message).toContain("1.0.2");
    expect(JSON.stringify(sets.at(-1))).toContain("enabledPermissions/impersonate");
  });

  it("is still created on a first setup", async () => {
    const { request } = adminWithoutEncryptionRights([]);
    const result = await ensureRole(request);
    expect(result).toMatchObject({ ok: true, value: { id: "f" } });
    expect(result.ok && result.value.message).toContain("1.0.2");
  });

  it("asks with fewer rights only after a refusal and stops at the first that works", async () => {
    const { request, sets } = adminWithoutEncryptionRights([]);
    await ensureRole(request);
    const refused = (args: unknown) =>
      /sysEncryption|sysExternalPublicKey/.test(JSON.stringify(args));
    expect(sets.length).toBeGreaterThan(1);
    expect(sets.slice(0, -1).every(refused)).toBe(true);
    expect(refused(sets.at(-1))).toBe(false);
  });
});

describe("the role when the admin may not grant the rights for deleted items", () => {
  it("keeps the encryption rights and says what is missing", async () => {
    const sets: Record<string, unknown>[] = [];
    const refusal = {
      type: "forbidden",
      description: "You are not authorized to grant permissions: sysArchivedItemGet",
    };
    const request: Request = vi.fn(async (calls: Invocation[]) =>
      calls.map(([name, args, id]): Invocation => {
        if (name === "x:Authentication/get")
          return [name, { list: [{ defaultUserRoleIds: { b: true } }] }, id];
        if (name === "x:Role/get") return [name, { list: [] }, id];
        if (name !== "x:Role/set") return [name, {}, id];
        sets.push(args);
        const refused = /sysArchivedItem|sysDataRetention/.test(JSON.stringify(args));
        return [
          name,
          refused ? { notCreated: { role: refusal } } : { created: { role: { id: "f" } } },
          id,
        ];
      }),
    );
    const result = await ensureRole(request);
    expect(result).toMatchObject({ ok: true, value: { id: "f" } });
    expect(result.ok && result.value.message).toContain("gelöschte Elemente");
    expect(sets).toHaveLength(2);
    expect(JSON.stringify(sets.at(-1))).toContain("sysEncryptionGet");
  });
});

describe("the role when the admin may not grant the Exchange rights (before Stalwart 1.2)", () => {
  it("keeps the encryption and archive rights and says what is missing", async () => {
    const sets: Record<string, unknown>[] = [];
    const refusal = {
      type: "forbidden",
      description: "You are not authorized to grant permissions: sysExchangeGet",
    };
    const request: Request = vi.fn(async (calls: Invocation[]) =>
      calls.map(([name, args, id]): Invocation => {
        if (name === "x:Authentication/get")
          return [name, { list: [{ defaultUserRoleIds: { b: true } }] }, id];
        if (name === "x:Role/get") return [name, { list: [] }, id];
        if (name !== "x:Role/set") return [name, {}, id];
        sets.push(args);
        const refused = /sysExchange/.test(JSON.stringify(args));
        return [
          name,
          refused ? { notCreated: { role: refusal } } : { created: { role: { id: "f" } } },
          id,
        ];
      }),
    );
    const result = await ensureRole(request);
    expect(result).toMatchObject({ ok: true, value: { id: "f" } });
    expect(result.ok && result.value.message).toContain("sysExchangeGet");
    expect(JSON.stringify(sets.at(-1))).toContain("sysEncryptionGet");
    expect(JSON.stringify(sets.at(-1))).toContain("sysArchivedItemGet");
  });
});

describe("the role when the admin may not grant the branding rights (before Stalwart 1.2.4)", () => {
  it("keeps every other right and says what is missing", async () => {
    const sets: Record<string, unknown>[] = [];
    const refusal = {
      type: "forbidden",
      description: "You are not authorized to grant permissions: sysBrandingGet, sysBrandingUpdate",
    };
    const request: Request = vi.fn(async (calls: Invocation[]) =>
      calls.map(([name, args, id]): Invocation => {
        if (name === "x:Authentication/get")
          return [name, { list: [{ defaultUserRoleIds: { b: true } }] }, id];
        if (name === "x:Role/get") return [name, { list: [] }, id];
        if (name !== "x:Role/set") return [name, {}, id];
        sets.push(args);
        const refused = /sysBranding/.test(JSON.stringify(args));
        return [
          name,
          refused ? { notCreated: { role: refusal } } : { created: { role: { id: "f" } } },
          id,
        ];
      }),
    );
    const result = await ensureRole(request);
    expect(result).toMatchObject({ ok: true, value: { id: "f" } });
    expect(result.ok && result.value.message).toContain("sysBrandingGet");
    const granted = JSON.stringify(sets.at(-1));
    for (const right of ["sysEncryptionGet", "sysArchivedItemGet", "sysExchangeGet"])
      expect(granted).toContain(right);
  });
});

describe("the role on a Stalwart updated from before 1.2 straight to 1.2.4", () => {
  it("leaves out the Exchange and the branding rights together, keeps the rest and gives both hints", async () => {
    const sets: Record<string, unknown>[] = [];
    // build_set_error in crates/jmap/src/registry/mapping/principal.rs names what the admin lacks.
    const refusal = (rights: string[]) => ({
      type: "forbidden",
      description: `You are not authorized to grant permissions: ${rights.join(", ")}`,
    });
    const request: Request = vi.fn(async (calls: Invocation[]) =>
      calls.map(([name, args, id]): Invocation => {
        if (name === "x:Authentication/get")
          return [name, { list: [{ defaultUserRoleIds: { b: true } }] }, id];
        if (name === "x:Role/get") return [name, { list: [] }, id];
        if (name !== "x:Role/set") return [name, {}, id];
        sets.push(args);
        const lacking = JSON.stringify(args).match(/sys(Exchange|Branding)\w+/g);
        return [
          name,
          lacking ? { notCreated: { role: refusal(lacking) } } : { created: { role: { id: "f" } } },
          id,
        ];
      }),
    );
    const result = await ensureRole(request);
    expect(result).toMatchObject({ ok: true, value: { id: "f" } });
    const created = sets.at(-1)?.create as
      | { role: { enabledPermissions: Record<string, true> } }
      | undefined;
    const granted = Object.keys(created?.role.enabledPermissions ?? {});
    // By hand: the documented rights (docs/installation-company-admin.md) without the two groups of two.
    expect(granted).toHaveLength(51 - 4);
    for (const right of ["sysEncryptionGet", "actionReloadSettings", "sysArchivedItemGet"])
      expect(granted).toContain(right);
    const message = result.ok ? result.value.message : "";
    expect(message).toContain("sysExchangeGet");
    expect(message).toContain("sysBrandingGet");
    expect(message).not.toContain("Verschlüsselung");
    expect(message).not.toContain("gelöschte Elemente");
  });
});

describe("the passkey rights of new users", () => {
  const all = Object.fromEntries(PASSKEY_RIGHTS.map((right) => [right, true]));

  it("are there on a new Stalwart 1.1.0, whose User role has them", () => {
    const roles = [
      { id: "b", description: "User", enabledPermissions: { ...all, emailSend: true } },
    ];
    expect(passkeyRightsMessage(roles, ["b"])).not.toBe(PASSKEY_RIGHTS_HINT);
  });

  it("count when inherited from another role", () => {
    const roles = [
      { id: "b", description: "User", roleIds: { p: true } },
      { id: "p", description: "Passkeys", enabledPermissions: all },
    ];
    expect(passkeyRightsMessage(roles, ["b"])).not.toBe(PASSKEY_RIGHTS_HINT);
  });

  it("are missing on a server updated from before 1.1.0: the admin gets the hint", () => {
    const roles = [{ id: "b", description: "User", enabledPermissions: { emailSend: true } }];
    expect(passkeyRightsMessage(roles, ["b"])).toBe(PASSKEY_RIGHTS_HINT);
  });

  it("are missing when a role disables them, as Stalwart takes disabled ones away (PermissionsGroup::finalize)", () => {
    const roles: Role[] = [
      {
        id: "b",
        description: "User",
        roleIds: { p: true },
        disabledPermissions: { sysPasskeyCreate: true },
      },
      { id: "p", description: "Passkeys", enabledPermissions: all },
    ];
    expect(passkeyRightsMessage(roles, ["b"])).toBe(PASSKEY_RIGHTS_HINT);
  });

  it("do not loop on roles that inherit each other", () => {
    const roles: Role[] = [
      { id: "a", description: "A", roleIds: { b: true } },
      { id: "b", description: "B", roleIds: { a: true } },
    ];
    expect(passkeyRightsMessage(roles, ["a"])).toBe(PASSKEY_RIGHTS_HINT);
  });
});

describe("Arbeitszeiten-Rechte der Standardrolle", () => {
  const all = Object.fromEntries(CALENDAR_SETTINGS_RIGHTS.map((right) => [right, true]));

  it("meldet erlaubt, wenn beide Rechte gesetzt sind", () => {
    const roles = [{ id: "b", description: "User", enabledPermissions: all }];
    expect(calendarSettingsRightsMessage(roles, ["b"])).not.toBe(CALENDAR_SETTINGS_RIGHTS_HINT);
  });

  it("meldet Hinweis, wenn die Rechte fehlen", () => {
    const roles = [{ id: "b", description: "User", enabledPermissions: { emailSend: true } }];
    expect(calendarSettingsRightsMessage(roles, ["b"])).toBe(CALENDAR_SETTINGS_RIGHTS_HINT);
  });
});

/**
 * A Stalwart older than STALWART_VERSION does not know every right Kontext asks for and refuses
 * it as invalidPatch on `enabledPermissions` (Map::patch in crates/registry/src/types/map.rs,
 * From<PatchError> in crates/jmap-proto/src/error/set.rs of stalwartlabs/stalwart v1.2.3): on
 * create the whole map ("Invalid key …"), on update the one right ("Invalid value …").
 */
const olderStalwart = (roles: unknown[], refusal: Record<string, unknown>) =>
  vi.fn(async (calls: Invocation[]) =>
    calls.map(([name, args, id]): Invocation => {
      if (name === "x:Authentication/get")
        return [name, { list: [{ defaultUserRoleIds: { b: true } }] }, id];
      if (name === "x:Role/get") return [name, { list: roles }, id];
      if (name !== "x:Role/set") return [name, {}, id];
      return [
        name,
        args.create ? { notCreated: { role: refusal } } : { notUpdated: { f: refusal } },
        id,
      ];
    }),
  ) as Request;

describe("the role on a Stalwart older than the version Kontext asks for", () => {
  const says = (message: string) => {
    expect(message).toContain("Rolle „Kontext-Server“");
    expect(message).toContain("STALWART_VERSION");
    expect(message).toContain("deploy/.env.example");
    expect(message).toContain("docs/installation-updates.md");
    expect(message).not.toContain("Invalid");
  };

  it("says to update Stalwart first when it refuses to create the role", async () => {
    const refusal = {
      type: "invalidPatch",
      description: "Invalid key for object property",
      properties: ["enabledPermissions"],
    };
    const result = await ensureRole(olderStalwart([], refusal));
    expect(result.ok).toBe(false);
    says(result.ok ? "" : result.error);
  });

  it("says the same when it refuses a new right for the existing role", async () => {
    const role = { id: "f", description: "Kontext-Server", roleIds: { b: true } };
    const refusal = {
      type: "invalidPatch",
      description: "Invalid value for object property",
      properties: ["enabledPermissions/sysBrandingGet"],
    };
    const result = await ensureRole(olderStalwart([role], refusal));
    expect(result.ok).toBe(false);
    says(result.ok ? "" : result.error);
  });

  it("passes on any other refusal in Stalwart's words", async () => {
    const refusal = {
      type: "invalidPatch",
      description: "Invalid key for object property",
      properties: ["roleIds"],
    };
    const request = olderStalwart([], refusal);
    const result = await ensureRole(request);
    expect(result).toEqual({
      ok: false,
      error: "Rolle „Kontext-Server“: Invalid key for object property",
    });
    // Keine Weigerung wegen Rechten: kein zweiter Versuch mit weniger Rechten.
    const roleSets = vi
      .mocked(request)
      .mock.calls.filter(([calls]) => calls[0]?.[0] === "x:Role/set");
    expect(roleSets).toHaveLength(1);
  });
});
