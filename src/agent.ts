import type { AgentDetection } from "./types.js";

/** Comptes connus d'agents de code. La liste se complète avec l'entrée agent-authors. */
export const KNOWN_AGENTS = [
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
  "opencode-agent[bot]",
];

// On se fie à l'adresse du co-auteur (ou à un nom sans ambiguïté), pas au prénom :
// « Claude Dupont <claude.dupont@exemple.fr> » est un humain.
const TRAILER =
  /^\s*co-authored-by:\s*(?:[^<\n]*<[^>\n]*(?:@anthropic\.com|@cursor\.com|@aider\.chat|@openai\.com|@devin\.ai|@sweep\.dev|copilot|codex|google-labs-jules|\[bot\]@users\.noreply\.github\.com)[^>\n]*>|(?:copilot|codex|cursor agent|devin|aider|opencode|claude code)\b)/im;
const SIGNATURE = /generated with \[?(claude code|codex|cursor|copilot|devin|aider|opencode)|claude-session:|🤖 generated/i;

export interface PrInfo {
  author: string;
  authorType?: string;
  labels: string[];
  branch: string;
  body?: string;
}

export interface AgentOptions {
  authors: string[];
  labels: string[];
  branchPrefixes: string[];
}

export function detectAgent(pr: PrInfo, commitMessages: string[], opt: AgentOptions): AgentDetection {
  const reasons: string[] = [];
  const login = pr.author.toLowerCase();
  const authors = new Set([...KNOWN_AGENTS, ...opt.authors.map((a) => a.toLowerCase())]);
  if (authors.has(login)) reasons.push(`auteur « ${pr.author} » connu comme agent`);

  const labels = new Set(opt.labels.map((l) => l.toLowerCase()));
  const hit = pr.labels.find((l) => labels.has(l.toLowerCase()));
  if (hit) reasons.push(`label « ${hit} »`);

  const prefix = opt.branchPrefixes.find((p) => p && pr.branch.toLowerCase().startsWith(p.toLowerCase()));
  if (prefix) reasons.push(`branche « ${pr.branch} » (préfixe ${prefix})`);

  const n = commitMessages.filter((m) => TRAILER.test(m) || SIGNATURE.test(m)).length;
  if (n) reasons.push(`${n} commit${n > 1 ? "s" : ""} co-signé${n > 1 ? "s" : ""} par un agent`);

  if (pr.body && SIGNATURE.test(pr.body)) reasons.push("description de PR signée par un agent");

  return { isAgent: reasons.length > 0, reasons };
}
