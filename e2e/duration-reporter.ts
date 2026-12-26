/** Writes how long each file took into the log; dev/e2e-durations.ts reads it from there. */
import { basename } from "node:path";
import type { Reporter, TestCase, TestResult } from "@playwright/test/reporter";

export default class DurationReporter implements Reporter {
  private readonly files = new Map<string, number>();

  onTestEnd(test: TestCase, result: TestResult) {
    // A repeated attempt says how long the test takes when it works.
    if (result.status !== "passed") return;
    const file = basename(test.location.file);
    this.files.set(file, (this.files.get(file) ?? 0) + result.duration / 1000);
  }

  onEnd() {
    for (const [file, seconds] of this.files)
      console.log(`e2e-duration ${file} ${seconds.toFixed(1)}`);
  }

  printsToStdio = () => false;
}
