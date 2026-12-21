import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CONFIG_PATH = path.join(__dirname, "config.json");
const DATA_DIR = path.join(__dirname, "data");
const OUTPUT_PATH = path.join(DATA_DIR, "github.json");

const QUERY = `
query ProfileData($login: String!) {
  user(login: $login) {
    login
    name
    followers {
      totalCount
    }
    pullRequests(states: [OPEN, CLOSED, MERGED]) {
      totalCount
    }
    issues(states: [OPEN, CLOSED]) {
      totalCount
    }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      totalPullRequestContributions
      totalIssueContributions
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
          }
        }
      }
    }
    repositories(
      first: 100
      ownerAffiliations: OWNER
      isFork: false
      privacy: PUBLIC
      orderBy: { field: STARGAZERS, direction: DESC }
    ) {
      totalCount
      nodes {
        name
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
  }
}
`;

async function main() {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    console.log(
      "No GITHUB_TOKEN found in environment; skipping GitHub API fetch (renderer will use sample data if no cached data exists)."
    );
    process.exit(0);
  }

  const config = JSON.parse(await fs.readFile(CONFIG_PATH, "utf8"));
  const username = config.username;
  if (!username) {
    console.error("Missing 'username' in profile/config.json");
    process.exit(1);
  }

  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "profile-cards-fetcher",
    },
    body: JSON.stringify({
      query: QUERY,
      variables: { login: username },
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`GitHub GraphQL HTTP ${response.status}: ${body}`);
  }

  const payload = await response.json();
  if (payload.errors?.length) {
    throw new Error(`GitHub GraphQL error: ${JSON.stringify(payload.errors)}`);
  }

  const user = payload.data?.user;
  if (!user) {
    throw new Error(`GitHub user "${username}" not found.`);
  }

  const repos = user.repositories?.nodes ?? [];
  const stars = repos.reduce((sum, repo) => sum + (repo.stargazerCount ?? 0), 0);

  const langTotals = new Map();
  for (const repo of repos) {
    for (const edge of repo.languages?.edges ?? []) {
      const name = edge.node?.name;
      if (!name) continue;
      const prev = langTotals.get(name) ?? { name, color: edge.node.color, size: 0 };
      prev.size += edge.size ?? 0;
      langTotals.set(name, prev);
    }
  }

  const languages = [...langTotals.values()].sort((a, b) => b.size - a.size);

  const calendar = user.contributionsCollection?.contributionCalendar;
  const output = {
    fetchedAt: new Date().toISOString(),
    username: user.login,
    followers: user.followers?.totalCount ?? 0,
    commits:
      (user.contributionsCollection?.totalCommitContributions ?? 0) +
      (user.contributionsCollection?.restrictedContributionsCount ?? 0),
    prs: user.pullRequests?.totalCount ?? 0,
    issues: user.issues?.totalCount ?? 0,
    stars,
    repos: user.repositories?.totalCount ?? repos.length,
    totalContributions: calendar?.totalContributions ?? 0,
    weeks: calendar?.weeks ?? [],
    languages,
  };

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(output, null, 2) + "\n", "utf8");
  console.log(`Saved GitHub data for @${user.login} to ${path.relative(ROOT, OUTPUT_PATH)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
