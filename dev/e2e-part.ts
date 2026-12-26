/**
 * Runs one part of the end-to-end tests as the CI does: its lanes next to each other, each a whole
 * setup of its own (e2e/lane.ts), with the files dealt out by duration (e2e/split.ts).
 *
 *   bun run e2e:part --part 1/6                    # two lanes
 *   bun run e2e:part --part 1/6 --lanes 1 -- --retries=0
 *
 * What follows `--` goes to Playwright. The app must be built (`bun run e2e:part` does it).
 */
import { readdirSync } from "node:fs";
import { parseArgs } from "node:util";
import measured from "../e2e/durations.json";
import { dealOut, lanesOfPart } from "../e2e/split";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    part: { type: "string", default: "1/1" },
    lanes: { type: "string", default: "2" },
    /** Below playwright-report/ and test-results/, for several runs in one job. */
    out: { type: "string", default: "" },
  },
});

const specs = readdirSync("e2e").filter((name) => name.endsWith(".spec.ts"));
const { total, indexes } = lanesOfPart(values.part, Number(values.lanes));
const dealt = dealOut(specs, total, measured);

/** Each line with its lane; GitHub reads its commands (::error …) only at the start of a line. */
const print = async (lane: number, output: ReadableStream<Uint8Array>) => {
  const decoder = new TextDecoderStream() as unknown as TransformStream<Uint8Array, string>;
  // let: der angefangene Rest einer Zeile, bis ihr Ende kommt.
  let rest = "";
  for await (const text of output.pipeThrough(decoder)) {
    const lines = (rest + text).split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) console.log(line.startsWith("::") ? line : `[${lane}] ${line}`);
  }
  if (rest) console.log(`[${lane}] ${rest}`);
};

const runLane = async (index: number, lane: number): Promise<number> => {
  const { files, seconds } = dealt[index]!;
  if (!files.length) return 0;
  const folder = `${values.out ? `${values.out}-` : ""}lane-${lane}`;
  console.log(`[${lane}] ${files.length} files, about ${Math.round(seconds)} s`);
  const child = Bun.spawn(
    [
      "bunx",
      "playwright",
      "test",
      "--project=desktop",
      "--project=phone",
      "--project=pwa",
      // A file with nothing but pictures for the docs has no test here.
      "--pass-with-no-tests",
      `--output=test-results/${folder}`,
      ...positionals,
      ...files.map((file) => `e2e/${file}`),
    ],
    {
      env: {
        ...process.env,
        E2E_BUILT: "1",
        E2E_LANE: String(lane),
        PLAYWRIGHT_HTML_OUTPUT_DIR: `playwright-report/${folder}`,
      },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  await Promise.all([print(lane, child.stdout), print(lane, child.stderr)]);
  return child.exited;
};

/** Once before the lanes start: two downloads at a time would write the same file. */
for (const script of ["dev/stalwart.ts", "dev/livekit.ts"])
  if ((await Bun.spawn(["bun", script, "--install"], { stdout: "inherit" }).exited) !== 0)
    process.exit(1);

const codes = await Promise.all(indexes.map(runLane));
process.exit(codes.find((code) => code !== 0) ?? 0);
