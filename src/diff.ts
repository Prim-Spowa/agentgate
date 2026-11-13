import type { ChangedFile, DiffAnalysis, FileKind, Finding } from "./types.js";

const TEST_FILE =
  /(?:\.(?:spec|test|cy)\.[cm]?[jt]sx?$)|(?:(?:Test|Tests|IT|ITCase)\.(?:java|kt)$)|(?:^|\/)src\/test\/|(?:^|\/)cypress\/(?:e2e|component|integration)\/|(?:^|\/)__tests__\//;
const CODE_FILE = /\.(?:[cm]?[jt]sx?|java|kt)$/;
const NOT_SOURCE =
  /(?:\.d\.ts$)|(?:\.config\.[cm]?[jt]s$)|(?:(?:^|\/)(?:karma\.conf|protractor\.conf|jest\.setup|setup-jest|test-setup|test)\.[cm]?[jt]s$)|(?:(?:^|\/)environments?\/)|(?:(?:^|\/)(?:cypress\/support|cypress\/fixtures|e2e|scripts|dist|build|target|node_modules)\/)|(?:(?:^|\/)mvnw)|(?:\.mocks?\.[jt]s$)/;

export function classify(path: string): FileKind {
  if (TEST_FILE.test(path)) return "test";
  if (CODE_FILE.test(path) && !NOT_SOURCE.test(path)) return "source";
  return "other";
}

interface PatchLine {
  type: "+" | "-";
  /** Numéro dans la nouvelle version pour « + », dans l'ancienne pour « - ». */
  line: number;
  text: string;
}

/** Découpe un patch unifié (champ « patch » de l'API GitHub) en lignes ajoutées et supprimées. */
export function parsePatch(patch: string | undefined): PatchLine[] {
  const out: PatchLine[] = [];
  if (!patch) return out;
  let oldNo = 0;
  let newNo = 0;
  for (const l of patch.split("\n")) {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(l);
    if (h) {
      oldNo = Number(h[1]);
      newNo = Number(h[2]);
    } else if (l.startsWith("+")) out.push({ type: "+", line: newNo++, text: l.slice(1) });
    else if (l.startsWith("-")) out.push({ type: "-", line: oldNo++, text: l.slice(1) });
    else if (!l.startsWith("\\")) {
      oldNo++;
      newNo++;
    }
  }
  return out;
}

const JS_TEST = /(?:^|[^\w.])(?:it|test|specify)(?:\.each\s*(?:\([^)]*\)|`[^`]*`))?\s*\(\s*['"`]/;
const JAVA_TEST = /@(?:Test|ParameterizedTest|RepeatedTest|TestFactory|TestTemplate)\b/;
const ASSERTION = /\bexpect\s*\(|\.should\s*\(|\bassert\w*\s*\(|\bverify\s*\(|\.andExpect\s*\(/;

const DISABLED: [RegExp, string][] = [
  [/(?:^|[^\w.])f(?:it|describe)\s*\(/, "test focalisé (fit / fdescribe) : les autres tests ne s'exécutent plus"],
  [/\b(?:it|describe|context|test)\.only\s*\(/, "test focalisé (.only) : les autres tests ne s'exécutent plus"],
  [/(?:^|[^\w.])x(?:it|describe)\s*\(/, "test désactivé (xit / xdescribe)"],
  [/\b(?:it|describe|context|test)\.skip\s*\(/, "test désactivé (.skip)"],
  [/@Disabled\b|@Ignore\b/, "test désactivé (@Disabled)"],
];

const SMELLS: [RegExp, string][] = [
  [/\bcy\.wait\s*\(\s*\d/, "cy.wait(durée fixe) : préférer une attente sur un alias ou une assertion"],
  [/\bThread\.sleep\s*\(/, "Thread.sleep : préférer Awaitility ou une horloge contrôlée"],
  [/\bsetTimeout\s*\(/, "setTimeout dans un test : préférer fakeAsync/tick ou cy.clock"],
  [/\bMath\.random\s*\(|\bnew Random\s*\(\s*\)/, "valeur aléatoire non fixée"],
  [/\bDate\.now\s*\(|\bnew Date\s*\(\s*\)|\bLocalDate(?:Time)?\.now\s*\(\s*\)|\bInstant\.now\s*\(\s*\)/, "dépendance à l'heure réelle"],
  [/\{\s*force:\s*true\s*\}/, "{ force: true } contourne les vérifications d'actionnabilité de Cypress"],
];

export function analyzeDiff(files: ChangedFile[]): DiffAnalysis {
  const a: DiffAnalysis = {
    sourceFiles: [],
    testFiles: [],
    otherFiles: [],
    testsAdded: 0,
    testsRemoved: 0,
    assertionsRemoved: 0,
    disabled: [],
    smells: [],
    addedLines: new Map(),
  };
  for (const f of files) {
    const kind = classify(f.path);
    const lines = parsePatch(f.patch);
    if (kind === "test") {
      a.testFiles.push(f.path);
      const java = /\.(?:java|kt)$/.test(f.path);
      const isTest = java ? JAVA_TEST : JS_TEST;
      let assertsAdded = 0;
      let assertsRemoved = 0;
      for (const l of lines) {
        if (/^\s*(?:\/\/|\*|\/\*)/.test(l.text)) continue;
        if (l.type === "+") {
          if (isTest.test(l.text)) a.testsAdded++;
          if (ASSERTION.test(l.text)) assertsAdded++;
          collect(a.disabled, DISABLED, f.path, l);
          collect(a.smells, SMELLS, f.path, l);
        } else {
          if (isTest.test(l.text)) a.testsRemoved++;
          if (ASSERTION.test(l.text)) assertsRemoved++;
        }
      }
      a.assertionsRemoved += Math.max(0, assertsRemoved - assertsAdded);
    } else if (kind === "source") {
      // Un fichier supprimé n'a rien à prouver.
      if (f.status === "removed") {
        a.otherFiles.push(f.path);
        continue;
      }
      a.sourceFiles.push(f.path);
      a.addedLines.set(
        f.path,
        lines.filter((l) => l.type === "+" && l.text.trim()).map((l) => l.line),
      );
    } else a.otherFiles.push(f.path);
  }
  return a;
}

function collect(into: Finding[], rules: [RegExp, string][], file: string, l: PatchLine): void {
  for (const [re, what] of rules) {
    if (re.test(l.text)) {
      into.push({ file, line: l.line, what });
      return;
    }
  }
}
