import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { run } from "../src/main.js";

/** Monte un faux dépôt Angular + Spring avec ses rapports, et une fausse API GitHub. */
function setup(opt: { branch?: string; files?: any[]; inputs?: Record<string, string>; reports?: Record<string, string> } = {}) {
  const ws = mkdtempSync(join(tmpdir(), "agentgate-"));
  const write = (rel: string, content: string) => {
    mkdirSync(dirname(join(ws, rel)), { recursive: true });
    writeFileSync(join(ws, rel), content);
  };
  const reports = opt.reports ?? {
    "web/reports/TESTS-chrome.xml": `<testsuite name="Chrome"><testcase classname="CartService" name="ajoute" time="0.1"/><testcase classname="CartService" name="vide" time="0.1"/></testsuite>`,
    "web/cypress/results/checkout.xml": `<testsuites><testsuite name="checkout" file="cypress/e2e/checkout.cy.ts"><testcase classname="checkout" name="paie" time="2"/></testsuite></testsuites>`,
    "api/target/surefire-reports/TEST-com.shop.CartServiceTest.xml": `<testsuite name="com.shop.CartServiceTest"><testcase classname="com.shop.CartServiceTest" name="total" time="0.01"/></testsuite>`,
    "web/coverage/lcov.info": "SF:src/app/cart.service.ts\nDA:10,1\nDA:11,1\nDA:12,1\nDA:13,0\nend_of_record\n",
    "api/target/site/jacoco/jacoco.xml": `<report name="api"><package name="com/shop"><sourcefile name="CartService.java"><line nr="20" mi="0" ci="2"/></sourcefile></package></report>`,
  };
  for (const [rel, content] of Object.entries(reports)) write(rel, content);
  write(
    "event.json",
    JSON.stringify({
      pull_request: { number: 7, user: { login: "ali", type: "User" }, labels: [], head: { ref: opt.branch ?? "claude/remise-panier", sha: "abcdef1234567" }, body: "" },
    }),
  );
  write("output.txt", "");
  write("summary.md", "");

  const files = opt.files ?? [
    { filename: "web/src/app/cart.service.ts", status: "modified", additions: 4, deletions: 0, patch: "@@ -9,1 +9,5 @@\n ctx\n+a();\n+b();\n+c();\n+d();" },
    { filename: "web/src/app/cart.service.spec.ts", status: "modified", additions: 2, deletions: 0, patch: "@@ -1,1 +1,3 @@\n ctx\n+it('applique la remise', () => {\n+  expect(total).toBe(90);" },
    { filename: "api/src/main/java/com/shop/CartService.java", status: "modified", additions: 1, deletions: 0, patch: "@@ -19,1 +19,2 @@\n ctx\n+return total;" },
  ];
  const calls: { method: string; url: string; body?: any }[] = [];
  const fetchFn = (async (url: string, init: any) => {
    calls.push({ method: init.method, url, body: init.body ? JSON.parse(init.body) : undefined });
    const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200 });
    if (url.includes("/pulls/7/files")) return json(files);
    if (url.includes("/pulls/7/commits")) return json([{ commit: { message: "feat: remise" } }]);
    if (url.includes("/issues/7/comments") && init.method === "GET") return json([]);
    return json({ id: 1 });
  }) as unknown as typeof fetch;

  const env: NodeJS.ProcessEnv = {
    GITHUB_WORKSPACE: ws,
    GITHUB_REPOSITORY: "Prim-Spowa/demo",
    GITHUB_EVENT_PATH: join(ws, "event.json"),
    GITHUB_OUTPUT: join(ws, "output.txt"),
    GITHUB_STEP_SUMMARY: join(ws, "summary.md"),
    "INPUT_GITHUB-TOKEN": "t",
  };
  for (const [k, v] of Object.entries(opt.inputs ?? {})) env[`INPUT_${k.toUpperCase()}`] = v;
  const output = () => readFileSync(join(ws, "output.txt"), "utf8");
  const summary = () => readFileSync(join(ws, "summary.md"), "utf8");
  const posted = () => calls.find((c) => c.method === "POST")?.body?.body as string | undefined;
  return { env, fetchFn, ws, write, calls, output, summary, posted };
}

