import { appendFileSync, readFileSync } from "node:fs";
import type { ChangedFile } from "./types.js";

export interface Context {
  repo: string;
  apiUrl: string;
  eventName: string;
  pr: {
    number: number;
    author: string;
    authorType?: string;
    labels: string[];
    branch: string;
    body?: string;
    sha?: string;
  } | null;
}

export function readContext(env: NodeJS.ProcessEnv = process.env): Context {
  let event: any = {};
  try {
    if (env.GITHUB_EVENT_PATH) event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
  } catch {
    /* événement illisible : on continue sans PR */
  }
  const p = event.pull_request;
  return {
    repo: env.GITHUB_REPOSITORY ?? "",
    apiUrl: env.GITHUB_API_URL ?? "https://api.github.com",
    eventName: env.GITHUB_EVENT_NAME ?? "",
    pr: p
      ? {
          number: p.number,
          author: p.user?.login ?? "",
          authorType: p.user?.type,
          labels: (p.labels ?? []).map((l: any) => String(l.name)),
          branch: p.head?.ref ?? "",
          body: p.body ?? "",
          sha: p.head?.sha,
        }
      : null,
  };
}

export class GitHub {
  constructor(
    private token: string,
    private ctx: Context,
    private fetchFn: typeof fetch = fetch,
  ) {}

  private async req(method: string, path: string, body?: unknown): Promise<any> {
    const res = await this.fetchFn(`${this.ctx.apiUrl}/repos/${this.ctx.repo}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "agentgate",
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`GitHub ${method} ${path} : ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res.status === 204 ? null : res.json();
  }

  private async paginate(path: string, maxPages = 30): Promise<any[]> {
    const out: any[] = [];
    for (let page = 1; page <= maxPages; page++) {
      const items = await this.req("GET", `${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
      out.push(...items);
      if (items.length < 100) break;
    }
    return out;
  }

  async changedFiles(pr: number): Promise<ChangedFile[]> {
    const items = await this.paginate(`/pulls/${pr}/files`);
    return items.map((f) => ({ path: f.filename, status: f.status, additions: f.additions, deletions: f.deletions, patch: f.patch }));
  }

  async commitMessages(pr: number): Promise<string[]> {
    const items = await this.paginate(`/pulls/${pr}/commits`, 3);
    return items.map((c) => String(c.commit?.message ?? ""));
  }

  /** Un seul commentaire par PR, mis à jour à chaque exécution. */
  async upsertComment(pr: number, marker: string, body: string): Promise<void> {
    const comments = await this.paginate(`/issues/${pr}/comments`, 10);
    const mine = comments.find((c) => typeof c.body === "string" && c.body.includes(marker));
    if (mine) await this.req("PATCH", `/issues/comments/${mine.id}`, { body });
    else await this.req("POST", `/issues/${pr}/comments`, { body });
  }
}

/* --- Dialogue avec le runner (équivalent minimal de @actions/core) --- */

const escData = (s: string) => s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");

export const log = {
  info: (m: string) => console.log(m),
  warning: (m: string) => console.log(`::warning::${escData(m)}`),
  error: (m: string) => console.log(`::error::${escData(m)}`),
  group: (name: string) => console.log(`::group::${escData(name)}`),
  endGroup: () => console.log("::endgroup::"),
};

export function setOutput(name: string, value: string, env: NodeJS.ProcessEnv = process.env): void {
  if (!env.GITHUB_OUTPUT) return;
  const delim = `agentgate_${Math.random().toString(36).slice(2)}`;
  appendFileSync(env.GITHUB_OUTPUT, `${name}<<${delim}\n${value}\n${delim}\n`);
}

export function writeSummary(markdown: string, env: NodeJS.ProcessEnv = process.env): void {
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
}
