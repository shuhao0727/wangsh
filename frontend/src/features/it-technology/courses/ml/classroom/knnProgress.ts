import type { GameProgress } from "./types";

/** 第 4 步五类成就计数：用于步骤徽章与报告卡。 */
export function countStep4Achievements(p: GameProgress): number {
  let n = 0;
  if (p.spyAttackWon && p.spyDefenseWon) n += 1;
  if (p.scaleBombWon && p.scaleDefenseWon) n += 1;
  if (p.sandboxVisited) n += 1;
  if (p.labLogs.length >= 1) n += 1;
  if (p.passedPythonLevels.length >= 1) n += 1;
  return n;
}
