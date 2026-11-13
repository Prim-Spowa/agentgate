import type { CoverageMap, DiffCoverage } from "./types.js";
import { walkXml } from "./xml.js";

const norm = (p: string) => p.replace(/\\/g, "/").replace(/^\.\//, "");

function put(map: CoverageMap, file: string, line: number, covered: boolean): void {
  let m = map.get(file);
  if (!m) map.set(file, (m = new Map()));
  m.set(line, covered || m.get(line) === true);
}

/** lcov.info (Karma/Istanbul, Jest, Cypress code-coverage). */
export function parseLcov(text: string, into: CoverageMap = new Map()): CoverageMap {
  let file = "";
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("SF:")) file = norm(line.slice(3));
    else if (line.startsWith("DA:") && file) {
      const [nr, hits] = line.slice(3).split(",");
      const n = Number(nr);
      if (n > 0) put(into, file, n, Number(hits) > 0);
    } else if (line === "end_of_record") file = "";
  }
  return into;
}

/** Rapport XML JaCoCo (Maven jacoco:report, Gradle jacocoTestReport). */
export function parseJacoco(xml: string, into: CoverageMap = new Map()): CoverageMap {
  let pkg = "";
  let file = "";
  walkXml(xml, {
    open(name, a) {
      if (name === "package") pkg = a.name ?? "";
      else if (name === "sourcefile") file = norm(pkg ? `${pkg}/${a.name}` : (a.name ?? ""));
      else if (name === "line" && file) {
        const n = Number(a.nr);
        if (n > 0) put(into, file, n, Number(a.ci) > 0);
      }
    },
    close(name) {
      if (name === "sourcefile") file = "";
      else if (name === "package") pkg = "";
    },
  });
  return into;
}

export function parseCoverage(path: string, content: string, into: CoverageMap): void {
  if (/^\s*<\?xml|<report[\s>]/.test(content.slice(0, 2000))) parseJacoco(content, into);
  else if (/(^|\n)SF:/.test(content)) parseLcov(content, into);
  else if (path.endsWith(".xml")) parseJacoco(content, into);
}

export function globalCoverage(map: CoverageMap): number | null {
  let covered = 0;
  let total = 0;
  for (const lines of map.values()) {
    for (const c of lines.values()) {
      total++;
      if (c) covered++;
    }
  }
  return total ? (100 * covered) / total : null;
}

/**
 * Retrouve l'entrée de couverture d'un fichier du dépôt.
 * Les chemins diffèrent selon l'outil : absolu (lcov), relatif au sous-projet,
 * ou paquet/Fichier.java (JaCoCo) ; on compare donc par suffixe de chemin.
 */
export function findCoverage(map: CoverageMap, repoPath: string): Map<number, boolean> | undefined {
  const p = norm(repoPath);
  const exact = map.get(p);
  if (exact) return exact;
  let best: { len: number; lines: Map<number, boolean> } | undefined;
  for (const [f, lines] of map) {
    if (p.endsWith(`/${f}`) || f.endsWith(`/${p}`)) {
      const len = Math.min(f.length, p.length);
      if (!best || len > best.len) best = { len, lines };
    }
  }
  return best?.lines;
}

const COVERABLE = /\.(?:[cm]?[jt]sx?|java|kt)$/;

/** Couverture des seules lignes ajoutées par la PR : la preuve la plus directe. */
export function diffCoverage(map: CoverageMap, addedLines: Map<string, number[]>): DiffCoverage {
  const res: DiffCoverage = { covered: 0, total: 0, pct: null, files: [], unmeasured: [] };
  for (const [path, lines] of addedLines) {
    if (!COVERABLE.test(path) || !lines.length) continue;
    const cov = findCoverage(map, path);
    if (!cov) {
      res.unmeasured.push(path);
      continue;
    }
    let covered = 0;
    let total = 0;
    const uncovered: number[] = [];
    for (const l of lines) {
      const c = cov.get(l);
      if (c === undefined) continue; // ligne non exécutable (import, accolade, commentaire)
      total++;
      if (c) covered++;
      else uncovered.push(l);
    }
    if (total) {
      res.files.push({ path, covered, total, uncovered });
      res.covered += covered;
      res.total += total;
    }
  }
  res.pct = res.total ? (100 * res.covered) / res.total : null;
  return res;
}
