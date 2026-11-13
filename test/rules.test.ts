import { describe, expect, it } from "vitest";
import { detectAgent } from "../src/agent.js";
import { evaluate, verdict, type Evidence, type RuleOptions } from "../src/rules.js";
import type { DiffAnalysis, TestCase } from "../src/types.js";

const opts: RuleOptions = { requireTests: true, failOnDisabled: true, failOnFlaky: false, minDiffCoverage: 80, minCoverage: 0 };
const t = (status: TestCase["status"], flaky = false): TestCase => ({ id: Math.random().toString(), name: "n", classname: "c", framework: "Jasmine", status, time: 0, flaky });
const diff = (p: Partial<DiffAnalysis> = {}): DiffAnalysis => ({
  sourceFiles: ["src/a.ts"],
  testFiles: ["src/a.spec.ts"],
  otherFiles: [],
  testsAdded: 2,
  testsRemoved: 0,
  assertionsRemoved: 0,
  disabled: [],
  smells: [],
  addedLines: new Map(),
  ...p,
});
const ev = (p: Partial<Evidence> = {}): Evidence => ({
  tests: [t("passed"), t("passed")],
  diff: diff(),
  diffCov: { covered: 9, total: 10, pct: 90, files: [], unmeasured: [] },
  globalCov: 75,
  hasCoverageReports: true,
  failedCommands: [],
  ...p,
});
const status = (e: Evidence, id: string, o = opts) => evaluate(e, o).find((r) => r.id === id)?.status;

describe("règles de la porte", () => {
  it("ouvre la porte quand tout est prouvé", () => {
    const rules = evaluate(ev(), opts);
    expect(verdict(rules)).toBe("pass");
    expect(rules.every((r) => r.status === "pass")).toBe(true);
  });
  it("ferme sans aucun résultat de test", () => {
    expect(status(ev({ tests: [] }), "evidence")).toBe("fail");
  });
  it("ferme sur un test rouge ou une commande en erreur", () => {
    expect(status(ev({ tests: [t("failed")] }), "green")).toBe("fail");
    expect(status(ev({ failedCommands: ["JUnit"] }), "green")).toBe("fail");
  });
  it("ferme si le code change sans test", () => {
    expect(status(ev({ diff: diff({ testFiles: [], testsAdded: 0 }) }), "tests-changed")).toBe("fail");
    expect(status(ev({ diff: diff({ testFiles: [], testsAdded: 0 }) }), "tests-changed", { ...opts, requireTests: false })).toBe("warn");
  });
  it("ne demande pas de test pour une PR sans code source", () => {
    expect(status(ev({ diff: diff({ sourceFiles: [], testFiles: [] }) }), "tests-changed")).toBe("na");
  });
  it("avertit quand les tests sont affaiblis", () => {
    expect(status(ev({ diff: diff({ testsAdded: 0, testsRemoved: 2 }) }), "tests-changed")).toBe("warn");
  });
  it("ferme sur un test désactivé ajouté", () => {
    expect(status(ev({ diff: diff({ disabled: [{ file: "a", line: 1, what: "x" }] }) }), "no-disabled")).toBe("fail");
  });
  it("ferme si les lignes ajoutées ne sont pas assez couvertes", () => {
    expect(status(ev({ diffCov: { covered: 5, total: 10, pct: 50, files: [], unmeasured: [] } }), "diff-coverage")).toBe("fail");
  });
  it("avertit sans rapport de couverture, sans bloquer", () => {
    const e = ev({ diffCov: null, hasCoverageReports: false, globalCov: null });
    expect(status(e, "diff-coverage")).toBe("warn");
    expect(verdict(evaluate(e, opts))).toBe("pass");
  });
  it("applique le seuil de couverture globale seulement s'il est demandé", () => {
    expect(status(ev(), "coverage")).toBeUndefined();
    expect(status(ev(), "coverage", { ...opts, minCoverage: 80 })).toBe("fail");
  });
  it("traite les tests fragiles selon fail-on-flaky", () => {
    const e = ev({ tests: [t("passed", true)] });
    expect(status(e, "flaky")).toBe("warn");
    expect(status(e, "flaky", { ...opts, failOnFlaky: true })).toBe("fail");
  });
});

describe("detectAgent", () => {
  const o = { authors: ["mon-bot"], labels: ["agent"], branchPrefixes: ["claude/"] };
  const pr = { author: "ali", labels: [], branch: "feature/x" };
  it("ne signale pas une PR humaine", () => {
    expect(detectAgent(pr, ["fix: typo"], o).isAgent).toBe(false);
  });
  it("reconnaît auteur, label, branche et commits co-signés", () => {
    expect(detectAgent({ ...pr, author: "Copilot" }, [], o).isAgent).toBe(true);
    expect(detectAgent({ ...pr, author: "mon-bot" }, [], o).isAgent).toBe(true);
    expect(detectAgent({ ...pr, labels: ["Agent"] }, [], o).isAgent).toBe(true);
    expect(detectAgent({ ...pr, branch: "claude/fix-cart" }, [], o).isAgent).toBe(true);
    expect(detectAgent(pr, ["feat: x\n\nCo-Authored-By: Claude <noreply@anthropic.com>"], o).reasons[0]).toContain("1 commit");
  });
  it("ne prend pas un co-auteur humain pour un agent", () => {
    expect(detectAgent(pr, ["feat: x\n\nCo-authored-by: Claude Dupont <claude.dupont@exemple.fr>"], o).isAgent).toBe(false);
    expect(detectAgent(pr, ["x\n\nCo-authored-by: Cursor Agent <cursoragent@cursor.com>"], o).isAgent).toBe(true);
    expect(detectAgent(pr, ["x\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)"], o).isAgent).toBe(true);
  });
});
