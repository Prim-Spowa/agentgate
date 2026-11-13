import { readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { parseCoverage } from "./coverage.js";
import { findFiles } from "./glob.js";
import { guessFramework, mergeAttempts, parseJUnit } from "./junit.js";
import type { CommandRun, CoverageMap, TestCase } from "./types.js";
import type { Inputs } from "./inputs.js";

const MAX_REPORT_BYTES = 50 * 1024 * 1024;

function read(path: string): string | null {
  try {
    const buf = readFileSync(path);
    return buf.length > MAX_REPORT_BYTES ? null : buf.toString("utf8");
  } catch {
    return null;
  }
}

export function readTestReports(root: string, globs: string[]): TestCase[] {
  const out: TestCase[] = [];
  for (const f of findFiles(root, globs)) {
    const xml = read(join(root, f));
    if (!xml || !/<testsuite[\s>]/.test(xml)) continue;
    out.push(...parseJUnit(xml, guessFramework(f, xml)));
  }
  return out;
}

export function readCoverageReports(root: string, globs: string[]): { map: CoverageMap; files: string[] } {
  const map: CoverageMap = new Map();
  const files = findFiles(root, globs);
  for (const f of files) {
    const content = read(join(root, f));
    if (content) parseCoverage(f, content, map);
  }
  return { map, files };
}

export type Exec = (command: string, cwd: string) => number;

const shellExec: Exec = (command, cwd) => {
  const r = spawnSync(command, { cwd, shell: true, stdio: "inherit", env: process.env });
  return r.status ?? 1;
};

/**
 * Lance les commandes de test. Une commande en échec est relancée (flaky-retries) :
 * un test rouge puis vert sans changement de code est un test fragile.
 */
export function runAndCollect(
  inputs: Pick<Inputs, "commands" | "junitReports" | "flakyRetries">,
  root: string,
  exec: Exec = shellExec,
  onStart: (label: string, attempt: number) => void = () => {},
): { tests: TestCase[]; runs: CommandRun[] } {
  const rounds: TestCase[][] = [];
  const runs: CommandRun[] = [];
  for (const { label, command } of inputs.commands) {
    let attempts = 0;
    let exitCode = 0;
    do {
      attempts++;
      onStart(label, attempts);
      exitCode = exec(command, root);
      rounds.push(readTestReports(root, inputs.junitReports));
    } while (exitCode !== 0 && attempts <= inputs.flakyRetries);
    runs.push({ label, command, attempts, exitCode });
  }
  if (!inputs.commands.length) rounds.push(readTestReports(root, inputs.junitReports));
  return { tests: mergeAttempts(rounds), runs };
}
