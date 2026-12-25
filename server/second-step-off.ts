/**
 * Notausgang: Schaltet die Pflicht zur zweiten Stufe aus, wenn auch die Firmenverwaltung nicht mehr
 * hineinkommt. Gilt sofort, ohne Neustart; die eingerichteten Codes und Passkeys bleiben.
 *
 *   docker compose -f deploy/compose.yaml exec kontext bun server/second-step-off.ts
 *   podman exec -it kontext bun server/second-step-off.ts            # Quadlet
 *
 * Steht danach im Protokoll der Firmenverwaltung. Mit --show nur der Stand, ohne etwas zu ändern.
 */
import { parseArgs } from "node:util";
import { createAuditLog } from "./company/audit-log";
import { openDatabase } from "./db";
import { turnOffDuty } from "./second-step-duty/off";

const { values: args } = parseArgs({ options: { show: { type: "boolean", default: false } } });
const path = process.env.DATABASE_PATH ?? ".dev/kontext.db";

if (!(await Bun.file(path).exists())) {
  console.error(`Fehler: Die Datenbank ${path} gibt es nicht. DATABASE_PATH prüfen.`);
  process.exit(1);
}
const db = openDatabase(path);
console.log(await turnOffDuty({ db, audit: createAuditLog(db), show: args.show }));
