import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Loader2,
  Search,
  X,
} from "lucide-react";
import { CelebrationBurst } from "@/features/woodland/CelebrationBurst";
import { SproutSeedlingIllustration } from "@/features/woodland/WoodlandIllustrations";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createUuid } from "@/lib/uuid";
import { usePublicKnnBatch, usePublicKnnBatches } from "@/hooks/queries/useKnnQuery";
import {
  knnApi,
  knnError,
  LABELS,
  PHASE_LABELS,
  timeText,
  type Phase,
  type Receipt,
  type StudentStatus,
  type Submission,
} from "@/services/knn";
import { AnswerSummary, emptyDraft, SurveyFields, type Draft } from "./SurveyFields";

const STEP_LABELS = ["核对学号", "填写习惯", "确认提交"] as const;

function phaseBadgeClass(phase: Phase): string {
  if (phase === "open") {
    return "border-[color-mix(in_srgb,var(--ws-color-primary)_25%,transparent)] bg-primary-soft text-primary";
  }
  return "border-border-secondary bg-bg text-text-secondary";
}

function readDraft(id: string): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(`knn-draft:${id}`) ?? "null");
    if (
      saved &&
      typeof saved.number === "string" &&
      Array.isArray(saved.features) &&
      saved.features.length === 6 &&
      saved.features.every(
        (v: unknown) => v === null || (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 7),
      ) &&
      (saved.label === "" || LABELS.includes(saved.label)) &&
      typeof saved.consent === "boolean"
    ) {
      return saved;
    }
  } catch {
    /* Storage may be unavailable on a shared device. */
  }
  return emptyDraft();
}

