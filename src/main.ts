import { resolve } from "node:path";
import { detectAgent } from "./agent.js";
import { readCoverageReports, runAndCollect, type Exec } from "./collect.js";
import { diffCoverage, globalCoverage } from "./coverage.js";
import { analyzeDiff } from "./diff.js";
import { GitHub, log, readContext, setOutput, writeSummary } from "./github.js";
import { readInputs } from "./inputs.js";
import { MARKER, renderReport, type ReportData } from "./report.js";
import { evaluate, verdict } from "./rules.js";
import type { AgentDetection, DiffAnalysis, DiffCoverage } from "./types.js";

export interface RunDeps {
  env?: NodeJS.ProcessEnv;
  fetchFn?: typeof fetch;
  exec?: Exec;
}

/** Retourne le code de sortie du processus. */
export async function run(deps: RunDeps = {}): Promise<number> {
  const env = deps.env ?? process.env;
  const inputs = readInputs(env);
  const ctx = readContext(env);
  const gh = new GitHub(inputs.token, ctx, deps.fetchFn);
  const root = resolve(env.GITHUB_WORKSPACE ?? process.cwd(), inputs.workingDirectory);

  let agent: AgentDetection = { isAgent: false, reasons: [] };
  let diff: DiffAnalysis | null = null;

  if (ctx.pr) {
    if (!inputs.token) throw new Error("Aucun jeton GitHub : renseigne l'entrée github-token.");
    const [files, commits] = await Promise.all([gh.changedFiles(ctx.pr.number), gh.commitMessages(ctx.pr.number)]);
    agent = detectAgent(ctx.pr, commits, {
      authors: inputs.agentAuthors,
      labels: inputs.agentLabels,
      branchPrefixes: inputs.agentBranchPrefixes,
    });
    diff = analyzeDiff(files);
    log.info(agent.isAgent ? `PR d'agent : ${agent.reasons.join(" ; ")}` : "PR non identifiée comme écrite par un agent.");
  } else {
    log.warning("Aucune pull request dans l'événement : seules les règles sur les résultats de tests sont évaluées.");
  }

  const base = { mode: inputs.mode, agent, applyTo: inputs.applyTo, sha: ctx.pr?.sha } as const;

  // PR humaine et apply-to: agents : on ne lance rien et on ne bloque rien.
  if (ctx.pr && inputs.applyTo === "agents" && !agent.isAgent) {
    const report = renderReport({ ...base, verdict: "skipped", rules: [], tests: [], diff, diffCov: null, globalCov: null, runs: [] });
    writeSummary(report, env);
    setOutput("verdict", "skipped", env);
    setOutput("is-agent", "false", env);
    log.info("AgentGate : PR non contrôlée (apply-to: agents).");
    return 0;
  }

  const { tests, runs } = runAndCollect(inputs, root, deps.exec, (label, attempt) =>
    log.info(attempt === 1 ? `▶ Tests ${label}` : `↻ Tests ${label} : relance n° ${attempt - 1} pour repérer les tests fragiles`),
  );
  const cov = readCoverageReports(root, inputs.coverageReports);
  const diffCov: DiffCoverage | null = diff && cov.files.length ? diffCoverage(cov.map, diff.addedLines) : null;
  const globalCov = globalCoverage(cov.map);

  const rules = evaluate(
    {
      tests,
      diff,
      diffCov,
      globalCov,
      hasCoverageReports: cov.files.length > 0,
      failedCommands: runs.filter((r) => r.exitCode !== 0).map((r) => r.label),
    },
    {
      requireTests: inputs.requireTests,
      failOnDisabled: inputs.failOnDisabled,
      failOnFlaky: inputs.failOnFlaky,
      minDiffCoverage: inputs.minDiffCoverage,
      minCoverage: inputs.minCoverage,
    },
  );
  const v = verdict(rules);
  const data: ReportData = { ...base, verdict: v, rules, tests, diff, diffCov, globalCov, runs };
  const report = renderReport(data);

  writeSummary(report, env);
  setOutput("verdict", v, env);
  setOutput("is-agent", String(agent.isAgent), env);
  setOutput("tests-total", String(tests.length), env);
  setOutput("tests-failed", String(tests.filter((t) => t.status === "failed").length), env);
  setOutput("tests-added", String(diff?.testsAdded ?? 0), env);
  setOutput("diff-coverage", diffCov?.pct == null ? "" : diffCov.pct.toFixed(1), env);
  setOutput("flaky-count", String(tests.filter((t) => t.flaky).length), env);

  if (ctx.pr && inputs.comment) {
    try {
      await gh.upsertComment(ctx.pr.number, MARKER, report);
    } catch (e) {
      // Cas typique : PR venant d'un fork, jeton en lecture seule.
      log.warning(`Commentaire non publié (${(e as Error).message}). Le rapport reste visible dans le résumé du job.`);
    }
  }

  for (const r of rules) {
    const line = `${r.label} : ${r.detail}`;
    if (r.status === "fail") log.error(line);
    else if (r.status === "warn") log.warning(line);
    else log.info(`${r.status === "pass" ? "✓" : "–"} ${line}`);
  }

  if (v === "fail" && inputs.mode === "enforce") {
    log.error("AgentGate : porte fermée. Les tests ne prouvent pas le changement.");
    return 1;
  }
  log.info(v === "fail" ? "AgentGate : porte fermée (mode rapport, job non bloqué)." : "AgentGate : porte ouverte.");
  return 0;
}

// Exécution directe par le runner GitHub (pas lors des tests unitaires).
if (!process.env.VITEST) {
  run().then(
    (code) => {
      process.exitCode = code;
    },
    (e: Error) => {
      log.error(e.message);
      process.exitCode = 1;
    },
  );
}
