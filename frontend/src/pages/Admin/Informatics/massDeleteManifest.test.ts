import { describe, expect, it } from "vitest";
import {
  parseGithubRepoUrl,
  parsePendingDeletePaths,
  parsePendingDeleteToken,
  resolveMassDeleteConfirmation,
  resolvePendingDeletePaths,
  resolvePendingDeleteToken,
} from "./massDeleteManifest";

describe("parsePendingDeletePaths", () => {
  it("parses standard mass-delete manifest JSON array", () => {
    const summary =
      '本次同步将删除 2/3 篇同步笔记，超过半数，已停止。待删清单：["chapters/2.typ", "chapters/3.typ"]。请核对待删清单无误后再确认删除。';
    expect(parsePendingDeletePaths(summary)).toEqual([
      "chapters/2.typ",
      "chapters/3.typ",
    ]);
  });

  it("parses manifest when filenames contain square brackets", () => {
    const summary =
      '本次同步将删除 2/2 篇同步笔记，超过半数，已停止。待删清单：["chapters/alg/[DP]背包.typ", "chapters/alg/[图论]最短路.typ"]。请核对待删清单无误后再确认删除。';
    expect(parsePendingDeletePaths(summary)).toEqual([
      "chapters/alg/[DP]背包.typ",
      "chapters/alg/[图论]最短路.typ",
    ]);
  });

  it("parses drift error manifest with nested brackets and multiple paths", () => {
    const summary =
      '待删清单已发生变化（上游仓库已更新），已停止删除。当前待删清单：["chapters/[A]/1[2].typ", "chapters/b.typ"]。请重新核对待删清单后再确认。';
    expect(parsePendingDeletePaths(summary)).toEqual([
      "chapters/[A]/1[2].typ",
      "chapters/b.typ",
    ]);
  });

  it("parses manifest when a filename contains ]。", () => {
    const summaryWithPeriodAfterBracket =
      '本次同步将删除 2/2 篇同步笔记，超过半数，已停止。待删清单：["chapters/alg/[DP]。背包.typ", "chapters/alg/[图论]最短路.typ"]。请核对待删清单无误后再确认删除。';
    expect(parsePendingDeletePaths(summaryWithPeriodAfterBracket)).toEqual([
      "chapters/alg/[DP]。背包.typ",
      "chapters/alg/[图论]最短路.typ",
    ]);
  });

  it("prefers non-greedy match before 。 when suffix also contains brackets", () => {
    const summary =
      '本次同步将删除 1/1 篇同步笔记，超过半数，已停止。待删清单：["chapters/alg/[DP]背包.typ"]。请核对[重要]提示';
    expect(parsePendingDeletePaths(summary)).toEqual([
      "chapters/alg/[DP]背包.typ",
    ]);
  });

  it("handles ]。 inside filename together with trailing [...] brackets in suffix", () => {
    const summary =
      '本次同步将删除 2/2 篇同步笔记，超过半数，已停止。待删清单：["chapters/alg/[DP]。背包.typ", "chapters/alg/[图论]。最短路.typ"]。请核对[重要][二次确认]提示';
    expect(parsePendingDeletePaths(summary)).toEqual([
      "chapters/alg/[DP]。背包.typ",
      "chapters/alg/[图论]。最短路.typ",
    ]);
  });

  it("handles escaped quotes, backslashes, and closing brackets inside JSON strings", () => {
    const paths = [
      'chapters/quote"[a]".typ',
      'chapters/slash\\end"]。tail.typ',
      'chapters/nested[[x]]"y"\\.typ',
    ];
    const summary = `待删清单已发生变化（上游仓库已更新），已停止删除。当前待删清单：${JSON.stringify(paths)}。请核对[尾部提示]`;
    expect(parsePendingDeletePaths(summary)).toEqual(paths);
  });

  it("handles marker text inside filename and earlier prose markers", () => {
    const paths = [
      'chapters/待删清单：["fake"].typ',
      "chapters/real.typ",
    ];
    const summary = `说明：待删清单：请先核对。当前待删清单：${JSON.stringify(paths)}。完毕[ok]`;
    expect(parsePendingDeletePaths(summary)).toEqual(paths);
  });

  it("parses large manifest (>150 paths, >6000 chars) cleanly", () => {
    const paths = Array.from(
      { length: 160 },
      (_, idx) => `chapters/algo/unit_${String(idx).padStart(3, "0")}_[DP]。note.typ`,
    );
    const summary = `本次同步将删除 160/160 篇同步笔记，超过半数，已停止。待删清单：${JSON.stringify(paths)}。请核对[大清单]`;
    expect(summary.length).toBeGreaterThan(6000);
    expect(parsePendingDeletePaths(summary)).toEqual(paths);
  });

  it("returns undefined for empty, malformed, truncated, or non-string manifests", () => {
    expect(parsePendingDeletePaths(undefined)).toBeUndefined();
    expect(parsePendingDeletePaths(null)).toBeUndefined();
    expect(parsePendingDeletePaths("")).toBeUndefined();
    expect(parsePendingDeletePaths("同步失败：无清单")).toBeUndefined();
    expect(parsePendingDeletePaths("待删清单：[]。")).toBeUndefined();
    expect(parsePendingDeletePaths("待删清单：[123]。")).toBeUndefined();
    expect(parsePendingDeletePaths('待删清单：[""]。')).toBeUndefined();
    expect(parsePendingDeletePaths('待删清单：["   "]。')).toBeUndefined();
    expect(
      parsePendingDeletePaths('待删清单：{"path": "a.typ"}。'),
    ).toBeUndefined();
    expect(parsePendingDeletePaths("待删清单：[broken-json]。")).toBeUndefined();
    expect(
      parsePendingDeletePaths('待删清单：["chapters/a.typ", "chapters/b.typ'),
    ).toBeUndefined();
    expect(
      parsePendingDeletePaths('待删清单：[["chapters/a.typ"]]。'),
    ).toBeUndefined();
  });
});

