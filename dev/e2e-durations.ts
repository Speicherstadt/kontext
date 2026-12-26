/**
 * Reads how long each end-to-end test file took from the logs of the CI into e2e/durations.json.
 *
 *   bun dev/e2e-durations.ts            # the last three green runs on main
 *   bun dev/e2e-durations.ts <run-id> …
 *
 * Needs `gh`, signed in. The slowest run counts, since runners differ. Worth doing when the parts
 * drift apart or many tests have come; a file without a number gets an estimate until then.
 */
const REPO = "repos/Speicherstadt/kontext";

const gh = async (path: string): Promise<string> => {
  const child = Bun.spawn(["gh", "api", path], { stderr: "inherit" });
  const text = await new Response(child.stdout).text();
  if ((await child.exited) !== 0) throw new Error(`gh api ${path}`);
  return text;
};

const greenRuns = async (): Promise<string[]> => {
  const path = `${REPO}/actions/workflows/ci.yml/runs?branch=main&event=push&status=success&per_page=3`;
  const { workflow_runs } = JSON.parse(await gh(path)) as { workflow_runs: { id: number }[] };
  return workflow_runs.map(({ id }) => String(id));
};

const measure = async (run: string): Promise<[string, number][]> => {
  const { jobs } = JSON.parse(await gh(`${REPO}/actions/runs/${run}/jobs?per_page=100`)) as {
    jobs: { id: number; name: string }[];
  };
  const parts = jobs.filter(({ name }) => /^End-to-end tests \(\d/.test(name));
  const logs = await Promise.all(parts.map(({ id }) => gh(`${REPO}/actions/jobs/${id}/logs`)));
  return logs
    .flatMap((log) => [...log.matchAll(/e2e-duration (\S+) ([\d.]+)/g)])
    .map(([, file, seconds]) => [file!, Math.round(Number(seconds))]);
};

const runs = process.argv.length > 2 ? process.argv.slice(2) : await greenRuns();
const measured = (await Promise.all(runs.map(measure))).flat();
if (!measured.length) throw new Error(`No durations in the logs of ${runs.join(", ")}`);
const slowest = new Map<string, number>();
for (const [file, seconds] of measured)
  slowest.set(file, Math.max(seconds, slowest.get(file) ?? 0));
const sorted = Object.fromEntries([...slowest].sort(([a], [b]) => a.localeCompare(b)));
await Bun.write("e2e/durations.json", `${JSON.stringify(sorted, null, 2)}\n`);
console.log(`${slowest.size} files from ${runs.join(", ")}`);

export {};
