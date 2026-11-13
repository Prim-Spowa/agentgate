import { readdirSync } from "node:fs";
import { join } from "node:path";

const IGNORED = new Set(["node_modules", ".git", ".angular", ".gradle", ".idea"]);

/** Convertit un motif (**, *, ?) en expression régulière sur un chemin en « / ». */
export function globToRegExp(glob: string): RegExp {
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

export function listFiles(root: string, max = 50000): string[] {
  const out: string[] = [];
  const stack = [""];
  while (stack.length && out.length < max) {
    const rel = stack.pop() as string;
    let entries;
    try {
      entries = readdirSync(join(root, rel), { withFileTypes: true });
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

export function findFiles(root: string, globs: string[]): string[] {
  const res = globs.filter(Boolean).map(globToRegExp);
  if (!res.length) return [];
  return listFiles(root).filter((f) => res.some((r) => r.test(f)));
}
