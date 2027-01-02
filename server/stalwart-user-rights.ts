/**
 * Was Benutzer und Gruppen mit ihren Standardrollen dürfen, für server/setup-stalwart.ts: Ein vor
 * einer neuen Stalwart-Version eingerichteter Server behält seine Rollen ohne deren Rechte.
 */
import type { Result } from "./company/accounts";
import { type Role, userRightsMessage } from "./stalwart-rights";
import { getList, type Request } from "./stalwart-setup";

type DefaultRoles = {
  defaultUserRoleIds?: Record<string, boolean>;
  defaultGroupRoleIds?: Record<string, boolean>;
};

/** Liest die Standardrollen und sagt, was sie nicht erlauben; ändert nichts. */
export const checkUserRights = async (request: Request): Promise<Result<string>> => {
  const [auth] = await getList<DefaultRoles>(request, [
    "x:Authentication/get",
    { ids: ["singleton"], properties: ["defaultUserRoleIds", "defaultGroupRoleIds"] },
    "0",
  ]);
  const roles = await getList<Role>(request, [
    "x:Role/get",
    {
      ids: null,
      properties: ["description", "roleIds", "enabledPermissions", "disabledPermissions"],
    },
    "0",
  ]);
  const value = userRightsMessage(
    roles,
    Object.keys(auth?.defaultUserRoleIds ?? {}),
    Object.keys(auth?.defaultGroupRoleIds ?? {}),
  );
  return { ok: true, value };
};