describe("resolvePendingDeletePaths", () => {
  it("prefers structured pending_delete_paths over error_summary", () => {
    const structured = Array.from(
      { length: 150 },
      (_, i) => `chapters/c${String(i).padStart(3, "0")}.typ`,
    );
    const summarizedError =
      "本次同步将删除 150/150 篇同步笔记，超过半数，已停止。待删清单：共 150 项（前 5 项：chapters/c000.typ 等，完整清单见结构化字段）。";
    expect(resolvePendingDeletePaths(structured, summarizedError)).toEqual(
      structured,
    );
  });

  it("falls back to parsePendingDeletePaths when structured paths are absent or empty", () => {
    const summary =
      '待删清单已发生变化（上游仓库已更新），已停止删除。当前待删清单：["chapters/a.typ", "chapters/b.typ"]。请重新核对待删清单后再确认。';
    expect(resolvePendingDeletePaths(undefined, summary)).toEqual([
      "chapters/a.typ",
      "chapters/b.typ",
    ]);
    expect(resolvePendingDeletePaths(null, summary)).toEqual([
      "chapters/a.typ",
      "chapters/b.typ",
    ]);
    expect(resolvePendingDeletePaths([], summary)).toEqual([
      "chapters/a.typ",
      "chapters/b.typ",
    ]);
  });

  it("returns undefined when neither structured paths nor summary has a valid manifest", () => {
    expect(resolvePendingDeletePaths([], "当前待删清单：[]。")).toBeUndefined();
    expect(resolvePendingDeletePaths(null, "编译失败")).toBeUndefined();
  });
});

describe("parsePendingDeleteToken and resolvePendingDeleteToken", () => {
  const sampleToken = "a".repeat(32) + "0123456789abcdef".repeat(2);

  it("extracts 64-hex token placed before large summarized or raw manifest", () => {
    const summary =
      "本次同步将删除 150/150 篇同步笔记，超过半数，已停止。确认令牌：" +
      sampleToken.toUpperCase() +
      "。待删清单：共 150 项（前 5 项：chapters/a.typ 等，完整清单见结构化字段）。";
    expect(parsePendingDeleteToken(summary)).toBe(sampleToken);
  });

  it("returns undefined for missing, short, or non-hex tokens", () => {
    expect(parsePendingDeleteToken(undefined)).toBeUndefined();
    expect(parsePendingDeleteToken(null)).toBeUndefined();
    expect(parsePendingDeleteToken('待删清单：["chapters/a.typ"]。')).toBeUndefined();
    expect(parsePendingDeleteToken("确认令牌：deadbeef。")).toBeUndefined();
    expect(parsePendingDeleteToken("确认令牌：" + "g".repeat(64) + "。")).toBeUndefined();
  });

  it("prefers structured confirm_delete_token and falls back to summary", () => {
    const otherToken = "f".repeat(64);
    const summary = "确认令牌：" + otherToken + '。待删清单：["chapters/a.typ"]。';
    expect(resolvePendingDeleteToken("  " + sampleToken.toUpperCase() + "  ", summary)).toBe(
      sampleToken,
    );
    expect(resolvePendingDeleteToken(undefined, summary)).toBe(otherToken);
    expect(resolvePendingDeleteToken(null, summary)).toBe(otherToken);
    expect(resolvePendingDeleteToken("invalid-short", summary)).toBe(otherToken);
    expect(resolvePendingDeleteToken(null, "无令牌错误")).toBeUndefined();
  });
});

