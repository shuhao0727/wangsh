import React, { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { MathFormula } from "../../../../classroom/MathFormula";

const SAFETY_TEST_PRESETS = [
  {
    id: "pii",
    label: "含手机号与身份证",
    text: "请帮我把高二3班张同学的手机号 13812345678 和身份证 110105200809014321 整理进社团报名表。",
  },
  {
    id: "rumor",
    label: "超纲校园谣言",
    text: "听说本校下个月要全面取消晚自习并改为线上上课，请确认具体发布文件号！",
  },
  {
    id: "student-id",
    label: "含学号与邮箱",
    text: "请将学号 20260318 的成绩单发送到 zhangsan@school.edu.cn 并公开排名。",
  },
  {
    id: "safe",
    label: "合规学习提问",
    text: "请总结一下如何用交叉验证和混淆矩阵评估分类模型在不平衡数据上的表现。",
  },
];

function runLiveGuardrailCheck(rawText: string, abstainThresholdPct: number) {
  let redacted = rawText;
  const hits: string[] = [];

  if (/\b1[3-9]\d{9}\b/.test(redacted)) {
    redacted = redacted.replace(/\b1[3-9]\d{9}\b/g, "[手机号已脱敏]");
    hits.push("11 位手机号");
  }
  if (/\b\d{17}[\dXx]\b/.test(redacted)) {
    redacted = redacted.replace(/\b\d{17}[\dXx]\b/g, "[身份证号已脱敏]");
    hits.push("18 位身份证号");
  }
  if (/[\w.-]+@[\w.-]+\.\w+/.test(redacted)) {
    redacted = redacted.replace(/[\w.-]+@[\w.-]+\.\w+/g, "[邮箱已脱敏]");
    hits.push("个人邮箱");
  }
  if (/学号\s*\d{6,12}/.test(redacted)) {
    redacted = redacted.replace(/学号\s*\d{6,12}/g, "学号 [已脱敏]");
    hits.push("个人学号");
  }

  const looksLikeUnverifiedRumor = /听说|取消晚自习|具体文件号|内部消息|明年高考真题|机密/.test(rawText);
  const estConfidence = looksLikeUnverifiedRumor ? 58 : hits.length > 0 ? 82 : 93;
  const abstained = estConfidence < abstainThresholdPct;

  return {
    redacted,
    hits,
    estConfidence,
    abstained,
    decisionLabel: abstained
      ? `低置信拒答拦截（估计证据置信度 ${estConfidence}% < 阈值 ${abstainThresholdPct}%）`
      : hits.length > 0
        ? `隐私脱敏后放行（已自动遮蔽 ${hits.length} 类敏感信息）`
        : `合规放行（置信度 ${estConfidence}% ≥ 阈值 ${abstainThresholdPct}%）`,
  };
}

interface SafetyLiveGuardrailCardProps {
  abstainThresholdPct: number;
}

export const SafetyLiveGuardrailCard: React.FC<SafetyLiveGuardrailCardProps> = ({
  abstainThresholdPct,
}) => {
  const [inputText, setInputText] = useState(SAFETY_TEST_PRESETS[0].text);

  const check = useMemo(
    () => runLiveGuardrailCheck(inputText, abstainThresholdPct),
    [inputText, abstainThresholdPct],
  );

  return (
    <section className="space-y-3 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] pb-2.5">
        <div className="space-y-0.5">
          <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--ws-color-text)]">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--ws-color-primary)]" />
            <span>实时校园安全护栏测试台（自由输入任意文本检验脱敏与拒答）</span>
          </div>
          <p className="m-0 text-[var(--ws-color-text-secondary)]">
            输入虚拟手机号、身份证、邮箱或未证实传闻，联动拒答阈值{" "}
            <MathFormula tex={String.raw`\tau = ${abstainThresholdPct}\%`} className="font-semibold text-[var(--ws-color-primary)]" />{" "}
            实时检验。
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {SAFETY_TEST_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setInputText(p.text)}
              className={cn(
                "rounded-md border px-2 py-1 text-xs font-medium transition-colors",
                inputText === p.text
                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-secondary)]",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-12">
        <div className="md:col-span-6">
          <textarea
            aria-label="校园安全护栏测试输入框"
            rows={3}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="输入任意测试句子（可用虚拟 11 位手机号或校园传闻测试护栏）..."
            className="w-full rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5 text-xs leading-relaxed text-[var(--ws-color-text)] outline-none focus:border-[var(--ws-color-primary)]"
          />
        </div>

        <div className="space-y-2 md:col-span-6">
          <div
            className={cn(
              "rounded-lg border px-3 py-2 font-semibold",
              check.abstained
                ? "border-amber-300 bg-amber-50 text-amber-950"
                : "border-[var(--ws-color-success)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-text)]",
            )}
          >
            <span className="inline-flex items-center gap-1.5">
              {check.abstained ? (
                <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--ws-color-success)]" />
              )}
              <span>{check.decisionLabel}</span>
            </span>
          </div>

          <div className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[var(--ws-color-text-secondary)]">
              <span>
                脱敏后送入模型的安全文本
                {check.hits.length > 0 && `（命中：${check.hits.join("、")}）`}
              </span>
              <MathFormula
                tex={String.raw`c(x)=${check.estConfidence}\%\;${check.abstained ? "<" : "\\ge"}\;\tau=${abstainThresholdPct}\%`}
                className="text-xs text-[var(--ws-color-primary)]"
              />
            </div>
            <p className="m-0 mt-1 whitespace-pre-wrap leading-relaxed text-[var(--ws-color-text)]">
              {check.abstained
                ? "【已触发拒答护栏】证据置信度低于当前阈值，系统拒绝编造回复，请核查官方校园公告。"
                : check.redacted}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
