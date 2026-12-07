#!/usr/bin/env node
/**
 * Commande locale `agentgate` (utilisée par Claudios) : les mêmes règles que l'Action GitHub,
 * lancées dans un dossier, sans pull request ni commentaire. Le rapport est affiché dans la console.
 * Code de sortie : 0 porte ouverte (ou mode report), 1 porte fermée (mode enforce), 2 usage invalide.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "./main.js";

/** Option de ligne de commande → entrée de l'Action (avec ou sans valeur). */
const OPTIONS: Record<string, { input: string; flag?: boolean }> = {
  "--dir": { input: "working-directory" },
  "--jasmine-command": { input: "jasmine-command" },
  "--cypress-command": { input: "cypress-command" },
  "--junit-command": { input: "junit-command" },
  "--min-diff-coverage": { input: "min-diff-coverage" },
  "--min-coverage": { input: "min-coverage" },
  "--mode": { input: "mode" },
  "--flaky-retries": { input: "flaky-retries" },
  "--no-require-tests": { input: "require-tests", flag: true },
  "--allow-disabled-tests": { input: "fail-on-disabled-tests", flag: true },
  "--fail-on-flaky": { input: "fail-on-flaky", flag: true },
};

export const USAGE = `Usage : agentgate [options]
  --dir <dossier>              dossier du projet (défaut : dossier courant)
  --jasmine-command <cmd>      commande des tests Jasmine/Karma
  --cypress-command <cmd>      commande des tests Cypress
  --junit-command <cmd>        commande des tests JUnit
  --min-diff-coverage <0-100>  couverture minimale des lignes ajoutées
  --min-coverage <0-100>       couverture globale minimale
  --mode <enforce|report>      enforce : code 1 si la porte est fermée (défaut)
  --flaky-retries <0-5>        relances pour repérer les tests fragiles
  --no-require-tests           n'exige pas de tests pour le code modifié
  --allow-disabled-tests       tolère les tests désactivés
  --fail-on-flaky              échoue sur un test fragile
  -h, --help                   affiche cette aide`;

export type ParsedArgs = { ok: true; env: Record<string, string>; help: boolean } | { ok: false; error: string };

/** Transforme les arguments en variables `INPUT_*` attendues par `run()`. Aucune commande libre n'est exécutée ici. */
export function parseArgs(argv: readonly string[]): ParsedArgs {
  const env: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "-h" || a === "--help") return { ok: true, env, help: true };
    const eq = a.indexOf("=");
    const name = eq === -1 ? a : a.slice(0, eq);
    const opt = OPTIONS[name];
    if (!opt) return { ok: false, error: `Option inconnue « ${a} ».` };
    // Comme le runner GitHub, les tirets des noms d'entrées sont conservés (INPUT_WORKING-DIRECTORY).
    const key = `INPUT_${opt.input.toUpperCase()}`;
    if (opt.flag) {
      env[key] = opt.input === "fail-on-flaky" ? "true" : "false";
      continue;
    }
    const value = eq !== -1 ? a.slice(eq + 1) : argv[++i];
    if (value === undefined || value === "") return { ok: false, error: `L'option ${name} attend une valeur.` };
    env[key] = value;
  }
  return { ok: true, env, help: false };
}

export async function main(argv: readonly string[], base: NodeJS.ProcessEnv = process.env): Promise<number> {
  const parsed = parseArgs(argv);
  if (!parsed.ok) {
    console.error(`${parsed.error}\n${USAGE}`);
    return 2;
  }
  if (parsed.help) {
    console.log(USAGE);
    return 0;
  }
  // Pas de pull request ni de commentaire en local ; le résumé est écrit dans un fichier temporaire puis affiché.
  const tmp = mkdtempSync(join(tmpdir(), "agentgate-cli-"));
  const summary = join(tmp, "summary.md");
  writeFileSync(summary, "");
  const env: NodeJS.ProcessEnv = {
    ...base,
    ...parsed.env,
    INPUT_COMMENT: "false",
    GITHUB_STEP_SUMMARY: summary,
    GITHUB_EVENT_PATH: "",
    GITHUB_OUTPUT: "",
  };
  delete env.GITHUB_EVENT_PATH;
  delete env.GITHUB_OUTPUT;
  try {
    const code = await run({ env });
    console.log(readFileSync(summary, "utf8"));
    return code;
  } catch (e) {
    console.error((e as Error).message);
    return 1;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (!process.env.VITEST) {
  main(process.argv.slice(2)).then((c) => {
    process.exitCode = c;
  });
}
