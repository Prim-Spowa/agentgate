import { describe, expect, it } from "vitest";
import { analyzeDiff, classify, parsePatch } from "../src/diff.js";

describe("classify", () => {
  it.each([
    ["src/app/cart/cart.component.spec.ts", "test"],
    ["frontend/cypress/e2e/checkout.cy.ts", "test"],
    ["backend/src/test/java/com/shop/CartServiceTest.java", "test"],
    ["backend/src/main/java/com/shop/CartService.java", "source"],
    ["src/app/cart/cart.component.ts", "source"],
    ["src/app/cart/cart.component.html", "other"],
    ["karma.conf.js", "other"],
    ["cypress.config.ts", "other"],
    ["src/environments/environment.ts", "other"],
    ["README.md", "other"],
    ["pom.xml", "other"],
  ])("%s -> %s", (path, kind) => {
    expect(classify(path)).toBe(kind);
  });
});

describe("parsePatch", () => {
  it("numérote les lignes ajoutées dans la nouvelle version", () => {
    const patch = ["@@ -10,3 +10,5 @@ class A {", " a", "+b", "+c", "-d", " e", "@@ -40,2 +42,3 @@", " x", "+y"].join("\n");
    const lines = parsePatch(patch);
    expect(lines.filter((l) => l.type === "+").map((l) => l.line)).toEqual([11, 12, 43]);
    expect(lines.filter((l) => l.type === "-").map((l) => l.line)).toEqual([11]);
  });
  it("accepte un patch absent (fichier binaire ou trop gros)", () => {
    expect(parsePatch(undefined)).toEqual([]);
  });
});

describe("analyzeDiff", () => {
  it("compte les tests ajoutés et supprimés en Jasmine et en JUnit", () => {
    const a = analyzeDiff([
      {
        path: "src/app/a.spec.ts",
        status: "modified",
        additions: 4,
        deletions: 1,
        patch: "@@ -1,2 +1,5 @@\n+  it('ajoute un article', () => {\n+    expect(cart.count).toBe(1);\n+  });\n+  it(`vide le panier`, () => {});\n-  it('ancien test', () => {});",
      },
      {
        path: "api/src/test/java/com/x/CartServiceTest.java",
        status: "added",
        additions: 3,
        deletions: 0,
        patch: "@@ -0,0 +1,3 @@\n+  @Test\n+  void ajoute() {}\n+  @ParameterizedTest",
      },
      { path: "src/app/a.ts", status: "modified", additions: 2, deletions: 0, patch: "@@ -5,1 +5,3 @@\n ctx\n+const x = 1;\n+" },
    ]);
    expect(a.testsAdded).toBe(4);
    expect(a.testsRemoved).toBe(1);
    expect(a.testFiles).toHaveLength(2);
    expect(a.sourceFiles).toEqual(["src/app/a.ts"]);
    expect(a.addedLines.get("src/app/a.ts")).toEqual([6]);
  });

  it("repère les tests désactivés, focalisés et les motifs fragiles", () => {
    const a = analyzeDiff([
      {
        path: "cypress/e2e/login.cy.ts",
        status: "modified",
        additions: 5,
        deletions: 0,
        patch: "@@ -1,1 +1,6 @@\n+it.only('se connecte', () => {\n+  cy.wait(3000);\n+});\n+xit('se déconnecte', () => {});\n+  fit('focalisé', () => {});\n+  // fit('en commentaire', () => {});",
      },
      {
        path: "api/src/test/java/A/OrderIT.java",
        status: "modified",
        additions: 2,
        deletions: 0,
        patch: "@@ -1,1 +1,3 @@\n+  @Disabled\n+  Thread.sleep(500);",
      },
    ]);
    expect(a.disabled.map((d) => d.line)).toEqual([1, 4, 5, 1]);
    expect(a.smells).toHaveLength(2);
  });

  it("ne confond pas submit( ou split( avec it(", () => {
    const a = analyzeDiff([
      { path: "a.spec.ts", status: "modified", additions: 2, deletions: 0, patch: "@@ -1 +1,2 @@\n+form.submit('x');\n+text.split('fit');" },
    ]);
    expect(a.testsAdded).toBe(0);
    expect(a.disabled).toHaveLength(0);
  });

  it("signale les assertions retirées", () => {
    const a = analyzeDiff([
      { path: "a.spec.ts", status: "modified", additions: 0, deletions: 2, patch: "@@ -1,3 +1,1 @@\n ctx\n-expect(a).toBe(1);\n-expect(b).toBe(2);" },
    ]);
    expect(a.assertionsRemoved).toBe(2);
  });

  it("ignore un fichier source supprimé", () => {
    const a = analyzeDiff([{ path: "src/old.ts", status: "removed", additions: 0, deletions: 9, patch: "@@ -1,1 +0,0 @@\n-x" }]);
    expect(a.sourceFiles).toEqual([]);
  });
});
