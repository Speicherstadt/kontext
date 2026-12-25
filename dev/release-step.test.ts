/**
 * Der Job `deploy-version` aus release.yml gegen ein lokales Bare-Repo: Er läuft sonst nur beim
 * Release. Geprüft sind seine `run`-Schritte, so wie sie in der Datei stehen.
 */
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { removeTempDir } from "./temp-dir";

const root = resolve(__dirname, "..");
const TAG = "v9.8.7";
const CHANGELOG =
  "# Changelog\n\n## Unreleased\n\n- Mail: new.\n\n## 9.8.6 – 2026-12-01\n\n- Old.\n";

const steps = () => {
  const job = readFileSync(join(root, ".github/workflows/release.yml"), "utf8")
    .split(/^ {2}deploy-version:\n/m)[1]!
    .split(/^ {2}\S/m)[0]!;
  return [...job.matchAll(/^ {8}run: \|\n((?: {10}.*\n|\n)+)/gm)].map(([, script]) =>
    script!.replace(/^ {10}/gm, ""),
  );
};

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) removeTempDir(dir);
});

/** origin mit main und Tag, dazu `source` zum Weiterarbeiten und `runner`, flach wie actions/checkout. */
const setup = (taggedChangelog: string | null) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "release-step-")));
  dirs.push(dir);
  const source = join(dir, "source");
  const runner = join(dir, "runner");
  const env = {
    PATH: process.env.PATH,
    HOME: dir,
    GIT_CONFIG_NOSYSTEM: "1",
    GITHUB_REF_NAME: TAG,
    RUNNER_TEMP: dir,
  };
  const bash = (cwd: string, script: string) => {
    const { status, stdout, stderr } = spawnSync("bash", ["-e", "-c", script], {
      cwd,
      env,
      encoding: "utf8",
    });
    return { status, output: `${stdout}${stderr}` };
  };
  const git = (cwd: string, script: string) => {
    const { status, output } = bash(cwd, script);
    if (status !== 0) throw new Error(output);
    return output;
  };
  git(dir, "git config --global user.name t; git config --global user.email t@example.test");
  git(dir, "git init -q --bare -b main origin.git; git init -q -b main source");
  mkdirSync(join(source, "dev"));
  cpSync(join(root, "dev/changelog.ts"), join(source, "dev/changelog.ts"));
  cpSync(join(root, "deploy/.env.example"), join(source, "deploy/.env.example"));
  cpSync(
    join(root, "deploy/quadlet/kontext.container"),
    join(source, "deploy/quadlet/kontext.container"),
  );
  if (taggedChangelog !== null) writeFileSync(join(source, "CHANGELOG.md"), taggedChangelog);
  git(source, `git add .; git commit -qm release; git tag ${TAG}`);
  writeFileSync(join(source, "CHANGELOG.md"), CHANGELOG);
  git(source, "git add .; git commit -qm danach --allow-empty");
  git(source, "git remote add origin ../origin.git; git push -q origin main --tags");
  git(dir, `git clone -q --depth 1 --no-tags "file://${dir}/origin.git" runner`);
  const release = () => {
    for (const script of steps()) {
      const result = bash(runner, script);
      if (result.status !== 0) return result;
    }
    return { status: 0, output: "" };
  };
  const onMain = (path: string) => git(dir, `git --git-dir=origin.git show main:${path}`);
  return { source, runner, git, release, onMain };
};

describe("release.yml, deploy-version", () => {
  it("setzt die Version in deploy/ und gibt dem CHANGELOG seinen Abschnitt, auch beim zweiten Lauf nur einmal", () => {
    const { release, onMain } = setup(CHANGELOG);
    expect(release()).toMatchObject({ status: 0 });
    expect(release()).toMatchObject({ status: 0 });
    expect(onMain("deploy/.env.example")).toContain("KONTEXT_VERSION=9.8.7\n");
    expect(onMain("deploy/quadlet/kontext.container")).toContain("tristanteu/kontext:9.8.7\n");
    expect(onMain("CHANGELOG.md").match(/^## .*$/gm)).toEqual([
      "## Unreleased",
      expect.stringMatching(/^## 9\.8\.7 – \d{4}-\d{2}-\d{2}$/),
      "## 9.8.6 – 2026-12-01",
    ]);
  });

  it.each([
    ["dem Tag das CHANGELOG fehlt", null],
    ["das CHANGELOG des Tags kein „Unreleased“ hat", "# Changelog\n"],
  ])("setzt die Version in deploy/ auch, wenn %s", (_, tagged) => {
    const { release, onMain } = setup(tagged);
    expect(release()).toMatchObject({ status: 0 });
    expect(onMain("deploy/.env.example")).toContain("KONTEXT_VERSION=9.8.7\n");
    expect(onMain("CHANGELOG.md")).toBe(CHANGELOG);
  });

  it("nimmt mit, was zwischen Holen und Pushen auf main kam", () => {
    const { source, runner, git, release, onMain } = setup(CHANGELOG);
    writeFileSync(
      join(source, "CHANGELOG.md"),
      CHANGELOG.replace("- Mail: new.", "- Later.\n- Mail: new."),
    );
    git(source, "git commit -qam gleichzeitig");
    // Vor dem ersten Push des Jobs kommt der andere durch.
    const hook = join(runner, ".git/hooks/pre-push");
    mkdirSync(join(runner, ".git/hooks"), { recursive: true });
    writeFileSync(
      hook,
      `#!/bin/sh\nunset GIT_DIR\nrm "$0"\ncd "${source}" && git push -q origin main\n`,
    );
    chmodSync(hook, 0o755);
    expect(release()).toMatchObject({ status: 0 });
    expect(onMain("deploy/.env.example")).toContain("KONTEXT_VERSION=9.8.7\n");
    expect(onMain("CHANGELOG.md")).toMatch(
      /## Unreleased\n\n- Later\.\n\n## 9\.8\.7 – \S+\n\n- Mail: new\.\n/,
    );
  });
});
