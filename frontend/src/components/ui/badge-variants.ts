import { cva, type VariantProps } from "class-variance-authority"

export const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground hover:bg-primary-hover",
        secondary:
          "border-transparent bg-secondary text-secondary-foreground hover:bg-[var(--ws-color-surface-3)]",
        destructive:
          "border-transparent bg-destructive text-destructive-foreground hover:bg-[var(--ws-color-error-dark)]",
        outline: "border-[var(--ws-color-border)] bg-surface text-foreground",
        success: "border-transparent bg-success-soft text-success ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-success)_22%,transparent)] hover:bg-success-soft",
        warning: "border-transparent bg-warning-soft text-warning ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-warning)_22%,transparent)] hover:bg-warning-soft",
        info: "border-transparent bg-[var(--ws-color-info-soft)] text-[var(--ws-color-info)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-info)_22%,transparent)] hover:bg-[var(--ws-color-info-soft)]",
        indigo: "border-transparent bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-indigo)_22%,transparent)] hover:bg-[var(--ws-color-indigo-soft)]",
        violet: "border-transparent bg-[var(--ws-color-violet-soft)] text-[var(--ws-color-violet)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-violet)_22%,transparent)] hover:bg-[var(--ws-color-violet-soft)]",
        primary: "border-transparent bg-primary-soft text-primary ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-primary)_22%,transparent)] hover:bg-primary-soft",
        neutral: "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-text-secondary hover:bg-[var(--ws-color-surface-2)]",
        danger: "border-transparent bg-error-soft text-error ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-error)_22%,transparent)] hover:bg-error-soft",
        purple: "border-transparent bg-purple-soft text-purple ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-purple)_22%,transparent)] hover:bg-purple-soft",
        cyan: "border-transparent bg-[var(--ws-color-info-soft)] text-[var(--ws-color-info)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--ws-color-info)_22%,transparent)] hover:bg-[var(--ws-color-info-soft)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export type BadgeVariantProps = VariantProps<typeof badgeVariants>