function Collection({ id }: { id: string }) {
  const query = usePublicKnnBatch(id);
  const [initialDraft] = useState(() => readDraft(id));
  const [draft, setDraft] = useState<Draft>(initialDraft);
  // 学号与答案分开保存：改学号不应清空已填的答案。
  // 共用机房设备时不预填上一位同学的学号，由学生自己核对输入。
  const [number, setNumber] = useState("");
  const [step, setStep] = useState(0);
  const [status, setStatus] = useState<StudentStatus | null>(null);
  const [request, setRequest] = useState<Submission | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [celebrateSignal, setCelebrateSignal] = useState(0);
  // 记录草稿原属的学号，用于共用设备时提示下一位同学。
  const [draftOwner, setDraftOwner] = useState(initialDraft.number);

  useEffect(() => {
    try {
      sessionStorage.setItem(`knn-draft:${id}`, JSON.stringify({ ...draft, number }));
    } catch {
      /* Optional draft only. */
    }
  }, [id, draft, number]);

  const answeredCount = useMemo(
    () => draft.features.filter((v) => v !== null).length + (draft.label ? 1 : 0),
    [draft.features, draft.label],
  );

  const reset = () => {
    setDraft(emptyDraft());
    setNumber("");
    setDraftOwner("");
    setStep(0);
    setStatus(null);
    setReceipt(null);
    setRequest(null);
    setError("");
  };

  const check = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await knnApi.check(id, number);
      setStatus(result);
      if (!result.can_submit) {
        setError(
          result.phase !== "open"
            ? `当前${PHASE_LABELS[result.phase]}，请向老师确认时间。`
            : "该学号已提交；如需修改，请联系老师允许重填。",
        );
      } else {
        setNumber(result.student_no);
        setDraftOwner(result.student_no);
        setStep(1);
      }
    } catch (e) {
      setError(knnError(e));
    } finally {
      setBusy(false);
    }
  };

  const review = () => {
    if (draft.features.some((v) => v === null) || !draft.label || !status) {
      setError("请完成六项运动习惯和运动意向。");
      return;
    }
    try {
      setRequest({
        student_no: status.student_no,
        expected_revision: status.current_revision,
        request_id: createUuid(),
        features: draft.features.map((v) => v ?? 0),
        label: draft.label,
        display_consent: false,
      });
      setError("");
      setStep(2);
    } catch {
      setError("当前浏览器暂不支持提交，请使用较新版浏览器重试；本页填写内容已保留。");
    }
  };

  const submit = async () => {
    if (!request) return;
    setBusy(true);
    setError("");
    try {
      const result = await knnApi.submit(id, request);
      setReceipt(result);
      setCelebrateSignal((c) => c + 1);
      setDraft(emptyDraft());
      setNumber("");
      setDraftOwner("");
      setStep(3);
      try {
        sessionStorage.removeItem(`knn-draft:${id}`);
      } catch {
        /* Optional draft only. */
      }
    } catch (e) {
      setError(knnError(e));
    } finally {
      setBusy(false);
    }
  };

  const batch = query.data;
  if (query.isPending) {
    return (
      <div role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-text-secondary">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        <span>正在加载采集批次…</span>
      </div>
    );
  }
  if (!batch) {
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-3 rounded-lg border border-[color-mix(in_srgb,var(--ws-color-error)_20%,transparent)] bg-error-soft p-5 text-sm"
      >
        <p className="text-destructive">{knnError(query.error)}</p>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          重试
        </Button>
      </div>
    );
  }

  // 批次结束或尚未开始后不再允许继续填写，避免学生填完才在提交时被拒绝。
  const closed = batch.phase !== "open";

  return (
    <>
      <header className="mb-6 border-b border-border-secondary pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-semibold tracking-tight text-text-base">{batch.title}</h1>
          <span
            className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${phaseBadgeClass(batch.phase)}`}
          >
            {PHASE_LABELS[batch.phase]}
          </span>
        </div>
        <p className="mt-2 flex items-center gap-1.5 font-mono text-xs leading-5 text-text-secondary tabular-nums">
          <Clock className="h-3.5 w-3.5 shrink-0 text-text-tertiary" />
          <span>
            {timeText(batch.starts_at)} — {timeText(batch.ends_at)}
          </span>
        </p>
      </header>

      {step < 3 && (
        <ol
          aria-label="填写进度"
          className="mb-6 grid grid-cols-3 gap-1.5 rounded-lg border border-border-secondary bg-[color-mix(in_srgb,var(--ws-color-bg)_60%,transparent)] p-1.5 text-xs sm:text-sm"
        >
          {STEP_LABELS.map((label, i) => {
            const active = step === i;
            const done = step > i;
            return (
              <li
                key={label}
                aria-current={active ? "step" : undefined}
                className={`flex items-center justify-center gap-2 rounded-md px-2.5 py-2 transition-colors ${
                  active
                    ? "border border-[var(--ws-color-border-secondary)] bg-surface font-medium text-primary"
                    : done
                      ? "text-text-base"
                      : "text-text-tertiary"
                }`}
              >
                <span
                  className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs tabular-nums ${
                    active
                      ? "bg-primary font-semibold text-white"
                      : done
                        ? "bg-primary-soft text-primary"
                        : "bg-surface text-text-tertiary border border-border-secondary"
                  }`}
                >
                  {done ? <Check className="h-3 w-3" /> : i + 1}
                </span>
                <span className="truncate">
                  <span className="sr-only">{i + 1}. </span>
                  {label}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {error && (
        <p
          role="alert"
          className="mb-5 rounded-md border border-[color-mix(in_srgb,var(--ws-color-error)_25%,transparent)] bg-error-soft px-3.5 py-2.5 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      {step === 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void check();
          }}
          className="mx-auto max-w-md space-y-4 rounded-lg border border-border-secondary bg-surface-2 p-5 sm:p-6"
        >
          <div>
            <h2 className="text-base font-semibold text-text-base">核对学生学号</h2>
            <p className="mt-1 text-xs leading-5 text-text-secondary">
              请输入老师分配的学号，核对通过后进入运动习惯问卷。
            </p>
          </div>
          <label className="block space-y-2 text-sm font-medium text-text-base">
            <span>学号</span>
            <Input
              aria-label="学号"
              autoComplete="off"
              inputMode="text"
              maxLength={24}
              required
              disabled={busy}
              placeholder="填写老师分配的学号"
              value={number}
              onChange={(e) => setNumber(e.target.value)}
              className="bg-surface"
            />
          </label>
          {draft.features.some((v) => v !== null) && (
            <p className="rounded-md border border-[color-mix(in_srgb,var(--ws-color-primary)_20%,transparent)] bg-primary-soft px-3 py-2.5 text-xs leading-5 text-text-secondary">
              本设备保存过一次未提交的填写记录{draftOwner ? `（学号 ${draftOwner}）` : ""}。如需继续，请核对学号后点“开始填写”；不是你的记录请点“清除草稿”。
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button type="submit" disabled={busy || closed}>
              {busy ? "核对中…" : "开始填写"}
            </Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={reset}>
              清除草稿
            </Button>
          </div>
          {closed && (
            <p className="text-sm text-text-secondary">
              当前{PHASE_LABELS[batch.phase]}，请按老师安排的时间填写。
            </p>
          )}
        </form>
      )}

      {step === 1 &&
        (closed ? (
          <div className="space-y-3 rounded-lg border border-border-secondary bg-[color-mix(in_srgb,var(--ws-color-bg)_40%,transparent)] p-5 text-sm">
            <p className="font-medium text-text-base">当前{PHASE_LABELS[batch.phase]}，已停止填写。</p>
            <p className="text-text-secondary">
              本次填写内容未提交。如需补交，请联系老师重新开放或允许重填。
            </p>
            <Button
              variant="outline"
              onClick={() => {
                setStep(0);
                setError("");
              }}
            >
              返回
            </Button>
          </div>
        ) : (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-secondary bg-[color-mix(in_srgb,var(--ws-color-bg)_45%,transparent)] px-4 py-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-2 text-text-secondary">
                <span>
                  学号 <strong className="font-semibold text-text-base tabular-nums">{status?.student_no}</strong>
                </span>
                {status?.refill_allowed && (
                  <span className="rounded-full border border-[color-mix(in_srgb,var(--ws-color-primary)_20%,transparent)] bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary">
                    本次为重填
                  </span>
                )}
              </div>
              <span className="text-xs font-medium text-text-secondary tabular-nums">
                已完成 <span className={answeredCount === 7 ? "text-primary" : "text-text-base"}>{answeredCount}</span> / 7 项
              </span>
            </div>

            <SurveyFields draft={draft} change={setDraft} />

            <div className="mt-6 flex items-center justify-between border-t border-border-secondary pt-5">
              <Button
                variant="ghost"
                onClick={() => {
                  setStep(0);
                  setError("");
                }}
              >
                返回
              </Button>
              <Button onClick={review}>
                核对内容
                <ChevronRight className="ml-1 h-4 w-4" />
              </Button>
            </div>
          </>
        ))}

      {step === 2 && (
        <div className="space-y-5">
          <div className="overflow-hidden rounded-lg border border-border-secondary bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-secondary bg-[color-mix(in_srgb,var(--ws-color-bg)_55%,transparent)] px-4 py-3 sm:px-5">
              <h2 className="text-base font-semibold text-text-base tabular-nums">
                确认学号：{status?.student_no}
              </h2>
              <span className="text-xs text-text-secondary">提交前核对填写结果</span>
            </div>
            <div className="px-4 py-1 sm:px-5">
              <AnswerSummary features={draft.features} label={draft.label} />
            </div>
          </div>

          <p className="text-xs text-text-secondary">提交后如需修改，请联系老师允许重填。</p>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-secondary pt-5">
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setStep(1);
                setRequest(null);
                setError("");
              }}
            >
              返回修改
            </Button>
            <div className="flex items-center gap-2">
              {error && (
                <Button
                  variant="link"
                  disabled={busy}
                  onClick={() => {
                    setStep(0);
                    setError("");
                  }}
                >
                  重新核对学号
                </Button>
              )}
              <Button disabled={busy} onClick={() => void submit()}>
                {busy ? "提交中…" : "确认提交"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {step === 3 && receipt && (
        <div className="mx-auto max-w-md py-6 text-center sm:py-8">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-semibold text-text-base">提交成功</h2>
          <div className="mt-5 divide-y divide-border-secondary rounded-lg border border-border-secondary bg-[color-mix(in_srgb,var(--ws-color-bg)_40%,transparent)] px-4 text-left text-xs">
            <div className="flex items-center justify-between py-2.5">
              <span className="text-text-tertiary">学号</span>
              <span className="font-mono font-medium text-text-base tabular-nums">{receipt.student_no}</span>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <span className="text-text-tertiary">提交记录</span>
              <span className="font-mono font-medium text-text-base tabular-nums">第 {receipt.revision} 次</span>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <span className="text-text-tertiary">提交时间</span>
              <span className="font-mono text-text-secondary tabular-nums">{timeText(receipt.submitted_at)}</span>
            </div>
          </div>
          <Button variant="outline" className="mt-6" onClick={reset}>
            换一位同学
          </Button>
        </div>
      )}
      <CelebrationBurst trigger={celebrateSignal} sound="bloom" />
    </>
  );
}