describe("parseGithubRepoUrl and resolveMassDeleteConfirmation", () => {
  const sampleToken = "b".repeat(64);
  const baseRun = {
    id: 42,
    status: "failed",
    repo_owner: "synthetic",
    repo_name: "notes",
    branch: "main",
    pending_delete_paths: ["chapters/1.typ", "chapters/2.typ"],
    confirm_delete_token: sampleToken,
  };
  const baseSettings = {
    repo_url: "https://github.com/synthetic/notes.git",
    repo_owner: "synthetic",
    repo_name: "notes",
    branch: "main",
  };
  const baseForm = {
    repo_url: "https://github.com/synthetic/notes",
    branch: "main",
  };

  it("parses HTTPS and SSH GitHub URLs consistently with backend", () => {
    expect(parseGithubRepoUrl("https://github.com/synthetic/notes.git")).toEqual({
      repo_owner: "synthetic",
      repo_name: "notes",
    });
    expect(parseGithubRepoUrl("git@github.com:synthetic/notes.git")).toEqual({
      repo_owner: "synthetic",
      repo_name: "notes",
    });
    expect(parseGithubRepoUrl("invalid-url")).toBeUndefined();
  });

  it("allows confirmation only when run, saved settings, form, and task status match", () => {
    const res = resolveMassDeleteConfirmation({
      lastRun: baseRun,
      syncSettings: baseSettings,
      syncForm: baseForm,
      syncTaskStatus: {
        task_id: "celery-1",
        state: "FAILURE",
        ready: true,
        run_id: 42,
        repo_owner: "synthetic",
        repo_name: "notes",
        branch: "main",
      },
    });
    expect(res.canConfirm).toBe(true);
    expect(res.targetMatched).toBe(true);
    expect(res.runId).toBe(42);
    expect(res.targetLabel).toBe("synthetic/notes@main");
  });

  it("blocks confirmation when form or saved settings switch branch or repo", () => {
    const formChanged = resolveMassDeleteConfirmation({
      lastRun: baseRun,
      syncSettings: baseSettings,
      syncForm: { ...baseForm, branch: "dev" },
    });
    expect(formChanged.targetMatched).toBe(false);
    expect(formChanged.canConfirm).toBe(false);

    const settingsChanged = resolveMassDeleteConfirmation({
      lastRun: baseRun,
      syncSettings: { ...baseSettings, branch: "release" },
      syncForm: { ...baseForm, branch: "release" },
    });
    expect(settingsChanged.targetMatched).toBe(false);
    expect(settingsChanged.canConfirm).toBe(false);
  });

  it("blocks confirmation when finished task run_id is missing or mismatches lastRun", () => {
    const missingTaskRun = resolveMassDeleteConfirmation({
      lastRun: baseRun,
      syncSettings: baseSettings,
      syncForm: baseForm,
      syncTaskStatus: {
        task_id: "celery-legacy",
        state: "FAILURE",
        ready: true,
        run_id: null,
      },
    });
    expect(missingTaskRun.targetMatched).toBe(false);
    expect(missingTaskRun.canConfirm).toBe(false);

    const mismatchedTaskRun = resolveMassDeleteConfirmation({
      lastRun: baseRun,
      syncSettings: baseSettings,
      syncForm: baseForm,
      syncTaskStatus: {
        task_id: "celery-2",
        state: "FAILURE",
        ready: true,
        run_id: 99,
      },
    });
    expect(mismatchedTaskRun.targetMatched).toBe(false);
    expect(mismatchedTaskRun.canConfirm).toBe(false);
  });
});
