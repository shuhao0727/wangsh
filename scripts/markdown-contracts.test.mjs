import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import test from "node:test";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function writeFixtureFile(root, relativePath, content) {
  const file = path.join(root, relativePath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function runFixture(candidate, summaryLines, setup) {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "wangsh-markdown-contracts-"));
  const fixtureRoot = path.join(tempRoot, "repo");
  fs.mkdirSync(fixtureRoot);

  writeFixtureFile(
    fixtureRoot,
    "README.md",
    "# Fixture\n\n[Candidate](docs/plans/candidate.md)\n",
  );
  writeFixtureFile(
    fixtureRoot,
    "docs/features/LEARNING.md",
    [
      "# Learning",
      "",
      "- `ml/chapters/`（1 个）",
      "- `ai/chapters/`（1 个）",
      "- `agents/chapters/`（1 个）",
      "",
    ].join("\n"),
  );
  for (const moduleName of ["ml", "ai", "agents"]) {
    writeFixtureFile(
      fixtureRoot,
      `frontend/src/features/it-technology/courses/${moduleName}/chapters/one.md`,
      `# ${moduleName}\n`,
    );
  }
  writeFixtureFile(
    fixtureRoot,
    "docs/features/ASSESSMENT.md",
    [
      "# Assessment",
      "",
      "> 状态：active",
      "> Owner：assessment",
      "",
      "[hot](assessment/hot_agent.md)",
      "[chain](assessment/chain_agent.md)",
      "",
    ].join("\n"),
  );
  writeFixtureFile(
    fixtureRoot,
    "docs/features/assessment/hot_agent.md",
    "# Hot Agent\n",
  );
  writeFixtureFile(
    fixtureRoot,
    "docs/features/assessment/chain_agent.md",
    "# Chain Agent\n",
  );
  const summary = summaryLines.join("\n");
  writeFixtureFile(
    fixtureRoot,
    "docs/testing/TEST_STATUS.md",
    `# Test status\n\n> 状态：active\n> Owner：testing\n\n${summary}\n`,
  );
  writeFixtureFile(
    fixtureRoot,
    "docs/archive/README.md",
    "# Archive\n\n> 状态：active\n> Owner：docs\n",
  );
  writeFixtureFile(fixtureRoot, "docs/plans/candidate.md", candidate);

  writeFixtureFile(
    fixtureRoot,
    "scripts/check-markdown-contracts.mjs",
    fs.readFileSync(path.join(repoRoot, "scripts/check-markdown-contracts.mjs"), "utf8"),
  );
  setup?.(fixtureRoot);

  const git = spawnSync("git", ["init", "-q"], { cwd: fixtureRoot, encoding: "utf8" });
  assert.equal(git.status, 0, git.stderr);

  const result = spawnSync(process.execPath, ["scripts/check-markdown-contracts.mjs"], {
    cwd: fixtureRoot,
    encoding: "utf8",
  });
  fs.rmSync(tempRoot, { recursive: true, force: true });
  return result;
}

