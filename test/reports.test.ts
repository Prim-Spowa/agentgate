import { describe, expect, it } from "vitest";
import { diffCoverage, findCoverage, globalCoverage, parseJacoco, parseLcov } from "../src/coverage.js";
import { globToRegExp } from "../src/glob.js";
import { guessFramework, mergeAttempts, parseJUnit } from "../src/junit.js";
import { ranges } from "../src/report.js";

const SUREFIRE = `<?xml version="1.0" encoding="UTF-8"?>
<testsuite name="com.shop.CartServiceTest" tests="4" failures="1" errors="0" skipped="1">
  <properties><property name="java.version" value="21"/></properties>
  <testcase name="ajoute_un_article" classname="com.shop.CartServiceTest" time="0.012"/>
  <testcase name="refuse &lt;0" classname="com.shop.CartServiceTest" time="0.003">
    <failure message="expected: &lt;1&gt; but was: &lt;2&gt;" type="org.opentest4j.AssertionFailedError">trace</failure>
  </testcase>
  <testcase name="ignoré" classname="com.shop.CartServiceTest" time="0"><skipped/></testcase>
  <testcase name="instable" classname="com.shop.CartServiceTest" time="0.1">
    <flakyFailure message="timeout" type="x">trace</flakyFailure>
  </testcase>
</testsuite>`;

const KARMA = `<?xml version="1.0"?>
<testsuites>
<testsuite name="Chrome Headless" tests="2" errors="0" failures="1">
  <testcase name="CartComponent affiche le total" time="0.02" classname="CartComponent"/>
  <testcase name="CartComponent vide le panier" time="0.01" classname="CartComponent">
    <failure type=""><![CDATA[Expected 1 to be 0.
    at UserContext.<anonymous>]]></failure>
  </testcase>
</testsuite>
</testsuites>`;

describe("parseJUnit", () => {
  it("lit un rapport Surefire (échec, ignoré, flaky, entités)", () => {
    const t = parseJUnit(SUREFIRE, "JUnit");
    expect(t.map((x) => x.status)).toEqual(["passed", "failed", "skipped", "passed"]);
    expect(t[1].name).toBe("refuse <0");
    expect(t[1].message).toBe("expected: <1> but was: <2>");
    expect(t[3].flaky).toBe(true);
  });
  it("lit un rapport Karma avec un message en CDATA", () => {
    const t = parseJUnit(KARMA, "Jasmine");
    expect(t).toHaveLength(2);
    expect(t[1].status).toBe("failed");
    expect(t[1].message).toBe("Expected 1 to be 0.");
  });
  it("devine le framework", () => {
    expect(guessFramework("api/target/surefire-reports/TEST-a.xml", SUREFIRE)).toBe("JUnit");
    expect(guessFramework("web/cypress/results/r.xml", "<testsuite/>")).toBe("Cypress");
    expect(guessFramework("web/reports/TESTS-chrome.xml", KARMA)).toBe("Jasmine");
    expect(guessFramework("reports/junit.xml", SUREFIRE)).toBe("JUnit");
  });
});

describe("mergeAttempts", () => {
  it("marque fragile un test rouge puis vert", () => {
    const mk = (status: "passed" | "failed") => ({ id: "a", name: "a", classname: "c", framework: "Cypress" as const, status, time: 1 });
    const stable = { id: "b", name: "b", classname: "c", framework: "Cypress" as const, status: "failed" as const, time: 1 };
    const out = mergeAttempts([[mk("failed"), stable], [mk("passed"), stable]]);
    expect(out.find((t) => t.id === "a")).toMatchObject({ status: "passed", flaky: true });
    expect(out.find((t) => t.id === "b")?.flaky).toBeFalsy();
  });
});

describe("couverture", () => {
  const lcov = "TN:\nSF:src/app/cart.service.ts\nDA:1,1\nDA:5,3\nDA:6,0\nDA:7,0\nend_of_record\nSF:/home/runner/work/shop/shop/web/src/app/b.ts\nDA:2,1\nend_of_record\n";
  const jacoco = `<?xml version="1.0"?><!DOCTYPE report PUBLIC "-//JACOCO//DTD Report 1.1//EN" "report.dtd">
<report name="api"><package name="com/shop"><class name="com/shop/CartService"/>
<sourcefile name="CartService.java"><line nr="10" mi="0" ci="4" mb="0" cb="0"/><line nr="11" mi="3" ci="0" mb="0" cb="0"/><counter type="LINE" missed="1" covered="1"/></sourcefile>
</package></report>`;

  it("lit lcov et JaCoCo dans la même carte", () => {
    const map = parseJacoco(jacoco, parseLcov(lcov));
    expect(map.get("src/app/cart.service.ts")?.get(6)).toBe(false);
    expect(map.get("com/shop/CartService.java")?.get(10)).toBe(true);
    expect(globalCoverage(map)).toBeCloseTo((100 * 4) / 7);
  });

  it("retrouve un fichier par suffixe de chemin", () => {
    const map = parseJacoco(jacoco, parseLcov(lcov));
    expect(findCoverage(map, "web/src/app/cart.service.ts")).toBeDefined();
    expect(findCoverage(map, "web/src/app/b.ts")).toBeDefined();
    expect(findCoverage(map, "api/src/main/java/com/shop/CartService.java")).toBeDefined();
    expect(findCoverage(map, "web/src/app/other-cart.service.ts")).toBeUndefined();
  });

  it("calcule la couverture des seules lignes ajoutées", () => {
    const map = parseJacoco(jacoco, parseLcov(lcov));
    const dc = diffCoverage(
      map,
      new Map([
        ["web/src/app/cart.service.ts", [2, 5, 6]], // 2 n'est pas exécutable
        ["api/src/main/java/com/shop/CartService.java", [10]],
        ["web/src/app/jamais-charge.ts", [1, 2]],
        ["web/src/app/tpl.html", [1]],
      ]),
    );
    expect(dc).toMatchObject({ covered: 2, total: 3, unmeasured: ["web/src/app/jamais-charge.ts"] });
    expect(dc.pct).toBeCloseTo(66.67, 1);
    expect(dc.files[0].uncovered).toEqual([6]);
  });
});

describe("utilitaires", () => {
  it("globToRegExp gère ** et *", () => {
    expect(globToRegExp("**/surefire-reports/TEST-*.xml").test("api/target/surefire-reports/TEST-com.A.xml")).toBe(true);
    expect(globToRegExp("**/lcov.info").test("lcov.info")).toBe(true);
    expect(globToRegExp("**/junit*.xml").test("web/reports/junit-results.xml")).toBe(true);
    expect(globToRegExp("*.xml").test("a/b.xml")).toBe(false);
  });
  it("ranges compresse les numéros de lignes", () => {
    expect(ranges([9, 3, 4, 5])).toBe("3-5, 9");
  });
});
