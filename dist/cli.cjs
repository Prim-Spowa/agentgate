#!/usr/bin/env node
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/cli.ts
var cli_exports = {};
__export(cli_exports, {
  USAGE: () => USAGE,
  main: () => main,
  parseArgs: () => parseArgs
});
module.exports = __toCommonJS(cli_exports);
var import_node_fs4 = require("node:fs");
var import_node_os = require("node:os");
var import_node_path4 = require("node:path");

// src/main.ts
var import_node_path3 = require("node:path");

// src/agent.ts
var KNOWN_AGENTS = [
  "copilot",
  "copilot-swe-agent[bot]",
  "github-copilot[bot]",
  "claude[bot]",
  "claude-code[bot]",
  "anthropic-claude[bot]",
  "devin-ai-integration[bot]",
  "cursor[bot]",
  "cursoragent",
  "chatgpt-codex-connector[bot]",
  "openai-codex[bot]",
  "google-labs-jules[bot]",
  "sweep-ai[bot]",
  "codegen-sh[bot]",
  "aider-bot",
  "opencode-agent[bot]"
];
var TRAILER = /^\s*co-authored-by:\s*(?:[^<\n]*<[^>\n]*(?:@anthropic\.com|@cursor\.com|@aider\.chat|@openai\.com|@devin\.ai|@sweep\.dev|copilot|codex|google-labs-jules|\[bot\]@users\.noreply\.github\.com)[^>\n]*>|(?:copilot|codex|cursor agent|devin|aider|opencode|claude code)\b)/im;
var SIGNATURE = /generated with \[?(claude code|codex|cursor|copilot|devin|aider|opencode)|claude-session:|🤖 generated/i;
function detectAgent(pr, commitMessages, opt) {
  const reasons = [];
  const login = pr.author.toLowerCase();
  const authors = /* @__PURE__ */ new Set([...KNOWN_AGENTS, ...opt.authors.map((a) => a.toLowerCase())]);
  if (authors.has(login)) reasons.push(`auteur \xAB ${pr.author} \xBB connu comme agent`);
  const labels = new Set(opt.labels.map((l) => l.toLowerCase()));
  const hit = pr.labels.find((l) => labels.has(l.toLowerCase()));
  if (hit) reasons.push(`label \xAB ${hit} \xBB`);
  const prefix = opt.branchPrefixes.find((p) => p && pr.branch.toLowerCase().startsWith(p.toLowerCase()));
  if (prefix) reasons.push(`branche \xAB ${pr.branch} \xBB (pr\xE9fixe ${prefix})`);
  const n = commitMessages.filter((m) => TRAILER.test(m) || SIGNATURE.test(m)).length;
  if (n) reasons.push(`${n} commit${n > 1 ? "s" : ""} co-sign\xE9${n > 1 ? "s" : ""} par un agent`);
  if (pr.body && SIGNATURE.test(pr.body)) reasons.push("description de PR sign\xE9e par un agent");
  return { isAgent: reasons.length > 0, reasons };
}

// src/collect.ts
var import_node_fs2 = require("node:fs");
var import_node_path2 = require("node:path");
var import_node_child_process = require("node:child_process");

// src/xml.ts
var ENTITIES = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (m, e) => {
    if (e[0] === "#") {
      const code = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e] ?? m;
  });
}
function walkXml(xml, h) {
  let i = 0;
  const n = xml.length;
  while (i < n) {
    const lt = xml.indexOf("<", i);
    if (lt < 0) break;
    if (lt > i && h.text) {
      const t = xml.slice(i, lt);
      if (t.trim()) h.text(decodeEntities(t));
    }
    if (xml.startsWith("<!--", lt)) {
      const end = xml.indexOf("-->", lt + 4);
      i = end < 0 ? n : end + 3;
    } else if (xml.startsWith("<![CDATA[", lt)) {
      const end = xml.indexOf("]]>", lt + 9);
      h.text?.(xml.slice(lt + 9, end < 0 ? n : end));
      i = end < 0 ? n : end + 3;
    } else if (xml[lt + 1] === "?" || xml[lt + 1] === "!") {
      const end = xml.indexOf(">", lt);
      i = end < 0 ? n : end + 1;
    } else if (xml[lt + 1] === "/") {
      const end = xml.indexOf(">", lt);
      if (end < 0) break;
      h.close?.(xml.slice(lt + 2, end).trim());
      i = end + 1;
    } else {
      const end = findTagEnd(xml, lt + 1);
      if (end < 0) break;
      let body = xml.slice(lt + 1, end);
      const selfClosing = body.endsWith("/");
      if (selfClosing) body = body.slice(0, -1);
      const m = /^([^\s/>]+)/.exec(body);
      if (m) {
        const name = m[1];
        const attrs = {};
        const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
        let a;
        const rest = body.slice(name.length);
        while (a = re.exec(rest)) attrs[a[1]] = decodeEntities(a[3] ?? a[4] ?? "");
        h.open?.(name, attrs);
        if (selfClosing) h.close?.(name);
      }
      i = end + 1;
    }
  }
}
function findTagEnd(xml, from) {
  let quote = "";
  for (let i = from; i < xml.length; i++) {
    const c = xml[i];
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === ">") return i;
  }
  return -1;
}

