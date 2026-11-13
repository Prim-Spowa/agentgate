import type { Framework, TestCase } from "./types.js";
import { walkXml } from "./xml.js";

/** Devine le framework à partir du chemin du rapport et de son contenu. */
export function guessFramework(reportPath: string, xml: string): Framework {
  const p = reportPath.replace(/\\/g, "/").toLowerCase();
  if (/surefire-reports|failsafe-reports|build\/test-results/.test(p)) return "JUnit";
  if (p.includes("cypress") || /\.cy\.[jt]sx?/.test(xml)) return "Cypress";
  if (/classname="(?:[a-z_][\w$]*\.)+[A-Z][\w$]*"/.test(xml) && /<properties>|java\.version/.test(xml)) return "JUnit";
  return "Jasmine";
}

export function parseJUnit(xml: string, framework: Framework): TestCase[] {
  const out: TestCase[] = [];
  const suites: string[] = [];
  let cur: TestCase | null = null;
  let inDetail = false;
  walkXml(xml, {
    open(name, a) {
      if (name === "testsuite") suites.push(a.name ?? "");
      else if (name === "testcase") {
        const classname = a.classname || suites[suites.length - 1] || "";
        const tname = a.name ?? "";
        cur = {
          id: `${framework}::${classname}::${tname}`,
          name: tname,
          classname,
          framework,
          status: "passed",
          time: Number(a.time) || 0,
        };
      } else if (cur) {
        if (name === "failure" || name === "error") {
          cur.status = "failed";
          cur.message = (a.message || a.type || "").trim();
          inDetail = !cur.message;
        } else if (name === "skipped") cur.status = "skipped";
        else if (name === "flakyFailure" || name === "flakyError" || name === "rerunFailure" || name === "rerunError") {
          cur.flaky = true;
        }
      }
    },
    text(t) {
      if (cur && inDetail && !cur.message) cur.message = t.trim().split("\n")[0];
    },
    close(name) {
      if (name === "testsuite") suites.pop();
      else if (name === "failure" || name === "error") inDetail = false;
      else if (name === "testcase" && cur) {
        // Surefire : rerunFailure + échec final = test instable mais en échec ; on garde l'échec.
        out.push(cur);
        cur = null;
      }
    },
  });
  return out;
}

/**
 * Fusionne plusieurs lectures des rapports (une par tentative).
 * Un test vu en échec puis en succès est marqué fragile ; le dernier état gagne.
 */
export function mergeAttempts(attempts: TestCase[][]): TestCase[] {
  const byId = new Map<string, TestCase>();
  const seen = new Map<string, Set<string>>();
  for (const round of attempts) {
    for (const t of round) {
      const s = seen.get(t.id) ?? new Set<string>();
      s.add(t.status);
      seen.set(t.id, s);
      const prev = byId.get(t.id);
      byId.set(t.id, { ...t, flaky: t.flaky || prev?.flaky });
    }
  }
  for (const [id, t] of byId) {
    const s = seen.get(id) as Set<string>;
    if (s.has("failed") && s.has("passed")) t.flaky = true;
  }
  return [...byId.values()];
}
