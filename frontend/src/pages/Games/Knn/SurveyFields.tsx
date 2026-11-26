import { DIMENSIONS, LABELS, type KnnLabel } from "@/services/knn";

export type Draft = { number: string; features: (number | null)[]; label: KnnLabel | ""; consent: boolean };
// 按教学设计只采集六类运动的每周参与天数，不再采集喜欢程度。
export const emptyDraft = (): Draft => ({ number: "", features: Array(6).fill(null), label: "", consent: false });

export function SurveyFields({ draft, change }: { draft: Draft; change: (draft: Draft) => void }) {
  const choose = (index: number, value: number) => {
    const features = [...draft.features];
    features[index] = value;
    change({ ...draft, features });
  };

  return (
    <div className="space-y-6">
      <section>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-text-base">近一周运动习惯</h2>
            <p className="mt-1 text-sm text-text-secondary">按顺序填写六类运动在过去 7 天的参与天数。</p>
          </div>
          <span className="text-xs text-text-tertiary tabular-nums">0 天 = 未参与 · 7 天 = 每天</span>
        </div>

        <div className="divide-y divide-border-secondary rounded-lg border border-border-secondary bg-surface">
          {DIMENSIONS.map(([name, examples], i) => {
            const selected = draft.features[i];
            return (
              <div
                key={name}
                className="grid gap-3 px-4 py-3 transition-colors hover:bg-surface-2 sm:px-5 md:grid-cols-12 md:items-center md:gap-5"
              >
                <div className="md:col-span-4">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-xs font-medium text-text-tertiary tabular-nums">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <h3 className="text-sm font-semibold text-text-base">{name}</h3>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-text-secondary">{examples}</p>
                </div>

                <div className="min-w-0 md:col-span-8">
                  <fieldset aria-label={`${name}参与天数`} className="min-w-0">
                    <div className="grid grid-cols-8 gap-1 sm:gap-1.5">
                      {Array.from({ length: 8 }, (_, n) => String(n)).map((label) => (
                        <label key={label} className="relative min-w-0 cursor-pointer">
                          <input
                            type="radio"
                            name={`knn-feature-${i}`}
                            value={label}
                            aria-label={`${name} ${label} 天`}
                            checked={selected === Number(label)}
                            onChange={() => choose(i, Number(label))}
                            className="peer sr-only"
                          />
                          <span className="flex h-10 items-center justify-center rounded-md border border-border-secondary bg-surface px-1 text-center font-mono text-sm leading-4 text-text-secondary tabular-nums transition-colors hover:border-[color-mix(in_srgb,var(--ws-color-primary)_50%,transparent)] hover:bg-primary-soft hover:text-primary peer-checked:border-primary peer-checked:bg-primary peer-checked:font-semibold peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary">
                            {label}
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <fieldset className="rounded-lg border border-border-secondary bg-[color-mix(in_srgb,var(--ws-color-bg)_35%,transparent)] p-4 sm:p-5">
        <legend className="px-1 text-base font-semibold text-text-base">你最想参加哪类运动？</legend>
        <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {LABELS.map((label) => {
            const active = draft.label === label;
            return (
              <label
                key={label}
                className={`flex cursor-pointer items-center gap-2.5 rounded-md border px-3.5 py-3 text-sm transition-colors ${
                  active
                    ? "border-primary bg-primary-soft font-medium text-primary"
                    : "border-border-secondary bg-surface text-text-base hover:border-[color-mix(in_srgb,var(--ws-color-primary)_40%,transparent)] hover:bg-[var(--ws-color-hover-bg)]"
                }`}
              >
                <input
                  type="radio"
                  name="knn-label"
                  value={label}
                  checked={active}
                  onChange={() => change({ ...draft, label })}
                  className="accent-primary"
                />
                <span>{label}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}

export function AnswerSummary({ features, label }: { features: (number | null)[]; label: string }) {
  return (
    <dl className="divide-y divide-border-secondary text-sm">
      {DIMENSIONS.map(([name], i) => (
        <div key={name} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
          <dt className="flex items-center gap-2 text-text-secondary">
            <span className="font-mono text-xs text-text-tertiary tabular-nums">
              {String(i + 1).padStart(2, "0")}
            </span>
            <span>{name}</span>
          </dt>
          <dd className="font-medium text-text-base tabular-nums">{features[i] ?? "—"} 天</dd>
        </div>
      ))}
      <div className="flex items-center justify-between gap-2 py-3">
        <dt className="font-medium text-text-secondary">报名类别</dt>
        <dd>
          <span className="inline-flex items-center rounded-full border border-[color-mix(in_srgb,var(--ws-color-primary)_20%,transparent)] bg-primary-soft px-2.5 py-0.5 text-xs font-medium text-primary">
            {label}
          </span>
        </dd>
      </div>
    </dl>
  );
}
