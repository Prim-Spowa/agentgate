export interface Inputs {
  token: string;
  applyTo: "agents" | "all";
  agentAuthors: string[];
  agentLabels: string[];
  agentBranchPrefixes: string[];
  workingDirectory: string;
  commands: { label: "Jasmine" | "Cypress" | "JUnit"; command: string }[];
  junitReports: string[];
  coverageReports: string[];
  minDiffCoverage: number;
  minCoverage: number;
  requireTests: boolean;
  failOnDisabled: boolean;
  failOnFlaky: boolean;
  flakyRetries: number;
  mode: "enforce" | "report";
  comment: boolean;
}

const DEFAULTS: Record<string, string> = {
  "apply-to": "agents",
  "agent-labels": "agent,ai-generated,ai,copilot,claude,codex",
  "agent-branch-prefixes": "claude/,copilot/,codex/,cursor/,devin/,jules/,agent/",
  "working-directory": ".",
  "junit-reports":
    "**/TESTS-*.xml\n**/surefire-reports/TEST-*.xml\n**/failsafe-reports/TEST-*.xml\n**/build/test-results/**/*.xml\n**/cypress/results/**/*.xml\n**/junit*.xml",
  "coverage-reports": "**/lcov.info\n**/jacoco.xml\n**/jacocoTestReport.xml",
  "min-diff-coverage": "80",
  "min-coverage": "0",
  "require-tests": "true",
  "fail-on-disabled-tests": "true",
  "fail-on-flaky": "false",
  "flaky-retries": "1",
  mode: "enforce",
  comment: "true",
};

export function readInputs(env: NodeJS.ProcessEnv = process.env): Inputs {
  const get = (name: string): string => {
    const v = env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`];
    return (v === undefined || v.trim() === "" ? (DEFAULTS[name] ?? "") : v).trim();
  };
  const list = (name: string) => get(name).split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
  const bool = (name: string) => /^(true|1|yes|oui)$/i.test(get(name));
  const num = (name: string, min: number, max: number) => {
    const n = Number(get(name));
    if (!Number.isFinite(n)) throw new Error(`Entrée « ${name} » invalide : « ${get(name)} » n'est pas un nombre.`);
    return Math.min(max, Math.max(min, n));
  };
  const oneOf = <T extends string>(name: string, values: readonly T[]): T => {
    const v = get(name).toLowerCase() as T;
    if (!values.includes(v)) throw new Error(`Entrée « ${name} » invalide : « ${v} ». Valeurs possibles : ${values.join(", ")}.`);
    return v;
  };
  const commands = (
    [
      ["Jasmine", get("jasmine-command")],
      ["Cypress", get("cypress-command")],
      ["JUnit", get("junit-command")],
    ] as const
  )
    .filter(([, c]) => c)
    .map(([label, command]) => ({ label, command }));

  return {
    token: get("github-token") || env.GITHUB_TOKEN || "",
    applyTo: oneOf("apply-to", ["agents", "all"] as const),
    agentAuthors: list("agent-authors"),
    agentLabels: list("agent-labels"),
    agentBranchPrefixes: list("agent-branch-prefixes"),
    workingDirectory: get("working-directory") || ".",
    commands,
    junitReports: list("junit-reports"),
    coverageReports: list("coverage-reports"),
    minDiffCoverage: num("min-diff-coverage", 0, 100),
    minCoverage: num("min-coverage", 0, 100),
    requireTests: bool("require-tests"),
    failOnDisabled: bool("fail-on-disabled-tests"),
    failOnFlaky: bool("fail-on-flaky"),
    flakyRetries: Math.round(num("flaky-retries", 0, 5)),
    mode: oneOf("mode", ["enforce", "report"] as const),
    comment: bool("comment"),
  };
}
