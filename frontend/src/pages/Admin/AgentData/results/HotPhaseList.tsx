import { labelText, timeLabel, type HotPhase, type HotTimelineModel } from "./hotTimeline";

const RESPONSE_ORDER = ["clarify", "apply", "debug", "verify"];

const isEmptyLeadPhase = (phase: HotPhase) =>
  !phase.ref &&
  !phase.question &&
  phase.responseTotal === 0 &&
  phase.earlierResponses === 0 &&
  phase.generative.length === 0 &&
  phase.unrelated === 0;

const orderedResponseKeys = (responses: Record<string, number>) => {
  const known = RESPONSE_ORDER.filter((key) => responses[key] > 0);
  const extra = Object.keys(responses).filter((key) => !RESPONSE_ORDER.includes(key) && responses[key] > 0);
  return [...known, ...extra];
};

/** 按教师提问分阶段：每个 Tn 之后，学生怎么回应，又生成了哪些教师没问过的问题。 */
export default function HotPhaseList({ phases, model }: { phases: HotPhase[]; model: HotTimelineModel }) {
  if (!phases.length) return null;
  return (
    <section
      aria-label="按教师提问分阶段"
      className="overflow-hidden rounded-md border border-[var(--ws-color-border-secondary)] bg-surface"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-[var(--ws-color-border-secondary)] px-4 py-3.5 sm:px-5">
        <div className="space-y-0.5">
          <h2 className="text-base font-semibold text-text-base">按教师提问分阶段</h2>
          <p className="text-xs text-text-tertiary">
            每个阶段从教师提问开始，到下一个提问为止。生成性问题与本课有关、但不在回应任何教师提问，是观察学生思路的重点。
          </p>
        </div>
        <span className="shrink-0 font-mono text-xs tabular-nums text-text-tertiary">共 {phases.length} 个阶段</span>
      </div>

      <ol className="divide-y divide-[var(--ws-color-border-secondary)]">
        {phases.map((phase) => {
          if (isEmptyLeadPhase(phase)) {
            return (
              <li
                key={`lead-${phase.start}`}
                className="flex flex-wrap items-center gap-x-2 gap-y-1 bg-[var(--ws-color-workspace-muted)] px-4 py-2.5 text-xs text-text-tertiary sm:px-5"
              >
                <span className="inline-flex items-center rounded-full bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-medium text-text-secondary">
                  课前提问
                </span>
                <span aria-hidden="true">·</span>
                <time className="font-mono tabular-nums text-text-tertiary">
                  {timeLabel(phase.start)} – {timeLabel(phase.end)}
                </time>
                <span aria-hidden="true">·</span>
                <span>暂无提问</span>
              </li>
            );
          }

          const subtypeKeys = orderedResponseKeys(phase.responses);

          return (
            <li key={`${phase.ref ?? "lead"}-${phase.start}`} className="px-4 py-4 sm:px-5 sm:py-5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                {phase.ref ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-warning">
                    <span className="h-1.5 w-1.5 rotate-45 bg-warning" aria-hidden="true" />
                    {phase.ref}
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full bg-[var(--ws-color-surface-2)] px-2.5 py-0.5 text-xs font-medium text-text-secondary">
                    课前提问
                  </span>
                )}
                <time className="inline-flex items-center rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-mono text-xs tabular-nums text-text-secondary">
                  {timeLabel(phase.start)} – {timeLabel(phase.end)}
                </time>
              </div>

              {phase.question && (
                <blockquote className="mt-2.5 rounded-r-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] border-l-2 border-l-warning bg-[color-mix(in_srgb,var(--ws-color-warning-soft)_45%,var(--ws-color-surface))] px-3.5 py-2.5 break-words text-sm font-medium leading-relaxed text-text-base">
                  {phase.question}
                </blockquote>
              )}

              {/* 课前提问没有教师提问与回应计数；整块不渲染，避免留下空行间距 */}
              {(phase.ref || phase.earlierResponses > 0 || phase.unrelated > 0) && (
                <dl className="mt-3 flex flex-wrap items-center gap-2 text-xs text-text-secondary">
                  {phase.ref && (
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-2.5 py-0.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
                      <dt className="font-medium text-primary">回应 {phase.ref}</dt>
                      <span className="h-2.5 w-px bg-[color-mix(in_srgb,var(--ws-color-primary)_24%,transparent)]" aria-hidden="true" />
                      <dd className="font-mono font-semibold tabular-nums text-primary">{phase.responseTotal} 条</dd>
                    </div>
                  )}
                  {subtypeKeys.map((key) => (
                    <div
                      key={key}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-2.5 py-0.5"
                    >
                      <dt className="text-text-secondary">{model.subtypeLabels[key] || key}</dt>
                      <span className="h-2.5 w-px bg-[var(--ws-color-border)]" aria-hidden="true" />
                      <dd className="font-mono font-semibold tabular-nums text-text-base">{phase.responses[key]}</dd>
                    </div>
                  ))}
                  {phase.earlierResponses > 0 && (
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ws-color-border-secondary)] bg-surface px-2.5 py-0.5">
                      <dt className="text-text-tertiary">仍在回应更早的提问</dt>
                      <span className="h-2.5 w-px bg-[var(--ws-color-border)]" aria-hidden="true" />
                      <dd className="font-mono font-medium tabular-nums text-text-secondary">{phase.earlierResponses}</dd>
                    </div>
                  )}
                  {phase.unrelated > 0 && (
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ws-color-border-secondary)] bg-surface px-2.5 py-0.5">
                      <dt className="text-text-tertiary">无关</dt>
                      <span className="h-2.5 w-px bg-[var(--ws-color-border)]" aria-hidden="true" />
                      <dd className="font-mono tabular-nums text-text-tertiary">{phase.unrelated}</dd>
                    </div>
                  )}
                </dl>
              )}

              <div className="mt-3.5 border-t border-[var(--ws-color-border-secondary)] pt-3">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--ws-color-accent)]" aria-hidden="true" />
                  <h3 className="text-xs font-semibold text-text-base">
                    生成性问题
                    <span className="ml-1.5 inline-flex items-center rounded-full bg-[var(--ws-color-violet-soft)] px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-[var(--ws-color-accent)]">
                      {phase.generative.length}
                    </span>
                  </h3>
                </div>

                {phase.generative.length ? (
                  <ol className="mt-3 divide-y divide-[var(--ws-color-border-secondary)] border-l-2 border-[color-mix(in_srgb,var(--ws-color-accent)_28%,transparent)] pl-4">
                    {phase.generative.map((event, index) => (
                      <li
                        key={`${event.message_id ?? event.time}-${index}`}
                        className="py-3 first:pt-1 last:pb-1"
                      >
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                          <time className="font-mono tabular-nums text-text-tertiary">{timeLabel(event.time)}</time>
                          <span className="text-text-tertiary" aria-hidden="true">·</span>
                          <span className="font-medium text-text-secondary">
                            {event.user_name || (event.student_id ? `学生 ${event.student_id}` : "学生信息未记录")}
                          </span>
                          <span className="inline-flex items-center rounded-full bg-[var(--ws-color-violet-soft)] px-2 py-0.5 text-xs font-medium text-[var(--ws-color-accent)]">
                            {labelText(event.label, model.subtypeLabels)}
                          </span>
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-text-base">
                          {event.content || event.question}
                        </p>
                        {event.label?.reason && (
                          <p className="mt-2 rounded-r-[var(--ws-radius-sm)] border-l-2 border-[var(--ws-color-border)] bg-[var(--ws-color-workspace-muted)] px-2.5 py-1.5 text-xs leading-relaxed text-text-secondary">
                            判断依据：{event.label.reason}
                          </p>
                        )}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-2 pl-4 text-xs text-text-tertiary">本阶段没有生成性问题。</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
