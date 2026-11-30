import { defineConfig } from "vitest/config";

// Seuls les tests du projet sont collectés : des outils locaux (Trunk, etc.)
// peuvent déposer leurs propres fichiers *.test.ts dans des dossiers cachés.
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
  },
});
