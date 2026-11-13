import type { DiffAnalysis, DiffCoverage, RuleResult, TestCase } from "./types.js";

export interface RuleOptions {
  requireTests: boolean;
  failOnDisabled: boolean;
  failOnFlaky: boolean;
  minDiffCoverage: number;
  minCoverage: number;
}

export interface Evidence {
  tests: TestCase[];
  /** null quand l'action tourne hors d'une pull request. */
  diff: DiffAnalysis | null;
  diffCov: DiffCoverage | null;
  globalCov: number | null;
  hasCoverageReports: boolean;
  /** Commandes de test terminées en erreur (libellés). */
  failedCommands: string[];
}

const pct = (n: number) => `${(Math.round(n * 10) / 10).toLocaleString("fr-FR")} %`;
const pl = (n: number, s: string, p = `${s}s`) => `${n} ${n > 1 ? p : s}`;

/**
 * Les règles de la porte. Chacune répond à une seule question :
 * « ce que les tests montrent suffit-il à croire que le changement fonctionne ? »
 */
export function evaluate(e: Evidence, o: RuleOptions): RuleResult[] {
  const rules: RuleResult[] = [];
  const failed = e.tests.filter((t) => t.status === "failed");
  const executed = e.tests.filter((t) => t.status !== "skipped");

  // 1. Il faut des preuves : sans rapport de test, rien n'est démontré.
  if (!executed.length) {
    rules.push({
      id: "evidence",
      label: "Des tests ont été exécutés",
      status: "fail",
      detail: "Aucun résultat de test trouvé. Vérifie les commandes et les motifs de rapports (junit-reports).",
    });
  } else {
    rules.push({
      id: "evidence",
      label: "Des tests ont été exécutés",
      status: "pass",
      detail: `${pl(executed.length, "test exécuté", "tests exécutés")}.`,
    });
  }

  // 2. Tout doit être vert.
  if (failed.length || e.failedCommands.length) {
    const parts = [];
    if (failed.length) parts.push(pl(failed.length, "test en échec", "tests en échec"));
    if (e.failedCommands.length) parts.push(`commande en erreur : ${e.failedCommands.join(", ")}`);
    rules.push({ id: "green", label: "Tous les tests passent", status: "fail", detail: `${parts.join(" ; ")}.` });
  } else {
    rules.push({
      id: "green",
      label: "Tous les tests passent",
      status: executed.length ? "pass" : "na",
      detail: executed.length ? "Aucun échec." : "Non évaluable sans résultat.",
    });
  }

  // 3. Un changement de code doit venir avec des tests.
  if (!e.diff) {
    rules.push({ id: "tests-changed", label: "Le changement est accompagné de tests", status: "na", detail: "Hors pull request : diff non disponible." });
  } else if (!e.diff.sourceFiles.length) {
    rules.push({ id: "tests-changed", label: "Le changement est accompagné de tests", status: "na", detail: "Aucun fichier de code source modifié." });
  } else if (!e.diff.testFiles.length) {
    rules.push({
      id: "tests-changed",
      label: "Le changement est accompagné de tests",
      status: o.requireTests ? "fail" : "warn",
      detail: `${pl(e.diff.sourceFiles.length, "fichier source modifié", "fichiers source modifiés")}, aucun fichier de test touché.`,
    });
  } else {
    const net = e.diff.testsAdded - e.diff.testsRemoved;
    const weakened = net < 0 || e.diff.assertionsRemoved > 0;
    const bits = [`${pl(e.diff.testsAdded, "test ajouté", "tests ajoutés")}`, `${pl(e.diff.testsRemoved, "supprimé", "supprimés")}`];
    if (e.diff.assertionsRemoved) bits.push(`${pl(e.diff.assertionsRemoved, "assertion retirée", "assertions retirées")} (solde net)`);
    rules.push({
      id: "tests-changed",
      label: "Le changement est accompagné de tests",
      status: weakened ? "warn" : "pass",
      detail: `${bits.join(", ")} dans ${pl(e.diff.testFiles.length, "fichier de test", "fichiers de test")}.${weakened ? " Les tests existants semblent affaiblis : à relire." : ""}`,
    });
  }

  // 4. Pas de test désactivé ou focalisé pour faire passer la CI.
  if (e.diff) {
    const n = e.diff.disabled.length;
    rules.push({
      id: "no-disabled",
      label: "Aucun test désactivé ou focalisé",
      status: n ? (o.failOnDisabled ? "fail" : "warn") : "pass",
      detail: n ? `${pl(n, "occurrence ajoutée", "occurrences ajoutées")} (xit, fit, .only, .skip, @Disabled).` : "Rien à signaler.",
    });
  }

  // 5. Les lignes ajoutées sont réellement exécutées par les tests.
  if (o.minDiffCoverage > 0 && e.diff) {
    const dc = e.diffCov;
    if (!e.hasCoverageReports) {
      rules.push({
        id: "diff-coverage",
        label: `Lignes ajoutées couvertes ≥ ${o.minDiffCoverage} %`,
        status: e.diff.sourceFiles.length ? "warn" : "na",
        detail: "Aucun rapport de couverture trouvé (lcov.info, jacoco.xml) : règle non vérifiée.",
      });
    } else if (!dc || dc.pct === null) {
      rules.push({
        id: "diff-coverage",
        label: `Lignes ajoutées couvertes ≥ ${o.minDiffCoverage} %`,
        status: dc?.unmeasured.length ? "warn" : "na",
        detail: dc?.unmeasured.length
          ? `${pl(dc.unmeasured.length, "fichier modifié absent", "fichiers modifiés absents")} des rapports de couverture.`
          : "Aucune ligne exécutable ajoutée.",
      });
    } else {
      const ok = dc.pct >= o.minDiffCoverage;
      rules.push({
        id: "diff-coverage",
        label: `Lignes ajoutées couvertes ≥ ${o.minDiffCoverage} %`,
        status: ok ? (dc.unmeasured.length ? "warn" : "pass") : "fail",
        detail:
          `${pct(dc.pct)} (${dc.covered}/${dc.total} lignes exécutables ajoutées).` +
          (dc.unmeasured.length ? ` ${pl(dc.unmeasured.length, "fichier non mesuré", "fichiers non mesurés")}.` : ""),
      });
    }
  }

  // 6. Couverture globale minimale (optionnelle).
  if (o.minCoverage > 0) {
    rules.push(
      e.globalCov === null
        ? { id: "coverage", label: `Couverture globale ≥ ${o.minCoverage} %`, status: "warn", detail: "Aucun rapport de couverture trouvé." }
        : {
            id: "coverage",
            label: `Couverture globale ≥ ${o.minCoverage} %`,
            status: e.globalCov >= o.minCoverage ? "pass" : "fail",
            detail: `${pct(e.globalCov)} de lignes couvertes.`,
          },
    );
  }

  // 7. Tests fragiles : un test qui passe « parfois » ne prouve rien.
  const flaky = e.tests.filter((t) => t.flaky);
  const smells = e.diff?.smells.length ?? 0;
  if (flaky.length) {
    rules.push({
      id: "flaky",
      label: "Aucun test fragile",
      status: o.failOnFlaky ? "fail" : "warn",
      detail: `${pl(flaky.length, "test a changé", "tests ont changé")} de résultat entre deux exécutions.`,
    });
  } else {
    rules.push({
      id: "flaky",
      label: "Aucun test fragile",
      status: smells ? "warn" : "pass",
      detail: smells ? `${pl(smells, "motif à risque ajouté", "motifs à risque ajoutés")} dans les tests.` : "Rien à signaler.",
    });
  }

  return rules;
}

export function verdict(rules: RuleResult[]): "pass" | "fail" {
  return rules.some((r) => r.status === "fail") ? "fail" : "pass";
}
