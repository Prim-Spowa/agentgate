<p align="center">
  <img src="assets/logo.svg" alt="Logo agentgate" width="96" height="96">
</p>

# AgentGate

> Garde-fou de tests pour les pull requests écrites par des agents de code.
> Une **GitHub Action** qui lance **Jasmine**, **Cypress** et **JUnit 5**, résume les preuves dans la PR, et **bloque la fusion si les tests ne prouvent pas le changement**.

[![CI](https://github.com/Prim-Spowa/agentgate/actions/workflows/ci.yml/badge.svg)](https://github.com/Prim-Spowa/agentgate/actions/workflows/ci.yml)

Les agents de code (Copilot, Claude Code, Codex, Cursor, Devin…) ouvrent des pull requests plus vite qu'une équipe ne peut les relire. Le goulot d'étranglement n'est plus l'écriture du code : c'est la **vérification**. Une CI verte ne suffit pas, parce qu'un agent peut obtenir du vert sans rien prouver : aucun test ajouté, un test gênant désactivé, un `fit` oublié qui masque le reste de la suite, du code nouveau que rien n'exécute.

AgentGate pose une seule question à chaque PR : **« ce que les tests montrent suffit-il à croire que ce changement fonctionne ? »** Si la réponse est non, la porte reste fermée et le commentaire explique pourquoi, ligne par ligne.

---

## Sommaire

1. [Ce que fait l'action](#ce-que-fait-laction)
2. [À quoi ressemble le résultat](#à-quoi-ressemble-le-résultat)
3. [Démarrage rapide](#démarrage-rapide)
4. [Préparer les rapports de tests](#préparer-les-rapports-de-tests)
5. [Les règles de la porte](#les-règles-de-la-porte)
6. [Comment une PR d'agent est reconnue](#comment-une-pr-dagent-est-reconnue)
7. [Tests fragiles](#tests-fragiles)
8. [Référence des entrées](#référence-des-entrées)
9. [Sorties](#sorties)
10. [Bloquer réellement la fusion](#bloquer-réellement-la-fusion)
11. [Recettes](#recettes)
12. [Sécurité et permissions](#sécurité-et-permissions)
13. [Limites connues](#limites-connues)
14. [Architecture du code](#architecture-du-code)
15. [Développer sur AgentGate](#développer-sur-agentgate)
16. [Feuille de route](#feuille-de-route)

---

## Ce que fait l'action

À chaque pull request, AgentGate :

1. **identifie** si la PR vient d'un agent (auteur, label, branche, commits co-signés) ;
2. **lance** tes commandes de tests Jasmine/Karma, Cypress et JUnit (ou lit seulement les rapports si une étape précédente les a déjà produits) ;
3. **relance** une commande en échec pour distinguer un vrai rouge d'un test fragile ;
4. **lit** les rapports de tests (JUnit XML) et de couverture (`lcov.info`, XML JaCoCo) ;
5. **analyse le diff** de la PR : fichiers source et fichiers de test touchés, tests ajoutés et supprimés, assertions retirées, tests désactivés ou focalisés, motifs connus de fragilité ;
6. **croise** le diff et la couverture pour calculer la **couverture des lignes ajoutées** : la part du nouveau code réellement exécutée par les tests ;
7. **évalue** les règles de la porte et rend un verdict ;
8. **publie** un commentaire unique sur la PR (mis à jour à chaque push), le même rapport dans le résumé du job, et des sorties réutilisables ;
9. **fait échouer le job** si la porte est fermée, ce qui bloque la fusion dès que le check est requis.

| Framework | Rapport de tests attendu | Rapport de couverture |
|---|---|---|
| Jasmine (Karma, Angular) | JUnit XML de `karma-junit-reporter` | `lcov.info` de `karma-coverage` |
| Cypress | JUnit XML du reporter `junit` intégré | `lcov.info` de `@cypress/code-coverage` (optionnel) |
| JUnit 5 (Spring Boot) | `surefire-reports/TEST-*.xml` (Maven) ou `build/test-results` (Gradle) | XML JaCoCo |

L'action n'a **aucune dépendance à l'exécution** : un seul fichier `dist/index.cjs` d'environ 40 Ko, facile à auditer.

## À quoi ressemble le résultat

Commentaire publié sur une PR dont la porte reste fermée :

> ## ❌ AgentGate : porte fermée
>
> Les tests ne prouvent pas encore ce changement. Les règles en ❌ ci-dessous doivent passer avant la fusion.
>
> **PR d'agent** détectée : auteur « Copilot » connu comme agent ; branche « copilot/remise-fidelite » (préfixe copilot/).
>
> ### Règles
>
> | | Règle | Constat |
> |---|---|---|
> | ✅ | Des tests ont été exécutés | 66 tests exécutés. |
> | ❌ | Tous les tests passent | 1 test en échec ; commande en erreur : JUnit. |
> | ✅ | Le changement est accompagné de tests | 3 tests ajoutés, 0 supprimé dans 3 fichiers de test. |
> | ✅ | Aucun test désactivé ou focalisé | Rien à signaler. |
> | ❌ | Lignes ajoutées couvertes ≥ 80 % | 68,8 % (11/16 lignes exécutables ajoutées). |
> | ⚠️ | Aucun test fragile | 1 test a changé de résultat entre deux exécutions. |
>
> ### Tests exécutés
>
> | Suite | Tests | Réussis | Échecs | Ignorés | Fragiles | Durée |
> |---|---:|---:|---:|---:|---:|---:|
> | Jasmine | 42 | 42 | 0 | 0 | 0 | 16,8 s |
> | Cypress | 6 | 6 | 0 | 0 | 1 | 5,2 s |
> | JUnit | 18 | 17 | 1 | 0 | 0 | 1,3 s |
> | **Total** | 66 | 65 | 1 | 0 | 1 | 23,3 s |
>
> **Tests en échec (1)**
>
> - **JUnit** · `com.shop.cart.DiscountServiceTest` · remise_plafonnee_a_30_pourcent
>   expected: <30> but was: <35>
>
> ### Couverture des lignes ajoutées : 68,8 %
>
> | Fichier | Lignes ajoutées couvertes | Lignes non couvertes |
> |---|---:|---|
> | `web/src/app/cart/cart.service.ts` | 7/12 (58,3 %) | 47-51 |
> | `api/src/main/java/com/shop/cart/DiscountService.java` | 4/4 (100 %) | — |
>
> ### Points de vigilance
>
> **Tests fragiles (1)** : résultat différent d'une exécution à l'autre.
>
> - Cypress · `checkout` · affiche le total remisé
>
> **Motifs à risque de fragilité ajoutés (1)**
>
> - `web/cypress/e2e/checkout.cy.ts:21` : cy.wait(durée fixe) : préférer une attente sur un alias ou une assertion

L'agent (ou la personne qui le pilote) sait exactement quoi corriger : le test rouge, et les lignes 47 à 51 que rien n'exécute.

## Démarrage rapide

Crée `.github/workflows/agentgate.yml` dans ton dépôt :

```yaml
name: AgentGate

on:
  pull_request:
    types: [opened, synchronize, reopened, labeled]

permissions:
  contents: read
  pull-requests: write   # pour publier le commentaire

jobs:
  agentgate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v5
        with:
          node-version: 24
          cache: npm
      - run: npm ci

      - uses: Prim-Spowa/agentgate@main
        with:
          jasmine-command: npx ng test --watch=false --browsers=ChromeHeadless --code-coverage
```

C'est le « premier pas » du projet : un workflow minimal qui lance les tests Jasmine d'un projet Angular et commente la PR. Ajoute ensuite `cypress-command` et `junit-command` quand tu es prêt.

Un exemple complet pour un monorepo Angular + Spring Boot se trouve dans [`examples/workflows/agentgate.yml`](examples/workflows/agentgate.yml).

Par défaut (`apply-to: agents`), seules les PR reconnues comme écrites par un agent sont contrôlées ; les autres passent sans que les tests soient relancés par l'action. Pour contrôler toutes les PR, utilise `apply-to: all`.

## Préparer les rapports de tests

AgentGate ne devine pas les résultats à partir de la sortie console : il lit des **fichiers de rapport**. Chaque outil sait les produire, il faut juste l'activer.

### Jasmine avec Karma (Angular)

```bash
npm i -D karma-junit-reporter karma-coverage
```

Dans `karma.conf.js` (version complète : [`examples/karma.conf.js`](examples/karma.conf.js)) :

```js
reporters: ["progress", "junit", "coverage"],
junitReporter: { outputDir: "reports", useBrowserName: true },   // reports/TESTS-*.xml
coverageReporter: { subdir: ".", reporters: [{ type: "lcovonly" }] }, // coverage/lcov.info
```

### Cypress

Le reporter `junit` est fourni avec Cypress. Dans `cypress.config.ts` ([`examples/cypress.config.ts`](examples/cypress.config.ts)) :

```ts
reporter: "junit",
reporterOptions: { mochaFile: "cypress/results/results-[hash].xml" },
```

Le `[hash]` est important : sans lui, chaque spec écrase le rapport de la précédente.

### JUnit 5 avec Maven ou Gradle

Surefire écrit déjà `target/surefire-reports/TEST-*.xml`, et Gradle `build/test-results/test/*.xml`. Pour la couverture, ajoute JaCoCo ([`examples/pom-jacoco.xml`](examples/pom-jacoco.xml)) : le rapport `target/site/jacoco/jacoco.xml` est généré pendant `mvn verify`. Avec Gradle, active `xml.required = true` dans `jacocoTestReport`.

### Tes rapports sont ailleurs ?

Les entrées `junit-reports` et `coverage-reports` acceptent une liste de motifs (un par ligne), avec `**`, `*` et `?` :

```yaml
junit-reports: |
  web/reports/**/*.xml
  api/target/surefire-reports/TEST-*.xml
coverage-reports: |
  web/coverage/lcov.info
  api/target/site/jacoco/jacoco.xml
```

Les dossiers `node_modules`, `.git`, `.angular` et `.gradle` ne sont jamais parcourus.

## Les règles de la porte

Chaque règle a un état : ✅ respectée, ❌ bloquante, ⚠️ avertissement (ne bloque pas), ➖ sans objet. **La porte est fermée dès qu'une règle est en ❌.**

| # | Règle | Bloque quand | Réglage |
|---|---|---|---|
| 1 | **Des tests ont été exécutés** | aucun résultat de test trouvé : sans preuve, rien n'est démontré | toujours active |
| 2 | **Tous les tests passent** | au moins un test en échec, ou une commande de test terminée en erreur | toujours active |
| 3 | **Le changement est accompagné de tests** | du code source change et aucun fichier de test n'est touché | `require-tests` |
| 4 | **Aucun test désactivé ou focalisé** | la PR ajoute `xit`, `xdescribe`, `fit`, `fdescribe`, `.only`, `.skip`, `@Disabled` | `fail-on-disabled-tests` |
| 5 | **Lignes ajoutées couvertes** | moins de N % des lignes exécutables ajoutées sont exécutées par les tests | `min-diff-coverage` (80) |
| 6 | **Couverture globale** | couverture du projet sous le seuil | `min-coverage` (désactivée par défaut) |
| 7 | **Aucun test fragile** | un test change de résultat entre deux exécutions | `fail-on-flaky` (avertissement par défaut) |

Quelques précisions utiles :

- **Règle 3.** Un fichier est un *test* s'il se termine par `.spec.ts`, `.test.ts`, `.cy.ts`, `Test.java`, `Tests.java`, `IT.java`, ou s'il se trouve dans `src/test/`, `cypress/e2e/`, `cypress/component/` ou `__tests__/`. Un fichier est du *code source* s'il porte une extension de code (`.ts`, `.js`, `.java`, `.kt`…) sans être un fichier de configuration, d'environnement ou de déclaration. Une PR qui ne touche que de la documentation, du YAML ou du CSS n'a rien à prouver : la règle passe en ➖.
- **Règle 3, avertissement.** Si la PR supprime plus de tests qu'elle n'en ajoute, ou retire des assertions, la règle passe en ⚠️ « tests affaiblis ». C'est le signal typique d'un agent qui a « réparé » un test en le vidant : à relire par un humain.
- **Règle 5.** C'est la règle la plus parlante. Elle ne regarde pas la couverture globale (qu'une grosse base de code noie facilement), mais uniquement **les lignes que la PR ajoute**. Les lignes non exécutables (imports, accolades, commentaires) sont ignorées. Sans aucun rapport de couverture, la règle passe en ⚠️ et ne bloque pas.
- **Fichiers non mesurés.** Un fichier modifié absent des rapports de couverture (jamais chargé par un test, ou exclu) est listé à part et fait passer la règle 5 en ⚠️.

## Comment une PR d'agent est reconnue

Un seul de ces signaux suffit, et le commentaire indique lequel a joué :

| Signal | Exemples | Réglage |
|---|---|---|
| Auteur de la PR | `Copilot`, `copilot-swe-agent[bot]`, `claude[bot]`, `devin-ai-integration[bot]`, `cursor[bot]`, `google-labs-jules[bot]`… | `agent-authors` pour en ajouter |
| Label | `agent`, `ai-generated`, `ai`, `copilot`, `claude`, `codex` | `agent-labels` |
| Préfixe de branche | `claude/`, `copilot/`, `codex/`, `cursor/`, `devin/`, `jules/`, `agent/` | `agent-branch-prefixes` |
| Commits co-signés | `Co-Authored-By: Claude <noreply@anthropic.com>`, `Co-authored-by: Cursor Agent <cursoragent@cursor.com>`, « Generated with Claude Code » | automatique |
| Description de PR signée | « 🤖 Generated with … » | automatique |

La détection des co-auteurs se fie à l'adresse, pas au prénom : `Co-authored-by: Claude Dupont <claude.dupont@exemple.fr>` reste un humain.

Le label est l'échappatoire manuelle : pose le label `agent` sur n'importe quelle PR pour la faire contrôler (d'où `labeled` dans les déclencheurs du workflow).

## Tests fragiles

Un test qui passe « parfois » ne prouve rien, et les agents en produisent volontiers (attentes fixes, dépendance à l'heure). AgentGate les repère de trois façons :

1. **Relance.** Quand une commande de test échoue, elle est relancée (`flaky-retries`, 1 par défaut). Un test rouge à la première exécution puis vert à la seconde, sans changement de code, est marqué **fragile**. Un test rouge deux fois reste un échec.
2. **Rapport.** Les éléments `flakyFailure` et `rerunFailure` écrits par Surefire (`rerunFailingTestsCount`) sont reconnus.
3. **Lecture du diff.** Les motifs à risque ajoutés dans les fichiers de test sont signalés avec fichier et ligne : `cy.wait(2000)`, `Thread.sleep`, `setTimeout`, `Math.random`, `Date.now()` / `LocalDate.now()`, `{ force: true }`.

Par défaut, un test fragile est un avertissement. Avec `fail-on-flaky: true`, il ferme la porte.

> Pour que la relance soit utile avec Cypress, laisse `retries: 0` dans sa configuration : sinon Cypress absorbe l'échec et AgentGate ne voit qu'un test vert.

## Référence des entrées

| Entrée | Défaut | Rôle |
|---|---|---|
| `github-token` | `${{ github.token }}` | Jeton pour lire la PR et publier le commentaire. |
| `apply-to` | `agents` | `agents` : ne contrôle que les PR d'agents. `all` : contrôle toutes les PR. |
| `agent-authors` | (vide) | Logins supplémentaires à traiter comme des agents, séparés par des virgules. |
| `agent-labels` | `agent,ai-generated,ai,copilot,claude,codex` | Labels qui marquent une PR d'agent. |
| `agent-branch-prefixes` | `claude/,copilot/,codex/,cursor/,devin/,jules/,agent/` | Préfixes de branche qui marquent une PR d'agent. |
| `working-directory` | `.` | Dossier d'où partent les commandes et la recherche des rapports. |
| `jasmine-command` | (vide) | Commande des tests Jasmine/Karma. |
| `cypress-command` | (vide) | Commande des tests Cypress. |
| `junit-command` | (vide) | Commande des tests JUnit (Maven ou Gradle). |
| `junit-reports` | motifs Karma, Surefire, Failsafe, Gradle, Cypress | Rapports de tests au format JUnit XML, un motif par ligne. |
| `coverage-reports` | `**/lcov.info`, `**/jacoco.xml`, `**/jacocoTestReport.xml` | Rapports de couverture, un motif par ligne. |
| `min-diff-coverage` | `80` | % minimal de lignes ajoutées couvertes. `0` désactive la règle. |
| `min-coverage` | `0` | % minimal de couverture globale. `0` désactive la règle. |
| `require-tests` | `true` | Bloque un changement de code sans test. `false` : simple avertissement. |
| `fail-on-disabled-tests` | `true` | Bloque les tests désactivés ou focalisés ajoutés. |
| `fail-on-flaky` | `false` | Bloque sur un test fragile. |
| `flaky-retries` | `1` | Relances d'une commande en échec (0 à 5). |
| `mode` | `enforce` | `enforce` : le job échoue quand la porte est fermée. `report` : commente sans bloquer. |
| `comment` | `true` | Publie et met à jour le commentaire de PR. |

Les trois commandes sont facultatives. Si aucune n'est fournie, AgentGate ne lance rien et lit les rapports produits par les étapes précédentes du job.

## Sorties

| Sortie | Valeur |
|---|---|
| `verdict` | `pass`, `fail` ou `skipped` (PR humaine avec `apply-to: agents`). |
| `is-agent` | `true` si la PR a été reconnue comme écrite par un agent. |
| `tests-total` | Nombre de tests lus dans les rapports. |
| `tests-failed` | Nombre de tests en échec. |
| `tests-added` | Nombre de tests ajoutés par la PR. |
| `diff-coverage` | % de lignes ajoutées couvertes, vide si non mesurable. |
| `flaky-count` | Nombre de tests fragiles. |

```yaml
- id: gate
  uses: Prim-Spowa/agentgate@main
  with:
    mode: report
- if: steps.gate.outputs.verdict == 'fail'
  run: echo "Porte fermée, ${{ steps.gate.outputs.tests-failed }} test(s) en échec"
```

## Utiliser en ligne de commande

Les mêmes règles se lancent en local, sans pull request ni commentaire (utilisé par Claudios) :

```bash
npm run build
node dist/cli.cjs --dir ../mon-projet --junit-command "mvn test" --mode report
```

Options : `--dir`, `--jasmine-command`, `--cypress-command`, `--junit-command`, `--min-diff-coverage`, `--min-coverage`, `--mode enforce|report`, `--flaky-retries`, `--no-require-tests`, `--allow-disabled-tests`, `--fail-on-flaky`. Code de sortie : 0 porte ouverte, 1 porte fermée (mode `enforce`), 2 usage invalide. Hors PR, seules les règles sur les résultats de tests sont évaluées.

## Bloquer réellement la fusion

L'action fait échouer son job ; c'est GitHub qui interdit la fusion, à condition de rendre ce job obligatoire :

1. **Settings → Rules → Rulesets → New branch ruleset** (ou *Branches → Branch protection rules*).
2. Cible la branche `main`.
3. Coche **Require status checks to pass** et ajoute le check `agentgate` (le nom du job dans ton workflow).
4. Enregistre.

Tant que la porte est fermée, le bouton de fusion est grisé, y compris pour un agent qui tenterait de fusionner sa propre PR.

Conseil de déploiement : commence par une ou deux semaines en `mode: report` pour observer les verdicts sans gêner l'équipe, ajuste `min-diff-coverage`, puis passe en `enforce`.

## Recettes

**Les tests tournent déjà dans d'autres jobs.** Ne les relance pas : récupère les rapports et laisse AgentGate juger.

```yaml
- uses: actions/download-artifact@v5
  with:
    path: rapports
- uses: Prim-Spowa/agentgate@main
  with:
    working-directory: rapports
```

**Projet Angular seul, sans Cypress.**

```yaml
- uses: Prim-Spowa/agentgate@main
  with:
    jasmine-command: npx ng test --watch=false --browsers=ChromeHeadless --code-coverage
    min-diff-coverage: 70
```

**API Spring Boot seule, avec Gradle.**

```yaml
- uses: Prim-Spowa/agentgate@main
  with:
    junit-command: ./gradlew test jacocoTestReport
```

**Contrôler toutes les PR, plus strictement pour les tests fragiles.**

```yaml
- uses: Prim-Spowa/agentgate@main
  with:
    apply-to: all
    fail-on-flaky: true
    flaky-retries: 2
```

**Déclarer un agent maison.**

```yaml
- uses: Prim-Spowa/agentgate@main
  with:
    agent-authors: mon-agent[bot], bot-interne
    agent-branch-prefixes: agent/, auto/
```

## Sécurité et permissions

- **Permissions minimales** : `contents: read` et `pull-requests: write`. Sans la seconde, le commentaire n'est pas publié, mais le rapport reste visible dans le résumé du job et le verdict s'applique.
- **Utilise `pull_request`, pas `pull_request_target`.** L'action exécute les commandes de tests du code de la PR : avec `pull_request_target`, ce code tournerait avec un jeton en écriture et l'accès aux secrets.
- **PR venant d'un fork** : le jeton est en lecture seule, le commentaire échoue proprement avec un avertissement, la porte fonctionne quand même.
- **Aucune donnée ne sort** : l'action n'appelle que l'API GitHub de ton dépôt (fichiers de la PR, commits, commentaires). Pas de service tiers, pas de télémétrie, pas de modèle de langage.
- **Épingle la version** : `@main` suit la branche principale ; pour un environnement sensible, épingle un SHA de commit. Des étiquettes de version (`v0`, `v0.1.0`) arriveront avec la première publication.

## Limites connues

- **Couverture ≠ preuve absolue.** Une ligne exécutée par un test sans assertion utile compte comme couverte. AgentGate réduit le risque, il ne remplace pas la relecture ; le test par mutation est sur la feuille de route.
- **Comptage des tests par lecture du diff.** Les tests ajoutés sont repérés par motif (`it(`, `test(`, `@Test`, `@ParameterizedTest`…). Un test généré dynamiquement ou un helper maison peut échapper au comptage ; le nombre de tests *exécutés*, lui, vient des rapports et est exact.
- **Templates HTML Angular** : ils ne sont pas comptés comme code source et n'ont pas de couverture de lignes.
- **Correspondance des chemins de couverture** par suffixe : deux fichiers de même nom dans des paquets de même nom, dans deux modules différents, peuvent être confondus.
- **Très grosses PR** : GitHub ne fournit pas le diff des fichiers trop volumineux ; ces fichiers sont comptés mais leurs lignes ajoutées ne sont pas analysées. L'API est limitée à 3 000 fichiers par PR.
- **Runners** : l'action utilise le runtime `node24` (runners GitHub hébergés, ou auto-hébergés en version 2.327.1 ou plus).

## Architecture du code

```
action.yml          Entrées, sorties, runtime node24
dist/index.cjs      Bundle exécuté par GitHub (généré, versionné)
src/
  main.ts           Orchestration : contexte → détection → tests → règles → rapport
  inputs.ts         Lecture et validation des entrées
  github.ts         API GitHub (fichiers, commits, commentaire) et dialogue avec le runner
  agent.ts          Détection des PR d'agents
  diff.ts           Classement des fichiers, lecture des patchs, tests ajoutés/désactivés, motifs fragiles
  collect.ts        Lancement des commandes, relances, lecture des rapports
  junit.ts          Lecture des rapports JUnit XML, fusion des tentatives
  coverage.ts       Lecture lcov et JaCoCo, couverture des lignes ajoutées
  rules.ts          Les règles de la porte et le verdict
  report.ts         Rendu Markdown du commentaire
  xml.ts, glob.ts   Lecteur XML et motifs de fichiers, sans dépendance
test/               49 tests Vitest, dont un parcours de bout en bout avec une fausse API GitHub
examples/           Workflow complet et extraits de configuration Karma, Cypress, JaCoCo
```

Le cœur (`diff`, `junit`, `coverage`, `rules`, `report`) est fait de fonctions pures : mêmes entrées, même verdict, ce qui rend chaque règle testable isolément.

## Développer sur AgentGate

```bash
npm ci
npm run lint    # vérification des types
npm test        # tests Vitest
npm run build   # régénère dist/index.cjs
```

`dist/index.cjs` est versionné, car GitHub exécute l'action telle quelle, sans installation. **Après toute modification de `src/`, relance `npm run build` et commite `dist/`** : la CI échoue si le bundle n'est pas à jour. La CI fait aussi tourner l'action sur elle-même (job `self-test`).

Pour publier une version : crée l'étiquette `v0.x.y` (ou une release GitHub), puis déplace l'étiquette majeure `v0` dessus. Les exemples pourront alors référencer `@v0` au lieu de `@main`.

## Feuille de route

- [ ] Annotations en ligne sur les lignes ajoutées non couvertes (Checks API)
- [ ] Rapport de couverture Cobertura et couverture de branches
- [ ] Test par mutation ciblé sur le diff (Stryker, PIT) pour vérifier que les tests échouent quand le code casse
- [ ] Seuils par dossier (`web/` plus strict que `scripts/`)
- [ ] Mode « réponse à l'agent » : un bloc d'instructions prêt à être renvoyé à l'agent pour corriger sa PR
- [ ] Publication sur le GitHub Marketplace

## Licence

MIT © 2026 Ali Guicheri