describe("AgentGate de bout en bout", () => {
  it("ouvre la porte : tests verts, tests ajoutés, lignes couvertes", async () => {
    const s = setup({ inputs: { "min-diff-coverage": "75" } });
    const code = await run({ env: s.env, fetchFn: s.fetchFn });
    expect(code).toBe(0);
    expect(s.output()).toMatch(/verdict<<\w+\npass\n/);
    expect(s.output()).toMatch(/diff-coverage<<\w+\n80\.0\n/);
    const body = s.posted() as string;
    expect(body).toContain("porte ouverte");
    expect(body).toContain("| Jasmine | 2 |");
    expect(body).toContain("| Cypress | 1 |");
    expect(body).toContain("| JUnit | 1 |");
    expect(body).toContain("branche « claude/remise-panier »");
    expect(s.summary()).toContain("porte ouverte");
  });

  it("ferme la porte : lignes ajoutées insuffisamment couvertes", async () => {
    const s = setup({ inputs: { "min-diff-coverage": "90" } });
    expect(await run({ env: s.env, fetchFn: s.fetchFn })).toBe(1);
    expect(s.posted()).toContain("porte fermée");
    expect(s.posted()).toContain("| `web/src/app/cart.service.ts` | 3/4");
  });

  it("ferme la porte : code modifié sans aucun test", async () => {
    const s = setup({ files: [{ filename: "web/src/app/cart.service.ts", status: "modified", additions: 1, deletions: 0, patch: "@@ -9,1 +9,2 @@\n ctx\n+a();" }] });
    expect(await run({ env: s.env, fetchFn: s.fetchFn })).toBe(1);
    expect(s.posted()).toContain("aucun fichier de test touché");
  });

  it("ne bloque pas en mode rapport", async () => {
    const s = setup({ inputs: { "min-diff-coverage": "90", mode: "report" } });
    expect(await run({ env: s.env, fetchFn: s.fetchFn })).toBe(0);
    expect(s.output()).toMatch(/verdict<<\w+\nfail\n/);
  });

  it("ignore une PR humaine avec apply-to: agents, la contrôle avec all", async () => {
    const human = setup({ branch: "feature/remise" });
    expect(await run({ env: human.env, fetchFn: human.fetchFn })).toBe(0);
    expect(human.output()).toMatch(/verdict<<\w+\nskipped\n/);
    expect(human.posted()).toBeUndefined();

    const all = setup({ branch: "feature/remise", inputs: { "apply-to": "all", "min-diff-coverage": "75" } });
    expect(await run({ env: all.env, fetchFn: all.fetchFn })).toBe(0);
    expect(all.output()).toMatch(/verdict<<\w+\npass\n/);
  });

  it("relance une commande en échec et marque le test fragile", async () => {
    const s = setup({ inputs: { "cypress-command": "npx cypress run", "min-diff-coverage": "75" } });
    let n = 0;
    const exec = () => {
      n++;
      const failing = n === 1;
      s.write(
        "web/cypress/results/checkout.xml",
        `<testsuite name="checkout"><testcase classname="checkout" name="paie" time="2">${failing ? '<failure message="Timed out retrying"/>' : ""}</testcase></testsuite>`,
      );
      return failing ? 1 : 0;
    };
    expect(await run({ env: s.env, fetchFn: s.fetchFn, exec })).toBe(0);
    expect(n).toBe(2);
    expect(s.output()).toMatch(/flaky-count<<\w+\n1\n/);
    expect(s.posted()).toContain("Tests fragiles (1)");

    const strict = setup({ inputs: { "cypress-command": "x", "fail-on-flaky": "true", "min-diff-coverage": "75" } });
    n = 0;
    expect(await run({ env: strict.env, fetchFn: strict.fetchFn, exec: () => (++n === 1 ? (strict.write("web/cypress/results/checkout.xml", `<testsuite name="c"><testcase classname="checkout" name="paie"><failure message="x"/></testcase></testsuite>`), 1) : (strict.write("web/cypress/results/checkout.xml", `<testsuite name="c"><testcase classname="checkout" name="paie"/></testsuite>`), 0)) })).toBe(1);
  });

  it("met à jour le commentaire existant au lieu d'en créer un second", async () => {
    const s = setup({ inputs: { "min-diff-coverage": "75" } });
    const fetchFn = (async (url: string, init: any) => {
      if (url.includes("/issues/7/comments") && init.method === "GET") {
        return new Response(JSON.stringify([{ id: 42, body: "<!-- agentgate:report -->\nancien" }]), { status: 200 });
      }
      return s.fetchFn(url, init);
    }) as unknown as typeof fetch;
    await run({ env: s.env, fetchFn });
    const patch = s.calls.find((c) => c.method === "PATCH");
    expect(patch?.url).toContain("/issues/comments/42");
    expect(s.calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("ferme la porte quand aucun rapport n'existe", async () => {
    const s = setup({ reports: {} });
    expect(await run({ env: s.env, fetchFn: s.fetchFn })).toBe(1);
    expect(s.posted()).toContain("Aucun résultat de test trouvé");
  });
});