// src/coverage.ts
var norm = (p) => p.replace(/\\/g, "/").replace(/^\.\//, "");
function put(map, file, line, covered) {
  let m = map.get(file);
  if (!m) map.set(file, m = /* @__PURE__ */ new Map());
  m.set(line, covered || m.get(line) === true);
}
function parseLcov(text, into = /* @__PURE__ */ new Map()) {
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
function parseJacoco(xml, into = /* @__PURE__ */ new Map()) {
  let pkg = "";
  let file = "";
  walkXml(xml, {
    open(name, a) {
      if (name === "package") pkg = a.name ?? "";
      else if (name === "sourcefile") file = norm(pkg ? `${pkg}/${a.name}` : a.name ?? "");
      else if (name === "line" && file) {
        const n = Number(a.nr);
        if (n > 0) put(into, file, n, Number(a.ci) > 0);
      }
    },
    close(name) {
      if (name === "sourcefile") file = "";
      else if (name === "package") pkg = "";
    }
  });
  return into;
}
function parseCoverage(path, content, into) {
  if (/^\s*<\?xml|<report[\s>]/.test(content.slice(0, 2e3))) parseJacoco(content, into);
  else if (/(^|\n)SF:/.test(content)) parseLcov(content, into);
  else if (path.endsWith(".xml")) parseJacoco(content, into);
}
function globalCoverage(map) {
  let covered = 0;
  let total = 0;
  for (const lines of map.values()) {
    for (const c of lines.values()) {
      total++;
      if (c) covered++;
    }
  }
  return total ? 100 * covered / total : null;
}
function findCoverage(map, repoPath) {
  const p = norm(repoPath);
  const exact = map.get(p);
  if (exact) return exact;
  let best;
  for (const [f, lines] of map) {
    if (p.endsWith(`/${f}`) || f.endsWith(`/${p}`)) {
      const len = Math.min(f.length, p.length);
      if (!best || len > best.len) best = { len, lines };
    }
  }
  return best?.lines;
}
var COVERABLE = /\.(?:[cm]?[jt]sx?|java|kt)$/;
function diffCoverage(map, addedLines) {
  const res = { covered: 0, total: 0, pct: null, files: [], unmeasured: [] };
  for (const [path, lines] of addedLines) {
    if (!COVERABLE.test(path) || !lines.length) continue;
    const cov = findCoverage(map, path);
    if (!cov) {
      res.unmeasured.push(path);
      continue;
    }
    let covered = 0;
    let total = 0;
    const uncovered = [];
    for (const l of lines) {
      const c = cov.get(l);
      if (c === void 0) continue;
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
  res.pct = res.total ? 100 * res.covered / res.total : null;
  return res;
}

// src/glob.ts
var import_node_fs = require("node:fs");
var import_node_path = require("node:path");
var IGNORED = /* @__PURE__ */ new Set(["node_modules", ".git", ".angular", ".gradle", ".idea"]);
function globToRegExp(glob) {
  let re = "";
  const g = glob.replace(/\\/g, "/").replace(/^\.\//, "");
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === "*") {
      if (g[i + 1] === "*") {
        if (g[i + 2] === "/") {
          re += "(?:.*/)?";
          i += 2;
        } else {
          re += ".*";
          i += 1;
        }
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}
function listFiles(root, max = 5e4) {
  const out = [];
  const stack = [""];
  while (stack.length && out.length < max) {
    const rel = stack.pop();
    let entries;
    try {
      entries = (0, import_node_fs.readdirSync)((0, import_node_path.join)(root, rel), { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!IGNORED.has(e.name)) stack.push(p);
      } else if (e.isFile()) out.push(p);
    }
  }
  return out.sort();
}
function findFiles(root, globs) {
  const res = globs.filter(Boolean).map(globToRegExp);
  if (!res.length) return [];
  return listFiles(root).filter((f) => res.some((r) => r.test(f)));
}

// src/junit.ts
function guessFramework(reportPath, xml) {
  const p = reportPath.replace(/\\/g, "/").toLowerCase();
  if (/surefire-reports|failsafe-reports|build\/test-results/.test(p)) return "JUnit";
  if (p.includes("cypress") || /\.cy\.[jt]sx?/.test(xml)) return "Cypress";
  if (/classname="(?:[a-z_][\w$]*\.)+[A-Z][\w$]*"/.test(xml) && /<properties>|java\.version/.test(xml)) return "JUnit";
  return "Jasmine";
}
function parseJUnit(xml, framework) {
  const out = [];
  const suites = [];
  let cur = null;
  let inDetail = false;
  walkXml(xml, {
    open(name, a) {
      if (name === "testsuite") suites.push(a.name ?? "");
      else if (name === "testcase") {
        const classname = a.classname || suites[suites.length - 1] || "";
        const tname = a.name ?? "";
        cur = {
          id: `${framework}::${classname}::${tname}`,
          name: tname,
          classname,
          framework,
          status: "passed",
          time: Number(a.time) || 0
        };
      } else if (cur) {
        if (name === "failure" || name === "error") {
          cur.status = "failed";
          cur.message = (a.message || a.type || "").trim();
          inDetail = !cur.message;
        } else if (name === "skipped") cur.status = "skipped";
        else if (name === "flakyFailure" || name === "flakyError" || name === "rerunFailure" || name === "rerunError") {
          cur.flaky = true;
        }
      }
    },
    text(t) {
      if (cur && inDetail && !cur.message) cur.message = t.trim().split("\n")[0];
    },
    close(name) {
      if (name === "testsuite") suites.pop();
      else if (name === "failure" || name === "error") inDetail = false;
      else if (name === "testcase" && cur) {
        out.push(cur);
        cur = null;
      }
    }
  });
  return out;
}
function mergeAttempts(attempts) {
  const byId = /* @__PURE__ */ new Map();
  const seen = /* @__PURE__ */ new Map();
  for (const round of attempts) {
    for (const t of round) {
      const s = seen.get(t.id) ?? /* @__PURE__ */ new Set();
      s.add(t.status);
      seen.set(t.id, s);
      const prev = byId.get(t.id);
      byId.set(t.id, { ...t, flaky: t.flaky || prev?.flaky });
    }
  }
  for (const [id, t] of byId) {
    const s = seen.get(id);
    if (s.has("failed") && s.has("passed")) t.flaky = true;
  }
  return [...byId.values()];
}

// src/collect.ts
var MAX_REPORT_BYTES = 50 * 1024 * 1024;
function read(path) {
  try {
    const buf = (0, import_node_fs2.readFileSync)(path);
    return buf.length > MAX_REPORT_BYTES ? null : buf.toString("utf8");
  } catch {
    return null;
  }
}
function readTestReports(root, globs) {
  const out = [];
  for (const f of findFiles(root, globs)) {
    const xml = read((0, import_node_path2.join)(root, f));
    if (!xml || !/<testsuite[\s>]/.test(xml)) continue;
    out.push(...parseJUnit(xml, guessFramework(f, xml)));
  }
  return out;
}
function readCoverageReports(root, globs) {
  const map = /* @__PURE__ */ new Map();
  const files = findFiles(root, globs);
  for (const f of files) {
    const content = read((0, import_node_path2.join)(root, f));
    if (content) parseCoverage(f, content, map);
  }
  return { map, files };
}
var shellExec = (command, cwd) => {
  const r = (0, import_node_child_process.spawnSync)(command, { cwd, shell: true, stdio: "inherit", env: process.env });
  return r.status ?? 1;
};
function runAndCollect(inputs, root, exec = shellExec, onStart = () => {
}) {
  const rounds = [];
  const runs = [];
  for (const { label, command } of inputs.commands) {
    let attempts = 0;
    let exitCode = 0;
    do {
      attempts++;
      onStart(label, attempts);
      exitCode = exec(command, root);
      rounds.push(readTestReports(root, inputs.junitReports));
    } while (exitCode !== 0 && attempts <= inputs.flakyRetries);
    runs.push({ label, command, attempts, exitCode });
  }
  if (!inputs.commands.length) rounds.push(readTestReports(root, inputs.junitReports));
  return { tests: mergeAttempts(rounds), runs };
}

// src/diff.ts
var TEST_FILE = /(?:\.(?:spec|test|cy)\.[cm]?[jt]sx?$)|(?:(?:Test|Tests|IT|ITCase)\.(?:java|kt)$)|(?:^|\/)src\/test\/|(?:^|\/)cypress\/(?:e2e|component|integration)\/|(?:^|\/)__tests__\//;
var CODE_FILE = /\.(?:[cm]?[jt]sx?|java|kt)$/;
var NOT_SOURCE = /(?:\.d\.ts$)|(?:\.config\.[cm]?[jt]s$)|(?:(?:^|\/)(?:karma\.conf|protractor\.conf|jest\.setup|setup-jest|test-setup|test)\.[cm]?[jt]s$)|(?:(?:^|\/)environments?\/)|(?:(?:^|\/)(?:cypress\/support|cypress\/fixtures|e2e|scripts|dist|build|target|node_modules)\/)|(?:(?:^|\/)mvnw)|(?:\.mocks?\.[jt]s$)/;
function classify(path) {
  if (TEST_FILE.test(path)) return "test";
  if (CODE_FILE.test(path) && !NOT_SOURCE.test(path)) return "source";
  return "other";
}
function parsePatch(patch) {
  const out = [];
  if (!patch) return out;
  let oldNo = 0;
  let newNo = 0;
  for (const l of patch.split("\n")) {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(l);
    if (h) {
      oldNo = Number(h[1]);
      newNo = Number(h[2]);
    } else if (l.startsWith("+")) out.push({ type: "+", line: newNo++, text: l.slice(1) });
    else if (l.startsWith("-")) out.push({ type: "-", line: oldNo++, text: l.slice(1) });
    else if (!l.startsWith("\\")) {
      oldNo++;
      newNo++;
    }
  }
  return out;
}
var JS_TEST = /(?:^|[^\w.])(?:it|test|specify)(?:\.each\s*(?:\([^)]*\)|`[^`]*`))?\s*\(\s*['"`]/;
var JAVA_TEST = /@(?:Test|ParameterizedTest|RepeatedTest|TestFactory|TestTemplate)\b/;
var ASSERTION = /\bexpect\s*\(|\.should\s*\(|\bassert\w*\s*\(|\bverify\s*\(|\.andExpect\s*\(/;
var DISABLED = [
  [/(?:^|[^\w.])f(?:it|describe)\s*\(/, "test focalis\xE9 (fit / fdescribe) : les autres tests ne s'ex\xE9cutent plus"],
  [/\b(?:it|describe|context|test)\.only\s*\(/, "test focalis\xE9 (.only) : les autres tests ne s'ex\xE9cutent plus"],
  [/(?:^|[^\w.])x(?:it|describe)\s*\(/, "test d\xE9sactiv\xE9 (xit / xdescribe)"],
  [/\b(?:it|describe|context|test)\.skip\s*\(/, "test d\xE9sactiv\xE9 (.skip)"],
  [/@Disabled\b|@Ignore\b/, "test d\xE9sactiv\xE9 (@Disabled)"]
];
var SMELLS = [
  [/\bcy\.wait\s*\(\s*\d/, "cy.wait(dur\xE9e fixe) : pr\xE9f\xE9rer une attente sur un alias ou une assertion"],
  [/\bThread\.sleep\s*\(/, "Thread.sleep : pr\xE9f\xE9rer Awaitility ou une horloge contr\xF4l\xE9e"],
  [/\bsetTimeout\s*\(/, "setTimeout dans un test : pr\xE9f\xE9rer fakeAsync/tick ou cy.clock"],
  [/\bMath\.random\s*\(|\bnew Random\s*\(\s*\)/, "valeur al\xE9atoire non fix\xE9e"],
  [/\bDate\.now\s*\(|\bnew Date\s*\(\s*\)|\bLocalDate(?:Time)?\.now\s*\(\s*\)|\bInstant\.now\s*\(\s*\)/, "d\xE9pendance \xE0 l'heure r\xE9elle"],
  [/\{\s*force:\s*true\s*\}/, "{ force: true } contourne les v\xE9rifications d'actionnabilit\xE9 de Cypress"]
];
function analyzeDiff(files) {
  const a = {
    sourceFiles: [],
    testFiles: [],
    otherFiles: [],
    testsAdded: 0,
    testsRemoved: 0,
    assertionsRemoved: 0,
    disabled: [],
    smells: [],
    addedLines: /* @__PURE__ */ new Map()
  };
  for (const f of files) {
    const kind = classify(f.path);
    const lines = parsePatch(f.patch);
    if (kind === "test") {
      a.testFiles.push(f.path);
      const java = /\.(?:java|kt)$/.test(f.path);
      const isTest = java ? JAVA_TEST : JS_TEST;
      let assertsAdded = 0;
      let assertsRemoved = 0;
      for (const l of lines) {
        if (/^\s*(?:\/\/|\*|\/\*)/.test(l.text)) continue;
        if (l.type === "+") {
          if (isTest.test(l.text)) a.testsAdded++;
          if (ASSERTION.test(l.text)) assertsAdded++;
          collect(a.disabled, DISABLED, f.path, l);
          collect(a.smells, SMELLS, f.path, l);
        } else {
          if (isTest.test(l.text)) a.testsRemoved++;
          if (ASSERTION.test(l.text)) assertsRemoved++;
        }
      }
      a.assertionsRemoved += Math.max(0, assertsRemoved - assertsAdded);
    } else if (kind === "source") {
      if (f.status === "removed") {
        a.otherFiles.push(f.path);
        continue;
      }
      a.sourceFiles.push(f.path);
      a.addedLines.set(
        f.path,
        lines.filter((l) => l.type === "+" && l.text.trim()).map((l) => l.line)
      );
    } else a.otherFiles.push(f.path);
  }
  return a;
}
function collect(into, rules, file, l) {
  for (const [re, what] of rules) {
    if (re.test(l.text)) {
      into.push({ file, line: l.line, what });
      return;
    }
  }
}

// src/github.ts
var import_node_fs3 = require("node:fs");
function readContext(env = process.env) {
  let event = {};
  try {
    if (env.GITHUB_EVENT_PATH) event = JSON.parse((0, import_node_fs3.readFileSync)(env.GITHUB_EVENT_PATH, "utf8"));
  } catch {
  }
  const p = event.pull_request;
  return {
    repo: env.GITHUB_REPOSITORY ?? "",
    apiUrl: env.GITHUB_API_URL ?? "https://api.github.com",
    eventName: env.GITHUB_EVENT_NAME ?? "",
    pr: p ? {
      number: p.number,
      author: p.user?.login ?? "",
      authorType: p.user?.type,
      labels: (p.labels ?? []).map((l) => String(l.name)),
      branch: p.head?.ref ?? "",
      body: p.body ?? "",
      sha: p.head?.sha
    } : null
  };
}
var GitHub = class {
  constructor(token, ctx, fetchFn = fetch) {
    this.token = token;
    this.ctx = ctx;
    this.fetchFn = fetchFn;
  }
  token;
  ctx;
  fetchFn;
  async req(method, path, body) {
    const res = await this.fetchFn(`${this.ctx.apiUrl}/repos/${this.ctx.repo}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "agentgate",
        ...body ? { "content-type": "application/json" } : {}
      },
      body: body ? JSON.stringify(body) : void 0
    });
    if (!res.ok) throw new Error(`GitHub ${method} ${path} : ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res.status === 204 ? null : res.json();
  }
  async paginate(path, maxPages = 30) {
    const out = [];
    for (let page = 1; page <= maxPages; page++) {
      const items = await this.req("GET", `${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
      out.push(...items);
      if (items.length < 100) break;
    }
    return out;
  }
  async changedFiles(pr) {
    const items = await this.paginate(`/pulls/${pr}/files`);
    return items.map((f) => ({ path: f.filename, status: f.status, additions: f.additions, deletions: f.deletions, patch: f.patch }));
  }
  async commitMessages(pr) {
    const items = await this.paginate(`/pulls/${pr}/commits`, 3);
    return items.map((c) => String(c.commit?.message ?? ""));
  }
  /** Un seul commentaire par PR, mis à jour à chaque exécution. */
  async upsertComment(pr, marker, body) {
    const comments = await this.paginate(`/issues/${pr}/comments`, 10);
    const mine = comments.find((c) => typeof c.body === "string" && c.body.includes(marker));
    if (mine) await this.req("PATCH", `/issues/comments/${mine.id}`, { body });
    else await this.req("POST", `/issues/${pr}/comments`, { body });
  }
};
var escData = (s) => s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
var log = {
  info: (m) => console.log(m),
  warning: (m) => console.log(`::warning::${escData(m)}`),
  error: (m) => console.log(`::error::${escData(m)}`),
  group: (name) => console.log(`::group::${escData(name)}`),
  endGroup: () => console.log("::endgroup::")
};
function setOutput(name, value, env = process.env) {
  if (!env.GITHUB_OUTPUT) return;
  const delim = `agentgate_${Math.random().toString(36).slice(2)}`;
  (0, import_node_fs3.appendFileSync)(env.GITHUB_OUTPUT, `${name}<<${delim}
${value}
${delim}
`);
}
function writeSummary(markdown, env = process.env) {
  if (env.GITHUB_STEP_SUMMARY) (0, import_node_fs3.appendFileSync)(env.GITHUB_STEP_SUMMARY, `${markdown}
`);
}

// src/inputs.ts
var DEFAULTS = {
  "apply-to": "agents",
  "agent-labels": "agent,ai-generated,ai,copilot,claude,codex",
  "agent-branch-prefixes": "claude/,copilot/,codex/,cursor/,devin/,jules/,agent/",
  "working-directory": ".",
  "junit-reports": "**/TESTS-*.xml\n**/surefire-reports/TEST-*.xml\n**/failsafe-reports/TEST-*.xml\n**/build/test-results/**/*.xml\n**/cypress/results/**/*.xml\n**/junit*.xml",
  "coverage-reports": "**/lcov.info\n**/jacoco.xml\n**/jacocoTestReport.xml",
  "min-diff-coverage": "80",
  "min-coverage": "0",
  "require-tests": "true",
  "fail-on-disabled-tests": "true",
  "fail-on-flaky": "false",
  "flaky-retries": "1",
  mode: "enforce",
  comment: "true"
};
function readInputs(env = process.env) {
  const get = (name) => {
    const v = env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`];
    return (v === void 0 || v.trim() === "" ? DEFAULTS[name] ?? "" : v).trim();
  };
  const list = (name) => get(name).split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
  const bool = (name) => /^(true|1|yes|oui)$/i.test(get(name));
  const num = (name, min, max) => {
    const n = Number(get(name));
    if (!Number.isFinite(n)) throw new Error(`Entr\xE9e \xAB ${name} \xBB invalide : \xAB ${get(name)} \xBB n'est pas un nombre.`);
    return Math.min(max, Math.max(min, n));
  };
  const oneOf = (name, values) => {
    const v = get(name).toLowerCase();
    if (!values.includes(v)) throw new Error(`Entr\xE9e \xAB ${name} \xBB invalide : \xAB ${v} \xBB. Valeurs possibles : ${values.join(", ")}.`);
    return v;
  };
  const commands = [
    ["Jasmine", get("jasmine-command")],
    ["Cypress", get("cypress-command")],
    ["JUnit", get("junit-command")]
  ].filter(([, c]) => c).map(([label, command]) => ({ label, command }));
  return {
    token: get("github-token") || env.GITHUB_TOKEN || "",
    applyTo: oneOf("apply-to", ["agents", "all"]),
    agentAuthors: list("agent-authors"),
    agentLabels: list("agent-labels"),
    agentBranchPrefixes: list("agent-branch-prefixes"),
    workingDirectory: get("working-directory") || ".",
    commands,
    junitReports: list("junit-reports"),
    coverageReports: list("coverage-reports"),
    minDiffCoverage: num("min-diff-coverage", 0, 100),
    minCoverage: num("min-coverage", 0, 100),
    requireTests: bool("require-tests"),
    failOnDisabled: bool("fail-on-disabled-tests"),
    failOnFlaky: bool("fail-on-flaky"),
    flakyRetries: Math.round(num("flaky-retries", 0, 5)),
    mode: oneOf("mode", ["enforce", "report"]),
    comment: bool("comment")
  };
}

// src/report.ts
var MARKER = "<!-- agentgate:report -->";
var ICON = { pass: "\u2705", fail: "\u274C", warn: "\u26A0\uFE0F", na: "\u2796" };
var esc = (s) => s.replace(/\|/g, "\\|").replace(/[\r\n]+/g, " ").replace(/</g, "&lt;");
var cut = (s, n) => s.length > n ? `${s.slice(0, n - 1)}\u2026` : s;
var pct = (n) => n === null ? "n.d." : `${(Math.round(n * 10) / 10).toLocaleString("fr-FR")} %`;
function ranges(lines) {
  const s = [...lines].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(j > i ? `${s[i]}-${s[j]}` : `${s[i]}`);
    i = j;
  }
  return out.join(", ");
}
function renderReport(d) {
  const L = [MARKER];
  if (d.verdict === "skipped") {
    L.push("## \u2796 AgentGate : PR non contr\xF4l\xE9e", "");
    L.push(
      "Cette pull request n'a pas \xE9t\xE9 reconnue comme \xE9crite par un agent de code, et l'action est r\xE9gl\xE9e sur `apply-to: agents`.",
      "",
      "Pour la contr\xF4ler quand m\xEAme : ajoute un des labels configur\xE9s (par exemple `agent`) ou passe `apply-to: all`."
    );
    return L.join("\n");
  }
  const closed = d.verdict === "fail";
  L.push(
    closed ? `## \u274C AgentGate : porte ferm\xE9e${d.mode === "report" ? " (mode rapport, fusion non bloqu\xE9e)" : ""}` : "## \u2705 AgentGate : porte ouverte",
    ""
  );
  L.push(
    closed ? "Les tests ne prouvent pas encore ce changement. Les r\xE8gles en \u274C ci-dessous doivent passer avant la fusion." : "Les tests ex\xE9cut\xE9s prouvent le changement selon les r\xE8gles configur\xE9es.",
    ""
  );
  if (d.agent.isAgent) L.push(`**PR d'agent** d\xE9tect\xE9e : ${d.agent.reasons.join(" ; ")}.`, "");
  else if (d.applyTo === "all") L.push("PR non identifi\xE9e comme \xE9crite par un agent (contr\xF4l\xE9e car `apply-to: all`).", "");
  L.push("### R\xE8gles", "", "| | R\xE8gle | Constat |", "|---|---|---|");
  for (const r of d.rules) L.push(`| ${ICON[r.status]} | ${esc(r.label)} | ${esc(r.detail)} |`);
  L.push("");
  const fw = ["Jasmine", "Cypress", "JUnit"];
  const rows = fw.map((f) => ({ f, t: d.tests.filter((t) => t.framework === f) })).filter((x) => x.t.length);
  if (rows.length) {
    L.push("### Tests ex\xE9cut\xE9s", "", "| Suite | Tests | R\xE9ussis | \xC9checs | Ignor\xE9s | Fragiles | Dur\xE9e |", "|---|---:|---:|---:|---:|---:|---:|");
    for (const { f, t } of rows) L.push(suiteRow(f, t));
    if (rows.length > 1) L.push(suiteRow("**Total**", d.tests));
    L.push("");
  }
  const reruns = d.runs.filter((r) => r.attempts > 1);
  if (reruns.length) {
    L.push(`Commandes relanc\xE9es : ${reruns.map((r) => `${r.label} (${r.attempts} ex\xE9cutions)`).join(", ")}.`, "");
  }
  const failed = d.tests.filter((t) => t.status === "failed");
  if (failed.length) {
    L.push(`<details open><summary><b>Tests en \xE9chec (${failed.length})</b></summary>`, "");
    for (const t of failed.slice(0, 15)) {
      L.push(`- **${esc(t.framework)}** \xB7 \`${esc(cut(t.classname, 80))}\` \xB7 ${esc(cut(t.name, 120))}${t.message ? `  
  ${esc(cut(t.message, 240))}` : ""}`);
    }
    if (failed.length > 15) L.push(`- \u2026 et ${failed.length - 15} autres.`);
    L.push("", "</details>", "");
  }
  if (d.diff) {
    const a = d.diff;
    L.push("### Ce que change la PR", "");
    L.push(
      `- Code source : **${a.sourceFiles.length}** fichier(s) \xB7 Tests : **${a.testFiles.length}** fichier(s) \xB7 Autres : ${a.otherFiles.length}`,
      `- Tests ajout\xE9s : **${a.testsAdded}** \xB7 Tests supprim\xE9s : **${a.testsRemoved}**${a.assertionsRemoved ? ` \xB7 Assertions retir\xE9es (net) : **${a.assertionsRemoved}**` : ""}`
    );
    if (a.testFiles.length) L.push(`- Fichiers de test touch\xE9s : ${a.testFiles.slice(0, 8).map((f) => `\`${f}\``).join(", ")}${a.testFiles.length > 8 ? ` \u2026 (+${a.testFiles.length - 8})` : ""}`);
    L.push("");
  }
  if (d.diffCov && (d.diffCov.files.length || d.diffCov.unmeasured.length)) {
    L.push(`### Couverture des lignes ajout\xE9es : ${pct(d.diffCov.pct)}`, "");
    if (d.diffCov.files.length) {
      L.push("| Fichier | Lignes ajout\xE9es couvertes | Lignes non couvertes |", "|---|---:|---|");
      const sorted = [...d.diffCov.files].sort((x, y) => x.covered / x.total - y.covered / y.total);
      for (const f of sorted.slice(0, 20)) {
        L.push(`| \`${f.path}\` | ${f.covered}/${f.total} (${pct(100 * f.covered / f.total)}) | ${f.uncovered.length ? cut(ranges(f.uncovered), 80) : "\u2014"} |`);
      }
      if (sorted.length > 20) L.push(`| \u2026 | ${sorted.length - 20} autres fichiers | |`);
      L.push("");
    }
    if (d.diffCov.unmeasured.length) {
      L.push(
        `Fichiers modifi\xE9s absents des rapports de couverture (jamais charg\xE9s par un test, ou exclus) : ${d.diffCov.unmeasured.slice(0, 10).map((f) => `\`${f}\``).join(", ")}${d.diffCov.unmeasured.length > 10 ? " \u2026" : ""}`,
        ""
      );
    }
    if (d.globalCov !== null) L.push(`Couverture globale du projet : ${pct(d.globalCov)}.`, "");
  }
  const flaky = d.tests.filter((t) => t.flaky);
  const smells = d.diff?.smells ?? [];
  const disabled = d.diff?.disabled ?? [];
  if (flaky.length || smells.length || disabled.length) {
    L.push("### Points de vigilance", "");
    if (flaky.length) {
      L.push(`**Tests fragiles (${flaky.length})** : r\xE9sultat diff\xE9rent d'une ex\xE9cution \xE0 l'autre.`, "");
      for (const t of flaky.slice(0, 10)) L.push(`- ${esc(t.framework)} \xB7 \`${esc(cut(t.classname, 80))}\` \xB7 ${esc(cut(t.name, 120))}`);
      L.push("");
    }
    if (disabled.length) {
      L.push(`**Tests d\xE9sactiv\xE9s ou focalis\xE9s ajout\xE9s (${disabled.length})**`, "");
      for (const f of disabled.slice(0, 10)) L.push(`- \`${f.file}:${f.line}\` : ${f.what}`);
      L.push("");
    }
    if (smells.length) {
      L.push(`**Motifs \xE0 risque de fragilit\xE9 ajout\xE9s (${smells.length})**`, "");
      for (const f of smells.slice(0, 10)) L.push(`- \`${f.file}:${f.line}\` : ${f.what}`);
      L.push("");
    }
  }
  L.push("---", `<sub>AgentGate${d.sha ? ` \xB7 commit ${d.sha.slice(0, 7)}` : ""} \xB7 mode ${d.mode === "enforce" ? "bloquant" : "rapport"}</sub>`);
  return L.join("\n");
}
function suiteRow(label, t) {
  const n = (s) => t.filter((x) => x.status === s).length;
  const time = t.reduce((a, x) => a + x.time, 0);
  return `| ${label} | ${t.length} | ${n("passed")} | ${n("failed")} | ${n("skipped")} | ${t.filter((x) => x.flaky).length} | ${time.toFixed(1).replace(".", ",")} s |`;
}

// src/rules.ts
var pct2 = (n) => `${(Math.round(n * 10) / 10).toLocaleString("fr-FR")} %`;
var pl = (n, s, p = `${s}s`) => `${n} ${n > 1 ? p : s}`;
function evaluate(e, o) {
  const rules = [];
  const failed = e.tests.filter((t) => t.status === "failed");
  const executed = e.tests.filter((t) => t.status !== "skipped");
  if (!executed.length) {
    rules.push({
      id: "evidence",
      label: "Des tests ont \xE9t\xE9 ex\xE9cut\xE9s",
      status: "fail",
      detail: "Aucun r\xE9sultat de test trouv\xE9. V\xE9rifie les commandes et les motifs de rapports (junit-reports)."
    });
  } else {
    rules.push({
      id: "evidence",
      label: "Des tests ont \xE9t\xE9 ex\xE9cut\xE9s",
      status: "pass",
      detail: `${pl(executed.length, "test ex\xE9cut\xE9", "tests ex\xE9cut\xE9s")}.`
    });
  }
  if (failed.length || e.failedCommands.length) {
    const parts = [];
    if (failed.length) parts.push(pl(failed.length, "test en \xE9chec", "tests en \xE9chec"));
    if (e.failedCommands.length) parts.push(`commande en erreur : ${e.failedCommands.join(", ")}`);
    rules.push({ id: "green", label: "Tous les tests passent", status: "fail", detail: `${parts.join(" ; ")}.` });
  } else {
    rules.push({
      id: "green",
      label: "Tous les tests passent",
      status: executed.length ? "pass" : "na",
      detail: executed.length ? "Aucun \xE9chec." : "Non \xE9valuable sans r\xE9sultat."
    });
  }
  if (!e.diff) {
    rules.push({ id: "tests-changed", label: "Le changement est accompagn\xE9 de tests", status: "na", detail: "Hors pull request : diff non disponible." });
  } else if (!e.diff.sourceFiles.length) {
    rules.push({ id: "tests-changed", label: "Le changement est accompagn\xE9 de tests", status: "na", detail: "Aucun fichier de code source modifi\xE9." });
  } else if (!e.diff.testFiles.length) {
    rules.push({
      id: "tests-changed",
      label: "Le changement est accompagn\xE9 de tests",
      status: o.requireTests ? "fail" : "warn",
      detail: `${pl(e.diff.sourceFiles.length, "fichier source modifi\xE9", "fichiers source modifi\xE9s")}, aucun fichier de test touch\xE9.`
    });
  } else {
    const net = e.diff.testsAdded - e.diff.testsRemoved;
    const weakened = net < 0 || e.diff.assertionsRemoved > 0;
    const bits = [`${pl(e.diff.testsAdded, "test ajout\xE9", "tests ajout\xE9s")}`, `${pl(e.diff.testsRemoved, "supprim\xE9", "supprim\xE9s")}`];
    if (e.diff.assertionsRemoved) bits.push(`${pl(e.diff.assertionsRemoved, "assertion retir\xE9e", "assertions retir\xE9es")} (solde net)`);
    rules.push({
      id: "tests-changed",
      label: "Le changement est accompagn\xE9 de tests",
      status: weakened ? "warn" : "pass",
      detail: `${bits.join(", ")} dans ${pl(e.diff.testFiles.length, "fichier de test", "fichiers de test")}.${weakened ? " Les tests existants semblent affaiblis : \xE0 relire." : ""}`
    });
  }
  if (e.diff) {
    const n = e.diff.disabled.length;
    rules.push({
      id: "no-disabled",
      label: "Aucun test d\xE9sactiv\xE9 ou focalis\xE9",
      status: n ? o.failOnDisabled ? "fail" : "warn" : "pass",
      detail: n ? `${pl(n, "occurrence ajout\xE9e", "occurrences ajout\xE9es")} (xit, fit, .only, .skip, @Disabled).` : "Rien \xE0 signaler."
    });
  }
  if (o.minDiffCoverage > 0 && e.diff) {
    const dc = e.diffCov;
    if (!e.hasCoverageReports) {
      rules.push({
        id: "diff-coverage",
        label: `Lignes ajout\xE9es couvertes \u2265 ${o.minDiffCoverage} %`,
        status: e.diff.sourceFiles.length ? "warn" : "na",
        detail: "Aucun rapport de couverture trouv\xE9 (lcov.info, jacoco.xml) : r\xE8gle non v\xE9rifi\xE9e."
      });
    } else if (!dc || dc.pct === null) {
      rules.push({
        id: "diff-coverage",
        label: `Lignes ajout\xE9es couvertes \u2265 ${o.minDiffCoverage} %`,
        status: dc?.unmeasured.length ? "warn" : "na",
        detail: dc?.unmeasured.length ? `${pl(dc.unmeasured.length, "fichier modifi\xE9 absent", "fichiers modifi\xE9s absents")} des rapports de couverture.` : "Aucune ligne ex\xE9cutable ajout\xE9e."
      });
    } else {
      const ok = dc.pct >= o.minDiffCoverage;
      rules.push({
        id: "diff-coverage",
        label: `Lignes ajout\xE9es couvertes \u2265 ${o.minDiffCoverage} %`,
        status: ok ? dc.unmeasured.length ? "warn" : "pass" : "fail",
        detail: `${pct2(dc.pct)} (${dc.covered}/${dc.total} lignes ex\xE9cutables ajout\xE9es).` + (dc.unmeasured.length ? ` ${pl(dc.unmeasured.length, "fichier non mesur\xE9", "fichiers non mesur\xE9s")}.` : "")
      });
    }
  }
  if (o.minCoverage > 0) {
    rules.push(
      e.globalCov === null ? { id: "coverage", label: `Couverture globale \u2265 ${o.minCoverage} %`, status: "warn", detail: "Aucun rapport de couverture trouv\xE9." } : {
        id: "coverage",
        label: `Couverture globale \u2265 ${o.minCoverage} %`,
        status: e.globalCov >= o.minCoverage ? "pass" : "fail",
        detail: `${pct2(e.globalCov)} de lignes couvertes.`
      }
    );
  }
  const flaky = e.tests.filter((t) => t.flaky);
  const smells = e.diff?.smells.length ?? 0;
  if (flaky.length) {
    rules.push({
      id: "flaky",
      label: "Aucun test fragile",
      status: o.failOnFlaky ? "fail" : "warn",
      detail: `${pl(flaky.length, "test a chang\xE9", "tests ont chang\xE9")} de r\xE9sultat entre deux ex\xE9cutions.`
    });
  } else {
    rules.push({
      id: "flaky",
      label: "Aucun test fragile",
      status: smells ? "warn" : "pass",
      detail: smells ? `${pl(smells, "motif \xE0 risque ajout\xE9", "motifs \xE0 risque ajout\xE9s")} dans les tests.` : "Rien \xE0 signaler."
    });
  }
  return rules;
}
function verdict(rules) {
  return rules.some((r) => r.status === "fail") ? "fail" : "pass";
}

// src/main.ts
async function run(deps = {}) {
  const env = deps.env ?? process.env;
  const inputs = readInputs(env);
  const ctx = readContext(env);
  const gh = new GitHub(inputs.token, ctx, deps.fetchFn);
  const root = (0, import_node_path3.resolve)(env.GITHUB_WORKSPACE ?? process.cwd(), inputs.workingDirectory);
  let agent = { isAgent: false, reasons: [] };
  let diff = null;
  if (ctx.pr) {
    if (!inputs.token) throw new Error("Aucun jeton GitHub : renseigne l'entr\xE9e github-token.");
    const [files, commits] = await Promise.all([gh.changedFiles(ctx.pr.number), gh.commitMessages(ctx.pr.number)]);
    agent = detectAgent(ctx.pr, commits, {
      authors: inputs.agentAuthors,
      labels: inputs.agentLabels,
      branchPrefixes: inputs.agentBranchPrefixes
    });
    diff = analyzeDiff(files);
    log.info(agent.isAgent ? `PR d'agent : ${agent.reasons.join(" ; ")}` : "PR non identifi\xE9e comme \xE9crite par un agent.");
  } else {
    log.warning("Aucune pull request dans l'\xE9v\xE9nement : seules les r\xE8gles sur les r\xE9sultats de tests sont \xE9valu\xE9es.");
  }
  const base = { mode: inputs.mode, agent, applyTo: inputs.applyTo, sha: ctx.pr?.sha };
  if (ctx.pr && inputs.applyTo === "agents" && !agent.isAgent) {
    const report2 = renderReport({ ...base, verdict: "skipped", rules: [], tests: [], diff, diffCov: null, globalCov: null, runs: [] });
    writeSummary(report2, env);
    setOutput("verdict", "skipped", env);
    setOutput("is-agent", "false", env);
    log.info("AgentGate : PR non contr\xF4l\xE9e (apply-to: agents).");
    return 0;
  }
  const { tests, runs } = runAndCollect(
    inputs,
    root,
    deps.exec,
    (label, attempt) => log.info(attempt === 1 ? `\u25B6 Tests ${label}` : `\u21BB Tests ${label} : relance n\xB0 ${attempt - 1} pour rep\xE9rer les tests fragiles`)
  );
  const cov = readCoverageReports(root, inputs.coverageReports);
  const diffCov = diff && cov.files.length ? diffCoverage(cov.map, diff.addedLines) : null;
  const globalCov = globalCoverage(cov.map);
  const rules = evaluate(
    {
      tests,
      diff,
      diffCov,
      globalCov,
      hasCoverageReports: cov.files.length > 0,
      failedCommands: runs.filter((r) => r.exitCode !== 0).map((r) => r.label)
    },
    {
      requireTests: inputs.requireTests,
      failOnDisabled: inputs.failOnDisabled,
      failOnFlaky: inputs.failOnFlaky,
      minDiffCoverage: inputs.minDiffCoverage,
      minCoverage: inputs.minCoverage
    }
  );
  const v = verdict(rules);
  const data = { ...base, verdict: v, rules, tests, diff, diffCov, globalCov, runs };
  const report = renderReport(data);
  writeSummary(report, env);
  setOutput("verdict", v, env);
  setOutput("is-agent", String(agent.isAgent), env);
  setOutput("tests-total", String(tests.length), env);
  setOutput("tests-failed", String(tests.filter((t) => t.status === "failed").length), env);
  setOutput("tests-added", String(diff?.testsAdded ?? 0), env);
  setOutput("diff-coverage", diffCov?.pct == null ? "" : diffCov.pct.toFixed(1), env);
  setOutput("flaky-count", String(tests.filter((t) => t.flaky).length), env);
  if (ctx.pr && inputs.comment) {
    try {
      await gh.upsertComment(ctx.pr.number, MARKER, report);
    } catch (e) {
      log.warning(`Commentaire non publi\xE9 (${e.message}). Le rapport reste visible dans le r\xE9sum\xE9 du job.`);
    }
  }
  for (const r of rules) {
    const line = `${r.label} : ${r.detail}`;
    if (r.status === "fail") log.error(line);
    else if (r.status === "warn") log.warning(line);
    else log.info(`${r.status === "pass" ? "\u2713" : "\u2013"} ${line}`);
  }
  if (v === "fail" && inputs.mode === "enforce") {
    log.error("AgentGate : porte ferm\xE9e. Les tests ne prouvent pas le changement.");
    return 1;
  }
  log.info(v === "fail" ? "AgentGate : porte ferm\xE9e (mode rapport, job non bloqu\xE9)." : "AgentGate : porte ouverte.");
  return 0;
}
if (!process.env.VITEST) {
  run().then(
    (code) => {
      process.exitCode = code;
    },
    (e) => {
      log.error(e.message);
      process.exitCode = 1;
    }
  );
}

// src/cli.ts
var OPTIONS = {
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
  "--fail-on-flaky": { input: "fail-on-flaky", flag: true }
};
var USAGE = `Usage : agentgate [options]
  --dir <dossier>              dossier du projet (d\xE9faut : dossier courant)
  --jasmine-command <cmd>      commande des tests Jasmine/Karma
  --cypress-command <cmd>      commande des tests Cypress
  --junit-command <cmd>        commande des tests JUnit
  --min-diff-coverage <0-100>  couverture minimale des lignes ajout\xE9es
  --min-coverage <0-100>       couverture globale minimale
  --mode <enforce|report>      enforce : code 1 si la porte est ferm\xE9e (d\xE9faut)
  --flaky-retries <0-5>        relances pour rep\xE9rer les tests fragiles
  --no-require-tests           n'exige pas de tests pour le code modifi\xE9
  --allow-disabled-tests       tol\xE8re les tests d\xE9sactiv\xE9s
  --fail-on-flaky              \xE9choue sur un test fragile
  -h, --help                   affiche cette aide`;
function parseArgs(argv) {
  const env = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") return { ok: true, env, help: true };
    const eq = a.indexOf("=");
    const name = eq === -1 ? a : a.slice(0, eq);
    const opt = OPTIONS[name];
    if (!opt) return { ok: false, error: `Option inconnue \xAB ${a} \xBB.` };
    const key = `INPUT_${opt.input.toUpperCase()}`;
    if (opt.flag) {
      env[key] = opt.input === "fail-on-flaky" ? "true" : "false";
      continue;
    }
    const value = eq !== -1 ? a.slice(eq + 1) : argv[++i];
    if (value === void 0 || value === "") return { ok: false, error: `L'option ${name} attend une valeur.` };
    env[key] = value;
  }
  return { ok: true, env, help: false };
}
async function main(argv, base = process.env) {
  const parsed = parseArgs(argv);
  if (!parsed.ok) {
    console.error(`${parsed.error}
${USAGE}`);
    return 2;
  }
  if (parsed.help) {
    console.log(USAGE);
    return 0;
  }
  const tmp = (0, import_node_fs4.mkdtempSync)((0, import_node_path4.join)((0, import_node_os.tmpdir)(), "agentgate-cli-"));
  const summary = (0, import_node_path4.join)(tmp, "summary.md");
  (0, import_node_fs4.writeFileSync)(summary, "");
  const env = {
    ...base,
    ...parsed.env,
    INPUT_COMMENT: "false",
    GITHUB_STEP_SUMMARY: summary,
    GITHUB_EVENT_PATH: "",
    GITHUB_OUTPUT: ""
  };
  delete env.GITHUB_EVENT_PATH;
  delete env.GITHUB_OUTPUT;
  try {
    const code = await run({ env });
    console.log((0, import_node_fs4.readFileSync)(summary, "utf8"));
    return code;
  } catch (e) {
    console.error(e.message);
    return 1;
  } finally {
    (0, import_node_fs4.rmSync)(tmp, { recursive: true, force: true });
  }
}
if (!process.env.VITEST) {
  main(process.argv.slice(2)).then((c) => {
    process.exitCode = c;
  });
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  USAGE,
  main,
  parseArgs
});
