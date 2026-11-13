// Extrait de cypress.config.ts : un rapport JUnit par fichier de spec.
// Le reporter « junit » est fourni avec Cypress, rien à installer.
import { defineConfig } from "cypress";

export default defineConfig({
  reporter: "junit",
  reporterOptions: {
    // [hash] évite qu'une spec écrase le rapport de la précédente.
    mochaFile: "cypress/results/results-[hash].xml",
    testsuitesTitle: false,
  },
  e2e: {
    baseUrl: "http://localhost:4200",
    // Laisse AgentGate relancer la commande : il voit ainsi les tests rouges puis verts.
    retries: 0,
  },
});
