import { log } from "./github.js";
import { run } from "./main.js";

// Point d'entrée de l'Action GitHub (dist/index.cjs). La commande locale est dans cli.ts.
run().then(
  (code) => {
    process.exitCode = code;
  },
  (e: Error) => {
    log.error(e.message);
    process.exitCode = 1;
  },
);
