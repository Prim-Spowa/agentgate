import type { AgentDetection, CommandRun, DiffAnalysis, DiffCoverage, Framework, RuleResult, TestCase } from "./types.js";

export const MARKER = "<!-- agentgate:report -->";

export interface ReportData {
  verdict: "pass" | "fail" | "skipped";
  mode: "enforce" | "report";
  agent: AgentDetection;
  applyTo: "agents" | "all";
  rules: RuleResult[];
  tests: TestCase[];
  diff: DiffAnalysis | null;
  diffCov: DiffCoverage | null;
  globalCov: number | null;
  runs: CommandRun[];
  sha?: string;
}

const ICON: Record<string, string> = { pass: "✅", fail: "❌", warn: "⚠️", na: "➖" };
const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/[\r\n]+/g, " ").replace(/</g, "&lt;");
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const pct = (n: number | null) => (n === null ? "n.d." : `${(Math.round(n * 10) / 10).toLocaleString("fr-FR")} %`);

/** 3,4,5,9 -> « 3-5, 9 » */
export function ranges(lines: number[]): string {
  const s = [...lines].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(j > i ? `${s[i]}-${s[j]}` : `${s[i]}`);
    i = j;
  }
  return out.join(", ");
}

export function renderReport(d: ReportData): string {
  const L: string[] = [MARKER];

  if (d.verdict === "skipped") {
    L.push("## ➖ AgentGate : PR non contrôlée", "");
    L.push(
      "Cette pull request n'a pas été reconnue comme écrite par un agent de code, et l'action est réglée sur `apply-to: agents`.",
      "",
      "Pour la contrôler quand même : ajoute un des labels configurés (par exemple `agent`) ou passe `apply-to: all`.",
    );
    return L.join("\n");
  }

  const closed = d.verdict === "fail";
  L.push(
    closed
      ? `## ❌ AgentGate : porte fermée${d.mode === "report" ? " (mode rapport, fusion non bloquée)" : ""}`
      : "## ✅ AgentGate : porte ouverte",
    "",
  );
  L.push(
    closed
      ? "Les tests ne prouvent pas encore ce changement. Les règles en ❌ ci-dessous doivent passer avant la fusion."
      : "Les tests exécutés prouvent le changement selon les règles configurées.",
    "",
  );
  if (d.agent.isAgent) L.push(`**PR d'agent** détectée : ${d.agent.reasons.join(" ; ")}.`, "");
  else if (d.applyTo === "all") L.push("PR non identifiée comme écrite par un agent (contrôlée car `apply-to: all`).", "");

  L.push("### Règles", "", "| | Règle | Constat |", "|---|---|---|");
  for (const r of d.rules) L.push(`| ${ICON[r.status]} | ${esc(r.label)} | ${esc(r.detail)} |`);
  L.push("");

  // Résultats par framework
  const fw: Framework[] = ["Jasmine", "Cypress", "JUnit"];
  const rows = fw
    .map((f) => ({ f, t: d.tests.filter((t) => t.framework === f) }))
    .filter((x) => x.t.length);
  if (rows.length) {
    L.push("### Tests exécutés", "", "| Suite | Tests | Réussis | Échecs | Ignorés | Fragiles | Durée |", "|---|---:|---:|---:|---:|---:|---:|");
    for (const { f, t } of rows) L.push(suiteRow(f, t));
    if (rows.length > 1) L.push(suiteRow("**Total**", d.tests));
    L.push("");
  }
  const reruns = d.runs.filter((r) => r.attempts > 1);
  if (reruns.length) {
    L.push(`Commandes relancées : ${reruns.map((r) => `${r.label} (${r.attempts} exécutions)`).join(", ")}.`, "");
  }

  const failed = d.tests.filter((t) => t.status === "failed");
  if (failed.length) {
    L.push(`<details open><summary><b>Tests en échec (${failed.length})</b></summary>`, "");
    for (const t of failed.slice(0, 15)) {
      L.push(`- **${esc(t.framework)}** · \`${esc(cut(t.classname, 80))}\` · ${esc(cut(t.name, 120))}${t.message ? `  \n  ${esc(cut(t.message, 240))}` : ""}`);
    }
    if (failed.length > 15) L.push(`- … et ${failed.length - 15} autres.`);
    L.push("", "</details>", "");
  }

  if (d.diff) {
    const a = d.diff;
    L.push("### Ce que change la PR", "");
    L.push(
      `- Code source : **${a.sourceFiles.length}** fichier(s) · Tests : **${a.testFiles.length}** fichier(s) · Autres : ${a.otherFiles.length}`,
      `- Tests ajoutés : **${a.testsAdded}** · Tests supprimés : **${a.testsRemoved}**${a.assertionsRemoved ? ` · Assertions retirées (net) : **${a.assertionsRemoved}**` : ""}`,
    );
    if (a.testFiles.length) L.push(`- Fichiers de test touchés : ${a.testFiles.slice(0, 8).map((f) => `\`${f}\``).join(", ")}${a.testFiles.length > 8 ? ` … (+${a.testFiles.length - 8})` : ""}`);
    L.push("");
  }

  if (d.diffCov && (d.diffCov.files.length || d.diffCov.unmeasured.length)) {
    L.push(`### Couverture des lignes ajoutées : ${pct(d.diffCov.pct)}`, "");
    if (d.diffCov.files.length) {
      L.push("| Fichier | Lignes ajoutées couvertes | Lignes non couvertes |", "|---|---:|---|");
      const sorted = [...d.diffCov.files].sort((x, y) => x.covered / x.total - y.covered / y.total);
      for (const f of sorted.slice(0, 20)) {
        L.push(`| \`${f.path}\` | ${f.covered}/${f.total} (${pct((100 * f.covered) / f.total)}) | ${f.uncovered.length ? cut(ranges(f.uncovered), 80) : "—"} |`);
      }
      if (sorted.length > 20) L.push(`| … | ${sorted.length - 20} autres fichiers | |`);
      L.push("");
    }
    if (d.diffCov.unmeasured.length) {
      L.push(
        `Fichiers modifiés absents des rapports de couverture (jamais chargés par un test, ou exclus) : ${d.diffCov.unmeasured.slice(0, 10).map((f) => `\`${f}\``).join(", ")}${d.diffCov.unmeasured.length > 10 ? " …" : ""}`,
        "",
      );
    }
    if (d.globalCov !== null) L.push(`Couverture globale du projet : ${pct(d.globalCov)}.`, "");
  }

  const flaky = d.tests.filter((t) => t.flaky);
  const smells = d.diff?.smells ?? [];
  const disabled = d.diff?.disabled ?? [];
  if (flaky.length || smells.length || disabled.length) {
    L.push("### Points de vigilance", "");
    if (flaky.length) {
      L.push(`**Tests fragiles (${flaky.length})** : résultat différent d'une exécution à l'autre.`, "");
      for (const t of flaky.slice(0, 10)) L.push(`- ${esc(t.framework)} · \`${esc(cut(t.classname, 80))}\` · ${esc(cut(t.name, 120))}`);
      L.push("");
    }
    if (disabled.length) {
      L.push(`**Tests désactivés ou focalisés ajoutés (${disabled.length})**`, "");
      for (const f of disabled.slice(0, 10)) L.push(`- \`${f.file}:${f.line}\` : ${f.what}`);
      L.push("");
    }
    if (smells.length) {
      L.push(`**Motifs à risque de fragilité ajoutés (${smells.length})**`, "");
      for (const f of smells.slice(0, 10)) L.push(`- \`${f.file}:${f.line}\` : ${f.what}`);
      L.push("");
    }
  }

  L.push("---", `<sub>AgentGate${d.sha ? ` · commit ${d.sha.slice(0, 7)}` : ""} · mode ${d.mode === "enforce" ? "bloquant" : "rapport"}</sub>`);
  return L.join("\n");
}

function suiteRow(label: string, t: TestCase[]): string {
  const n = (s: string) => t.filter((x) => x.status === s).length;
  const time = t.reduce((a, x) => a + x.time, 0);
  return `| ${label} | ${t.length} | ${n("passed")} | ${n("failed")} | ${n("skipped")} | ${t.filter((x) => x.flaky).length} | ${time.toFixed(1).replace(".", ",")} s |`;
}
