import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { main, parseArgs } from "../src/cli.js";

describe("agentgate CLI", () => {
  it("transforme les options en entrées de l'Action", () => {
    const r = parseArgs(["--dir", "/p", "--mode=report", "--min-diff-coverage", "70", "--no-require-tests", "--fail-on-flaky"]);
    expect(r).toEqual({
      ok: true,
      help: false,
      env: {
        "INPUT_WORKING-DIRECTORY": "/p",
        INPUT_MODE: "report",
        "INPUT_MIN-DIFF-COVERAGE": "70",
        "INPUT_REQUIRE-TESTS": "false",
        "INPUT_FAIL-ON-FLAKY": "true",
      },
    });
  });

  it("refuse une option inconnue ou sans valeur", () => {
    expect(parseArgs(["--rm"]).ok).toBe(false);
    expect(parseArgs(["--dir"]).ok).toBe(false);
  });

  it("code 2 et usage pour une option invalide, 0 pour l'aide", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const out = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await main(["--zzz"])).toBe(2);
    expect(await main(["--help"])).toBe(0);
    err.mockRestore();
    out.mockRestore();
  });

  function project(failing: boolean): string {
    const dir = mkdtempSync(join(tmpdir(), "agentgate-cli-test-"));
    mkdirSync(join(dir, "reports"));
    const body = failing
      ? `<testsuite name="s"><testcase classname="A" name="ok"/><testcase classname="A" name="ko"><failure message="boom"/></testcase></testsuite>`
      : `<testsuite name="s"><testcase classname="A" name="ok"/></testsuite>`;
    writeFileSync(join(dir, "reports", "junit-a.xml"), body);
    return dir;
  }

  it("porte ouverte (code 0) quand les tests passent, rapport affiché", async () => {
    const out = vi.spyOn(console, "log").mockImplementation(() => {});
    const code = await main(["--dir", project(false), "--no-require-tests"], { PATH: process.env.PATH });
    const printed = out.mock.calls.map((c) => String(c[0])).join("\n");
    out.mockRestore();
    expect(code).toBe(0);
    expect(printed).toMatch(/AgentGate/i);
  });

  it("porte fermée (code 1) en mode enforce quand un test échoue, 0 en mode report", async () => {
    const out = vi.spyOn(console, "log").mockImplementation(() => {});
    const dir = project(true);
    expect(await main(["--dir", dir, "--no-require-tests"], { PATH: process.env.PATH })).toBe(1);
    expect(await main(["--dir", dir, "--no-require-tests", "--mode", "report"], { PATH: process.env.PATH })).toBe(0);
    out.mockRestore();
  });
});