function BatchPicker() {
  const query = usePublicKnnBatches();
  const [keyword, setKeyword] = useState("");
  const batches = query.data ?? [];
  const trimmed = keyword.trim().toLowerCase();

  const filtered = useMemo(() => {
    if (!trimmed) return batches;
    return batches.filter(
      (b) => b.title.toLowerCase().includes(trimmed) || PHASE_LABELS[b.phase].toLowerCase().includes(trimmed),
    );
  }, [batches, trimmed]);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-border-secondary pb-5">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text-base">KNN 运动习惯采集</h1>
          <p className="mt-1.5 text-sm text-text-secondary">
            免登录课堂采样 · 请选择老师当前开放的采集批次开始填写。
          </p>
        </div>
        {!query.isPending && !query.isError && batches.length > 0 && (
          <span className="inline-flex items-center rounded-full border border-border-secondary bg-bg px-2.5 py-0.5 text-xs font-medium text-text-secondary tabular-nums">
            共 {batches.length} 个批次
          </span>
        )}
      </div>

      {!query.isPending && !query.isError && batches.length > 0 && (
        <div className="mb-4 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索采集批次名称或状态…"
              aria-label="搜索采集批次"
              className="pl-9 pr-8"
            />
            {keyword && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setKeyword("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-text-tertiary transition-colors hover:text-text-base"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {query.isPending ? (
        <div role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-text-secondary">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <span>正在加载…</span>
        </div>
      ) : query.isError ? (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-lg border border-[color-mix(in_srgb,var(--ws-color-error)_20%,transparent)] bg-error-soft p-5 text-sm"
        >
          <p className="text-destructive">{knnError(query.error)}</p>
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            重试
          </Button>
        </div>
      ) : !batches.length ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border-secondary bg-[color-mix(in_srgb,var(--ws-color-bg)_35%,transparent)] px-6 py-12 text-center">
          <SproutSeedlingIllustration className="mb-3 h-14 w-14" />
          <p className="text-sm font-medium text-text-base">暂无开放批次，请等待老师开始收集。</p>
          <p className="mt-1 text-xs text-text-tertiary">老师发布采集后点击下方按钮即可刷新列表。</p>
          <Button variant="outline" size="sm" className="mt-4" onClick={() => void query.refetch()}>
            刷新列表
          </Button>
        </div>
      ) : !filtered.length ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-border-secondary bg-[color-mix(in_srgb,var(--ws-color-bg)_35%,transparent)] px-6 py-10 text-center">
          <p className="text-sm text-text-secondary">未找到包含“{keyword.trim()}”的采集批次</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => setKeyword("")}>
            清空搜索
          </Button>
        </div>
      ) : (
        <div className="ws-stagger-list divide-y divide-border-secondary overflow-hidden rounded-lg border border-border-secondary bg-surface">
          {filtered.map((batch) => (
            <Link
              key={batch.id}
              to={`/games/knn/${batch.id}`}
              className="group flex items-center justify-between gap-4 px-4 py-4 transition-colors hover:bg-[color-mix(in_srgb,var(--ws-color-bg)_60%,transparent)] sm:px-5"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-text-base transition-colors group-hover:text-primary">
                  {batch.title}
                </span>
                <span className="mt-1 flex items-center gap-1.5 text-xs text-text-secondary tabular-nums">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-text-tertiary" />
                  <span>截止 {timeText(batch.ends_at)}</span>
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${phaseBadgeClass(batch.phase)}`}
                >
                  {PHASE_LABELS[batch.phase]}
                </span>
                <ChevronRight className="h-4 w-4 text-text-tertiary transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              </span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

export default function KnnPage() {
  const { batchId } = useParams();
  return (
    <div className="h-dvh overflow-y-auto bg-bg text-text-base">
      <header className="ws-dawn-band sticky top-0 z-10 border-b border-border-secondary">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
          <Button variant="ghost" size="sm" asChild>
            <Link to="/games">
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              互动课程
            </Link>
          </Button>
          {batchId ? (
            <Button variant="ghost" size="sm" asChild className="text-text-secondary">
              <Link to="/games/knn">全部批次</Link>
            </Button>
          ) : (
            <span className="text-xs font-medium text-text-tertiary">KNN 课堂采样</span>
          )}
        </div>
      </header>
      <main className="mx-auto my-5 w-[calc(100%-2rem)] max-w-4xl rounded-xl border border-border-secondary bg-surface p-5 sm:my-8 sm:p-8">
        {batchId ? <Collection key={batchId} id={batchId} /> : <BatchPicker />}
      </main>
    </div>
  );
}
