#!/usr/bin/env node
/**
 * Standalone CLI test to inspect live commits, PRs, and contributor counts
 * for any GitHub repository without requiring a running MySQL database.
 *
 * Usage:
 *   node scripts/test-github-repo.mjs https://github.com/karthi06vsbian/client_kryadha [branch]
 */

const rawInput = process.argv[2] || "https://github.com/karthi06vsbian/client_kryadha";
const branch = process.argv[3] || "main";

const match = rawInput
  .trim()
  .replace(/\.git$/i, "")
  .replace(/\/+$/, "")
  .match(/^(?:https?:\/\/github\.com\/|git@github\.com:)?([a-zA-Z0-9._-]+)\/([a-zA-Z0-9._-]+)$/i);

if (!match) {
  console.error(
    "Invalid repository. Pass a GitHub URL (https://github.com/owner/repo) or owner/repo.",
  );
  process.exit(1);
}

const [, owner, repo] = match;
const headers = {
  Accept: "application/vnd.github+json",
  "User-Agent": "kryadha-repo-test",
};
if (process.env.GITHUB_TOKEN) {
  headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN.trim()}`;
}

async function gh(path) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers,
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`GitHub API ${res.status} for ${path}: ${body.slice(0, 200)}`);
  }
  return res.json();
}

const [repoInfo, commits, pulls] = await Promise.all([
  gh(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`),
  gh(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?sha=${encodeURIComponent(branch)}&per_page=30`,
  ),
  gh(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=all&per_page=30`,
  ),
]);

const byAuthor = new Map();
for (const c of commits) {
  const login = c.author?.login || c.commit?.author?.name || "unknown";
  const entry = byAuthor.get(login) || { author: login, commits: 0, prs: 0 };
  entry.commits += 1;
  byAuthor.set(login, entry);
}
for (const p of pulls) {
  const login = p.user?.login || "unknown";
  const entry = byAuthor.get(login) || { author: login, commits: 0, prs: 0 };
  entry.prs += 1;
  byAuthor.set(login, entry);
}

console.log(`\nRepository: ${repoInfo.full_name} (default branch: ${repoInfo.default_branch}, queried: ${branch})`);
console.log(`Fetched ${commits.length} recent commits and ${pulls.length} pull requests.\n`);

console.log("Contributions by author:");
console.table(
  [...byAuthor.values()].sort((a, b) => b.commits + b.prs - (a.commits + a.prs)),
);

console.log("Latest commits:");
console.table(
  commits.slice(0, 10).map((c) => ({
    sha: c.sha.slice(0, 7),
    author: c.author?.login || c.commit?.author?.name || "unknown",
    date: (c.commit?.author?.date || "").slice(0, 19).replace("T", " "),
    message: (c.commit?.message || "").split("\n")[0].slice(0, 70),
  })),
);

if (pulls.length > 0) {
  console.log("Recent pull requests:");
  console.table(
    pulls.slice(0, 10).map((p) => ({
      number: `#${p.number}`,
      author: p.user?.login || "unknown",
      state: p.merged_at ? "merged" : p.state,
      title: p.title.slice(0, 65),
    })),
  );
}
