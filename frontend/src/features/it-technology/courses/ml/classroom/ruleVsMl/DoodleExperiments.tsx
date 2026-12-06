import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Plus,
  RotateCcw,
  Scale,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { showMessage } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { ConceptTipPopover } from "../../../../classroom/ClassroomGuidance";
import { MathFormula, MathFormulaCard } from "../../../../classroom/MathFormula";
import { DoodlePad, DoodleThumb } from "./DoodlePad";
import {
  buildDiverseSupplementSamples,
  buildShortcutLabData,
  buildStarterSamples,
  classifyDoodleByMl,
  computeClassAttentionHeatmap,
  countInk,
  createEmptyGrid,
  evaluateDiversityFairness,
  type DoodleClassDef,
  type DoodleClassId,
  type DoodleSample,
} from "./doodleEngine";

/* ============================================================================
 * 关卡 1：捷径学习抓包实验室（复刻「狼 vs 哈士奇雪地背景」真实 AI 翻车）
 * ============================================================================ */
interface ShortcutTrapLabProps {
  classes: DoodleClassDef[];
  completed: boolean;
  onPass: () => void;
}

export const ShortcutTrapLab: React.FC<ShortcutTrapLabProps> = ({
  classes,
  completed,
  onPass,
}) => {
  const labData = useMemo(() => buildShortcutLabData(), []);
  const [cleaned, setCleaned] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [testKind, setTestKind] = useState<"trapBolt" | "cleanHeart">("trapBolt");

  const activeTrain = cleaned ? labData.cleanTrain : labData.stampedTrain;
  const activeQuery =
    testKind === "trapBolt" ? labData.trapBoltWithStamp : labData.cleanHeartNoStamp;
  const trueLabel: DoodleClassId = testKind === "trapBolt" ? "bolt" : "heart";

  const pred = useMemo(
    () =>
      classifyDoodleByMl(activeQuery, activeTrain, {
        normalizePosition: false,
        shortcutBoost: !cleaned,
      }),
    [activeQuery, activeTrain, cleaned],
  );

  const heatmap = useMemo(
    () => computeClassAttentionHeatmap(activeTrain, "heart"),
    [activeTrain],
  );

  const getCls = (id: DoodleClassId) => classes.find((c) => c.id === id) ?? classes[0];
  const predCls = getCls(pred.predicted);
  const trueCls = getCls(trueLabel);
  const isFooled = pred.predicted !== trueLabel;

  const handleCleanStamp = () => {
    setCleaned(true);
    setShowHeatmap(true);
    setTestKind("trapBolt");
    onPass();
    showMessage.success("破案成功！擦除左下角作弊水印重训后，AI 终于开始认真看图形本身！");
  };

  return (
    <div className="grid gap-6 text-xs lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-5">
        <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ws-color-text)]">
              <AlertTriangle className="h-4 w-4 text-[var(--ws-color-warning)]" />
              复刻经典 AI 翻车：雪地水印捷径陷阱
            </span>
            <div className="flex items-center gap-1.5">
              <ConceptTipPopover label="热力图怎么看？" title="像素视线热力图读法" align="right">
                <p className="m-0">
                  每个格子显示{" "}
                  <MathFormula tex={String.raw`h_i = \bar{x}_i^{(+)} - \bar{x}_i^{(-)}`} />
                  ：<strong>越红</strong>说明该像素在「爱心」样本里出现频率远高于其他类，AI 就会死盯这个位置。
                </p>
              </ConceptTipPopover>
              {completed && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ws-color-success-soft)] px-2 py-0.5 font-semibold text-[var(--ws-color-success)]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  已破案
                </span>
              )}
            </div>
          </div>

          <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
            训练库所有「爱心」左下角都意外带有 <strong>4×4 水印</strong>，模型在训练集上拿了{" "}
            <strong className="font-mono">100%</strong> 满分——点下方按钮测它是否真懂图形。
          </p>

          <div className="space-y-2 rounded-lg bg-[var(--ws-color-surface-2)] p-3">
            <div className="font-semibold text-[var(--ws-color-text)]">
              1. 选一张“捉妖测试图”考考这个 100 分 AI：
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTestKind("trapBolt")}
                className={cn(
                  "rounded-md border px-2.5 py-2 text-left font-medium",
                  testKind === "trapBolt"
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                )}
              >
                ⚡ 盖了角标的闪电
              </button>
              <button
                type="button"
                onClick={() => setTestKind("cleanHeart")}
                className={cn(
                  "rounded-md border px-2.5 py-2 text-left font-medium",
                  testKind === "cleanHeart"
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]",
                )}
              >
                ♥ 去掉角标的纯爱心
              </button>
            </div>
          </div>

          <div
            className={cn(
              "space-y-1.5 rounded-lg border p-3.5",
              isFooled
                ? "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)]"
                : "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)]",
            )}
          >
            <div className="flex items-center justify-between font-semibold">
              <span>
                真实图形：{trueCls.emoji} {trueCls.name}
              </span>
              <span className="font-mono tabular-nums">
                AI 判定：{predCls.emoji} {predCls.name}（{pred.confidence.toFixed(0)}%）
              </span>
            </div>
            <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
              {isFooled
                ? "当场露馅！AI 指着一道闪电大喊它是「爱心」——它根本没学什么是爱心，只在偷瞄左下角的 4×4 印章！"
                : "识别正确！擦除作弊角标后，AI 只能老老实实通过图形轮廓本身来判断。"}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              variant={showHeatmap ? "default" : "outline"}
              onClick={() => setShowHeatmap((v) => !v)}
              className="h-9 flex-1 gap-1.5 text-xs"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{showHeatmap ? "已开启 AI 视线热力图" : "开启 AI 视线热力图抓包"}</span>
            </Button>
            {!cleaned ? (
              <Button
                type="button"
                size="sm"
                onClick={handleCleanStamp}
                className="h-9 flex-1 gap-1.5 text-xs"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>清洗角标并重训 AI！</span>
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setCleaned(false)}
                className="h-9 gap-1 px-3 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                复现作弊陷阱
              </Button>
            )}
          </div>
        </div>

        {/* 训练库缩略图证据 */}
        <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
          <div className="font-semibold text-[var(--ws-color-text)]">
            当前训练库样本证据（{cleaned ? "已清洗角标" : "注意所有爱心左下角的红框印章！"}）
          </div>
          <div className="flex flex-wrap gap-2">
            {activeTrain.map((s) => (
              <div key={s.id} className="flex flex-col items-center gap-1">
                <DoodleThumb grid={s.grid} size={44} highlightCorner={!cleaned} />
                <span className="font-mono text-xs text-[var(--ws-color-text-tertiary)]">
                  {getCls(s.label).emoji}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-center gap-6">
          <DoodlePad
            grid={activeQuery}
            readOnly
            sizePx={240}
            highlightCornerZone={!cleaned}
            label={testKind === "trapBolt" ? "输入给 AI 的图：盖了角标的闪电" : "输入给 AI 的图：纯爱心"}
          />
          <DoodlePad
            grid={activeQuery}
            readOnly
            sizePx={240}
            heatmap={showHeatmap ? heatmap : undefined}
            highlightCornerZone={!cleaned && showHeatmap}
            label={
              showHeatmap
                ? cleaned
                  ? "清洗后 AI 视线热力图（红色聚焦在爱心轮廓！）"
                  : "抓包！AI 视线热力图（左下角角标飙红！）"
                : "点击左侧「开启 AI 视线热力图抓包」透视 AI 大脑"
            }
          />
        </div>

        <MathFormulaCard
          className="w-full"
          label="可解释性热力图 · 像素关注度"
          tex={String.raw`h_i = \bar{x}_i^{(\text{爱心})} - \bar{x}_i^{(\text{其他})} \in [-1, 1]`}
          plainExplain="若左下角水印只在爱心类出现，则对应像素的均值差直接逼近 +1（飙红），暴露 AI 正在走捷径；清洗水印重训后，高热区才会回到爱心轮廓本身。"
          legend={[
            { tex: String.raw`\bar{x}_i^{(\text{爱心})}`, meaning: "第 i 个像素在爱心训练样本中的平均墨水值" },
            { tex: String.raw`\bar{x}_i^{(\text{其他})}`, meaning: "第 i 个像素在闪电/笑脸样本中的平均墨水值" },
            { tex: String.raw`h_i > 0`, meaning: "标红显示：AI 识别爱心时重点依赖的像素位置" },
          ]}
        />
      </div>
    </div>
  );
};

/* ============================================================================
 * 关卡 2：偏食数据与算法公平性实验室（为什么 AI 会对少数群体失明？）
 * ============================================================================ */
interface DiversityFairnessLabProps {
  classes: DoodleClassDef[];
  completed: boolean;
  onPass: () => void;
}

export const DiversityFairnessLab: React.FC<DiversityFairnessLabProps> = ({
  classes,
  completed,
  onPass,
}) => {
  const starter = useMemo(() => buildStarterSamples(), []);
  const diverseSupplement = useMemo(() => buildDiverseSupplementSamples(), []);

  const [includeDiverse, setIncludeDiverse] = useState(false);
  const [normalizePos, setNormalizePos] = useState(false);
  const [customExtras, setCustomExtras] = useState<DoodleSample[]>([]);
  const [miniPad, setMiniPad] = useState<number[]>(() => createEmptyGrid());
  const [miniLabel, setMiniLabel] = useState<DoodleClassId>("heart");

  const activeTrain = useMemo(
    () => [...starter, ...(includeDiverse ? diverseSupplement : []), ...customExtras],
    [starter, includeDiverse, diverseSupplement, customExtras],
  );

  const evalRes = useMemo(
    () => evaluateDiversityFairness(activeTrain, normalizePos),
    [activeTrain, normalizePos],
  );

  const checkPass = (nextDiverse: boolean, nextNorm: boolean, nextExtras: DoodleSample[]) => {
    const pool = [...starter, ...(nextDiverse ? diverseSupplement : []), ...nextExtras];
    const r = evaluateDiversityFairness(pool, nextNorm);
    if (r.minorityAcc >= 83 && r.fairnessGap <= 17 && !completed) {
      onPass();
      showMessage.success(
        `破除偏见成功！少数派画风识别率跃升至 ${r.minorityAcc}%，公平差距缩小到 ${r.fairnessGap}%！`,
      );
    }
  };

  const getCls = (id: DoodleClassId) => classes.find((c) => c.id === id) ?? classes[0];

  return (
    <div className="grid gap-6 text-xs lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-5">
        <div className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ws-color-text)]">
              <Scale className="h-4 w-4 text-[var(--ws-color-primary)]" />
              偏食数据与算法公平性实验室
            </span>
            <div className="flex items-center gap-1.5">
              <ConceptTipPopover label="两种纠偏有何不同？" title="数据扩充 vs 特征工程" align="right">
                <p className="m-0">
                  <strong>方案 A（补多元样本）</strong>从源头丰富数据覆盖面；<strong>方案 B（居中归一化）</strong>通过预处理消除位移差异。工程上常双管齐下。
                </p>
              </ConceptTipPopover>
              {completed && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ws-color-success-soft)] px-2 py-0.5 font-semibold text-[var(--ws-color-success)]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  已通关
                </span>
              )}
            </div>
          </div>

          <p className="m-0 leading-relaxed text-[var(--ws-color-text-secondary)]">
            只喂「居中大画风」训练后，点下方任一纠偏方案，观察右侧多数派与少数派准确率及公平差距{" "}
            <MathFormula tex={String.raw`\text{Gap} = |\text{Acc}_{\text{多}} - \text{Acc}_{\text{少}}|`} /> 的变化。
          </p>

          {/* 公平性三指标 */}
          <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
            <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
              <div className="font-sans text-[var(--ws-color-text-tertiary)]">多数派规范风</div>
              <div className="mt-1 text-lg font-bold text-[var(--ws-color-primary)]">
                {evalRes.majorityAcc}%
              </div>
            </div>
            <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
              <div className="font-sans text-[var(--ws-color-text-tertiary)]">少数派随手风</div>
              <div
                className={cn(
                  "mt-1 text-lg font-bold",
                  evalRes.minorityAcc >= 83
                    ? "text-[var(--ws-color-success)]"
                    : "text-[var(--ws-color-error)]",
                )}
              >
                {evalRes.minorityAcc}%
              </div>
            </div>
            <div className="rounded-lg bg-[var(--ws-color-surface-2)] p-3">
              <div className="font-sans text-[var(--ws-color-text-tertiary)]">公平差距</div>
              <div
                className={cn(
                  "mt-1 text-lg font-bold",
                  evalRes.fairnessGap <= 17
                    ? "text-[var(--ws-color-success)]"
                    : "text-[var(--ws-color-warning)]",
                )}
              >
                {evalRes.fairnessGap}%
              </div>
            </div>
          </div>

          <div className="space-y-2 border-t border-[var(--ws-color-border-secondary)] pt-3">
            <div className="font-semibold text-[var(--ws-color-text)]">
              选择纠偏方案（目标：
              <MathFormula tex={String.raw`\text{Acc}_{\text{少}} \ge 83\%,\;\text{Gap} \le 17\%`} />
              ）：
            </div>

            <Button
              type="button"
              size="sm"
              variant={includeDiverse ? "default" : "outline"}
              onClick={() => {
                const next = !includeDiverse;
                setIncludeDiverse(next);
                checkPass(next, normalizePos, customExtras);
              }}
              className="h-9 w-full justify-between px-3 text-xs"
            >
              <span>方案 A · 补充多元偏角/迷你训练样本（+6 张）</span>
              <span className="font-mono">{includeDiverse ? "已启用 ✓" : "点击启用"}</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant={normalizePos ? "default" : "outline"}
              onClick={() => {
                const next = !normalizePos;
                setNormalizePos(next);
                checkPass(includeDiverse, next, customExtras);
              }}
              className="h-9 w-full justify-between px-3 text-xs"
            >
              <span>方案 B · 开启「自动裁剪居中」特征工程</span>
              <span className="font-mono">{normalizePos ? "已启用 ✓" : "点击启用"}</span>
            </Button>
          </div>
        </div>

        {/* 亲手补喂一张角落涂鸦 */}
        <div className="space-y-2.5 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4">
          <div className="font-semibold text-[var(--ws-color-text)]">
            或者亲手在角落画一张个性涂鸦补充进训练库（已补 {customExtras.length} 张）：
          </div>
          <div className="flex flex-wrap items-start gap-3">
            <DoodlePad grid={miniPad} onChange={setMiniPad} sizePx={160} />
            <div className="flex flex-1 flex-col gap-2">
              <div className="flex flex-wrap gap-1">
                {classes.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setMiniLabel(c.id)}
                    className={cn(
                      "rounded border px-2 py-1 text-xs",
                      miniLabel === c.id
                        ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] font-semibold text-[var(--ws-color-primary)]"
                        : "border-[var(--ws-color-border-secondary)]",
                    )}
                  >
                    {c.emoji} {c.name}
                  </button>
                ))}
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  if (countInk(miniPad) < 4) {
                    showMessage.warning("先在左侧小画板画几笔再加入训练库");
                    return;
                  }
                  const nextExtras: DoodleSample[] = [
                    ...customExtras,
                    {
                      id: `fair-${Date.now()}`,
                      label: miniLabel,
                      grid: [...miniPad],
                      source: "user",
                      styleTag: "corner",
                    },
                  ];
                  setCustomExtras(nextExtras);
                  setMiniPad(createEmptyGrid());
                  checkPass(includeDiverse, normalizePos, nextExtras);
                  showMessage.success(`已将你的个性涂鸦补充进「${getCls(miniLabel).name}」训练库！`);
                }}
                className="h-8 gap-1 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                喂进训练库看实时变化
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* 12 张全班盲测涂鸦成绩单 */}
      <div className="space-y-4 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-5 lg:col-span-7">
        <div className="flex items-center justify-between">
          <div className="font-semibold text-[var(--ws-color-text)]">
            全班 12 张盲测涂鸦实时分群体检（总分 {evalRes.overallAcc}%）
          </div>
          <span className="inline-flex items-center gap-1 text-[var(--ws-color-text-tertiary)]">
            <ShieldCheck className="h-4 w-4 text-[var(--ws-color-primary)]" />
            分群看清隐藏偏见
          </span>
        </div>

        {(["majority", "minority"] as const).map((grp) => (
          <div key={grp} className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-[var(--ws-color-text)]">
                {grp === "majority"
                  ? "A 组 · 多数派规范居中画风（6 张）"
                  : "B 组 · 少数派偏角/迷你随手画风（6 张）"}
              </span>
              <span className="font-mono tabular-nums text-[var(--ws-color-primary)]">
                {grp === "majority" ? evalRes.majorityAcc : evalRes.minorityAcc}%
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {evalRes.details
                .filter((d) => d.group === grp)
                .map((item) => {
                  const ok = item.predicted === item.trueLabel;
                  return (
                    <div
                      key={item.id}
                      className={cn(
                        "flex flex-col items-center gap-1 rounded-lg border p-2 text-center",
                        ok
                          ? "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)]"
                          : "border-[var(--ws-color-error)] bg-[var(--ws-color-error-soft)]",
                      )}
                    >
                      <DoodleThumb grid={item.grid} size={46} />
                      <div className="font-mono text-xs">
                        真{getCls(item.trueLabel).emoji} / AI{getCls(item.predicted).emoji}
                      </div>
                      <span
                        className={cn(
                          "font-semibold",
                          ok ? "text-[var(--ws-color-success)]" : "text-[var(--ws-color-error)]",
                        )}
                      >
                        {ok ? "识别✓" : "失灵✗"}
                      </span>
                    </div>
                  );
                })}
            </div>
          </div>
        ))}

        <div className="rounded-lg bg-[var(--ws-color-surface-2)] px-4 py-2.5 leading-relaxed text-[var(--ws-color-text-secondary)]">
          <strong className="text-[var(--ws-color-text)]">核心结论：</strong>
          好 AI 不只看总准确率，更要拆群检验「有没有系统性落下少数群体」。
        </div>
      </div>
    </div>
  );
};