test("repository Markdown contracts pass", () => {
  const result = spawnSync(process.execPath, ["scripts/check-markdown-contracts.mjs"], {
    cwd: repoRoot,
    encoding: "utf8",
  });

  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`.trim());
  assert.match(result.stdout, /Markdown contracts passed/);
});

test("pytest's local README is allowed only when excluded from the document set", () => {
  const candidate = "# Candidate\n\n> 状态：active\n> Owner：docs\n";
  const cacheReadme = "backend/.pytest_cache/README.md";
  const setup = (root) => writeFixtureFile(root, cacheReadme, "# pytest cache\n");
  const local = runFixture(candidate, ["11 files / 3 links / 0 missing"], (root) => {
    setup(root);
    writeFixtureFile(root, ".gitignore", ".pytest_cache/\n");
  });
  assert.equal(local.status, 0, local.stderr);
  const deliverable = runFixture(candidate, ["12 files / 3 links / 0 missing"], setup);
  assert.notEqual(deliverable.status, 0);
  assert.match(deliverable.stderr, /backend\/\.pytest_cache\/README\.md: generated Markdown/);
});

test("rejects absolute links that escape the repository", () => {
  const result = runFixture(
    "# Candidate\n\n> 状态：active\n> Owner：docs\n\n[outside](/etc/passwd)\n",
    ["11 files / 4 links / 0 missing"],
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /outside repository/);
});

test("rejects symlink links that escape the repository", () => {
  const result = runFixture(
    "# Candidate\n\n> 状态：active\n> Owner：docs\n\n[outside](passwd-link)\n",
    ["11 files / 4 links / 0 missing"],
    (fixtureRoot) => {
      fs.symlinkSync("/etc/passwd", path.join(fixtureRoot, "docs/plans/passwd-link"));
    },
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /outside repository/);
});

test("rejects links to files excluded by gitignore", () => {
  // 本地存在但被忽略的文件（如 .claude/ 下的规则）在 CI 干净检出里不存在，
  // 若不在此拦截，只有推送后才会失败。
  const result = runFixture(
    "# Candidate\n\n> 状态：active\n> Owner：docs\n\n[rules](local-rules.md)\n",
    ["11 files / 4 links / 0 missing"],
    (fixtureRoot) => {
      writeFixtureFile(fixtureRoot, "docs/plans/local-rules.md", "# Local\n");
      writeFixtureFile(fixtureRoot, "docs/plans/.gitignore", "local-rules.md\n");
    },
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /not tracked by git/);
});

test("requires lifecycle metadata in the document preamble", () => {
  const result = runFixture(
    "# Candidate\n\n```yaml\nstatus: active\nowner: docs\n```\n",
    ["11 files / 3 links / 0 missing"],
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /missing lifecycle status/);
  assert.match(result.stderr, /missing owner/);
});

test("applies redirect rules to YAML frontmatter", () => {
  const result = runFixture(
    "---\nstatus: redirect\nowner: docs\n---\n\n# Candidate\n\nNo target.\n",
    ["11 files / 3 links / 0 missing"],
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /redirect has no target link/);
});

test("requires the exact derived Markdown summary", () => {
  const result = runFixture(
    "# Candidate\n\n> 状态：active\n> Owner：docs\n",
    ["files: 11", "links: 3"],
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /stale Markdown summary/);
});

test("rejects documents recreated in the retired Docker directory", () => {
  const result = runFixture(
    "# Candidate\n\n> 状态：active\n> Owner：docs\n",
    ["12 files / 3 links / 0 missing"],
    (fixtureRoot) => {
      writeFixtureFile(
        fixtureRoot,
        "docs/docker/README.md",
        "# Old entry\n\n> 状态：active\n> Owner：docs\n",
      );
    },
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /retired documentation directory/);
  assert.doesNotMatch(result.stderr, /stale Markdown summary/);
});

test("includes Chinese archive filenames in the Markdown summary", () => {
  const result = runFixture(
    "# Candidate\n\n> 状态：active\n> Owner：docs\n",
    ["12 files / 4 links / 0 missing"],
    (fixtureRoot) => {
      writeFixtureFile(
        fixtureRoot,
        "docs/archive/reviews/中文审查记录.md",
        "# 中文审查记录\n\n> 状态：archived\n> Owner：docs\n",
      );
      fs.appendFileSync(
        path.join(fixtureRoot, "docs/archive/README.md"),
        "\n[中文审查记录](reviews/中文审查记录.md)\n",
      );
    },
  );

  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`.trim());
  assert.match(result.stdout, /12 files \/ 4 links \/ 0 missing/);
});

test("rejects Chinese archive files missing from the archive index", () => {
  const result = runFixture(
    "# Candidate\n\n> 状态：active\n> Owner：docs\n",
    ["12 files / 3 links / 0 missing"],
    (fixtureRoot) => {
      writeFixtureFile(
        fixtureRoot,
        "docs/archive/reviews/中文审查记录.md",
        "# 中文审查记录\n\n> 状态：archived\n> Owner：docs\n",
      );
    },
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /中文审查记录\.md: missing from archive index/);
  assert.doesNotMatch(result.stderr, /stale Markdown summary/);
});

test("checks reference-style links", () => {
  const result = runFixture(
    [
      "# Candidate",
      "",
      "> 状态：active",
      "> Owner：docs",
      "",
      "[outside][passwd]",
      "",
      "[passwd]: /etc/passwd",
      "",
    ].join("\n"),
    ["11 files / 3 links / 0 missing", "11 files / 4 links / 0 missing"],
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /outside repository/);
});

test("ignores links in tilde-fenced and inline code", () => {
  const result = runFixture(
    [
      "# Candidate",
      "",
      "> 状态：active",
      "> Owner：docs",
      "",
      "~~~markdown",
      "[fenced](/definitely-missing-fenced)",
      "~~~",
      "",
      "`[inline](/definitely-missing-inline)`",
      "",
    ].join("\n"),
    ["11 files / 3 links / 0 missing", "11 files / 5 links / 0 missing"],
  );

  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`.trim());
});

test("rejects an unbalanced tilde fence", () => {
  const result = runFixture(
    [
      "# Candidate",
      "",
      "> 状态：active",
      "> Owner：docs",
      "",
      "~~~markdown",
      "never closed",
      "",
    ].join("\n"),
    ["11 files / 3 links / 0 missing"],
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /unbalanced fenced code blocks/);
});

test("Markdown-only changes trigger the Markdown quality workflow", () => {
  const workflowPath = path.join(repoRoot, ".github/workflows/markdown-quality.yml");
  assert.equal(fs.existsSync(workflowPath), true, "markdown-quality workflow is missing");

  const workflow = fs.readFileSync(workflowPath, "utf8");
  assert.match(workflow, /pull_request:[\s\S]*paths:[\s\S]*"\*\*\/\*\.md"/);
  assert.match(workflow, /push:[\s\S]*branches:[\s\S]*main/);
  assert.match(workflow, /scripts\/check-markdown-contracts\.mjs/);
  assert.match(workflow, /scripts\/markdown-contracts\.test\.mjs/);
  assert.match(workflow, /\.github\/workflows\/markdown-quality\.yml/);
  assert.match(workflow, /permissions:[\s\S]*contents:\s*read/);
  assert.match(workflow, /actions\/checkout@v4/);
  assert.match(workflow, /actions\/setup-node@v4[\s\S]*node-version:\s*"20"/);
  assert.match(workflow, /node --test scripts\/markdown-contracts\.test\.mjs/);
});
