/**
 * Notausgang: Schaltet die Pflicht zur zweiten Stufe aus, wenn auch die Firmenverwaltung nicht mehr
 * hineinkommt. Gilt sofort, ohne Neustart; die eingerichteten Codes und Passkeys bleiben. In Stalwart
 * abgelaufene Passwörter (second-step-duty/expiry.ts) gelten danach wieder, auch wenn Kontext nicht läuft.
 *
 *   docker compose -f deploy/compose.yaml exec kontext bun server/second-step-off.ts
 *   docker compose -f deploy/compose.yaml run --rm kontext bun server/second-step-off.ts   # steht Kontext
 *   podman exec -it kontext bun server/second-step-off.ts            # Quadlet
 *
 * Steht danach im Protokoll der Firmenverwaltung. Mit --show nur der Stand, ohne etwas zu ändern.
 */
import { parseArgs } from "node:util";
import { createAuditLog } from "./company/audit-log";
import { createManagement, createRequest } from "./company/management";
import { openDatabase } from "./db";
import { createExpiry } from "./second-step-duty/expiry";
import { turnOffDuty } from "./second-step-duty/off";

const { values: args } = parseArgs({ options: { show: { type: "boolean", default: false } } });
const key = process.env.STALWART_ADMIN_KEY;
const stalwart = process.env.STALWART_URL ?? "http://127.0.0.1:18080";
const path = process.env.DATABASE_PATH ?? ".dev/kontext.db";

if (!(await Bun.file(path).exists())) {
  console.error(`Fehler: Die Datenbank ${path} gibt es nicht. DATABASE_PATH prüfen.`);
  process.exit(1);
}
const db = openDatabase(path);
const expiry = key
  ? createExpiry({ management: createManagement(createRequest(stalwart, key)) })
  : null;
try {
  console.log(await turnOffDuty({ db, audit: createAuditLog(db), show: args.show, expiry }));
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
