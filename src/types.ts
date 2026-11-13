export type Framework = "Jasmine" | "Cypress" | "JUnit";
export type TestStatus = "passed" | "failed" | "skipped";

export interface TestCase {
  id: string;
  name: string;
  classname: string;
  framework: Framework;
  status: TestStatus;
  time: number;
  message?: string;
  /** Marqué fragile par le rapport lui-même (ex. flakyFailure de Surefire). */
  flaky?: boolean;
}

export interface ChangedFile {
  path: string;
  status: string;
  additions: number;
  deletions: number;
  patch?: string;
}

export type FileKind = "test" | "source" | "other";

export interface DiffAnalysis {
  sourceFiles: string[];
  testFiles: string[];
  otherFiles: string[];
  testsAdded: number;
  testsRemoved: number;
  assertionsRemoved: number;
  /** Tests désactivés ou focalisés ajoutés par la PR. */
  disabled: Finding[];
  /** Motifs connus pour rendre un test fragile. */
  smells: Finding[];
  /** Lignes ajoutées par fichier source (numéros dans la nouvelle version). */
  addedLines: Map<string, number[]>;
}

export interface Finding {
  file: string;
  line: number;
  what: string;
}

/** fichier -> (ligne -> couverte ?) */
export type CoverageMap = Map<string, Map<number, boolean>>;

export interface DiffCoverage {
  covered: number;
  total: number;
  pct: number | null;
  files: { path: string; covered: number; total: number; uncovered: number[] }[];
  unmeasured: string[];
}

export type RuleStatus = "pass" | "fail" | "warn" | "na";

export interface RuleResult {
  id: string;
  label: string;
  status: RuleStatus;
  detail: string;
}

export interface AgentDetection {
  isAgent: boolean;
  reasons: string[];
}

export interface CommandRun {
  label: Framework;
  command: string;
  attempts: number;
  exitCode: number;
}
