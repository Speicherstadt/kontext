/** App-Name und Symbol in der Firmenverwaltung (server/company/app-identity.ts). */
import { APP_COLORS, type AppColor, type AppIdentity } from "@/lib/app-identity";
import { m } from "@/paraglide/messages";

export const APP_COLOR_NAMES: Record<AppColor, () => string> = {
  gray: m.category_color_gray,
  red: m.category_color_red,
  orange: m.category_color_orange,
  yellow: m.category_color_yellow,
  green: m.category_color_green,
  teal: m.category_color_teal,
  blue: m.category_color_blue,
  violet: m.category_color_violet,
  pink: m.calendar_color_pink,
};

/** Die Farbe beim Namen, auch in einem Protokoll aus einer anderen Version. */
export const appColorText = (color: string): string =>
  APP_COLORS.some((known) => known === color) ? APP_COLOR_NAMES[color as AppColor]() : color;

export const saveAppIdentity = async (identity: AppIdentity): Promise<AppIdentity> => {
  const response = await fetch("/api/company/app", {
    method: "PUT",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(identity),
  });
  const result = (await response.json().catch(() => ({}))) as AppIdentity & { error?: string };
  if (!response.ok) throw new Error(result.error ?? String(response.status));
  return result;
};
