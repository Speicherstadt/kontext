import { spawnSync } from "node:child_process";
import { build } from "vite";

/** Das Modul mit allem, was es einbindet, als ein Skript; Node liest hier kein TypeScript. */
const scriptOf = async (module: string) => {
  const built = await build({
    configFile: false,
    logLevel: "silent",
    build: { ssr: module, write: false, rolldownOptions: { output: { format: "cjs" } } },
  });
  if (!("output" in built)) throw new Error(`${module} gives no single script`);
  return built.output[0].code;
};

/**
 * Was die Funktion `name` aus `module` für `input` ergibt (als JSON gelesen), wenn sie höchstens
 * `megabytes` MB Heap belegen darf; braucht sie mehr, wirft der Aufruf. Für Tests, die prüfen, dass
 * ein Leser nicht alles auf einmal hält. Nicht `heapUsed` davor und danach: Das zählt Müll mit, und
 * wann V8 den wegräumt, hängt vom Rechner ab. An der Grenze räumt V8 erst auf.
 *
 * Ein eigener Prozess, kein Worker: Dessen `resourceLimits` gelten nicht, sobald der Prozess selbst
 * mit `--max-old-space-size` läuft, etwa aus NODE_OPTIONS.
 */
export const inSmallHeap = async (
  module: string,
  name: string,
  input: Uint8Array,
  megabytes: number,
): Promise<unknown> => {
  if (process.versions.bun) throw new Error("Bun has no heap limit, run the tests with Node");
  const run = `
    const input = new Uint8Array(require("node:fs").readFileSync(0));
    process.stdout.write(JSON.stringify(module.exports[${JSON.stringify(name)}](input)));`;
  const { status, signal, error, stdout, stderr } = spawnSync(
    process.execPath,
    [`--max-old-space-size=${megabytes}`, "-e", `${await scriptOf(module)}\n${run}`],
    { input, encoding: "utf8", env: { ...process.env, NODE_OPTIONS: "" } },
  );
  if (status !== 0) {
    throw new Error(`${name} failed (${signal ?? status}): ${stderr}`, { cause: error });
  }
  return JSON.parse(stdout);
};
