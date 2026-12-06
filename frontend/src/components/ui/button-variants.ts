import { cva, type VariantProps } from "class-variance-authority"

export const buttonVariants = cva(
  "inline-flex appearance-none items-center justify-center gap-1.5 whitespace-nowrap rounded-sm border-0 bg-transparent text-sm font-medium transition-all duration-200 [transition-timing-function:var(--ws-ease-spring)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-primary-light)] focus-visible:ring-offset-0 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:transition-transform [&_svg]:duration-200",
  {
    variants: {
      variant: {
        default:
          "bg-[image:var(--ws-btn-primary-bg)] text-primary-foreground shadow-[shadow:var(--ws-btn-primary-shadow)] hover:-translate-y-px hover:brightness-105 active:translate-y-0 active:brightness-95",
        destructive:
          "bg-destructive text-destructive-foreground shadow-none hover:-translate-y-px hover:bg-[var(--ws-color-error-dark)] active:translate-y-0",
        outline:
          "border border-[var(--ws-control-action-border)] bg-[var(--ws-control-action-bg)] text-text-base shadow-none hover:-translate-y-px hover:border-[color-mix(in_srgb,var(--ws-color-primary)_30%,var(--ws-color-border))] hover:bg-primary-soft hover:text-primary active:translate-y-0",
        secondary:
          "bg-primary-soft text-primary shadow-none hover:-translate-y-px hover:bg-[var(--ws-color-primary-light)] active:translate-y-0",
        ghost: "text-text-secondary shadow-none hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base",
        link: "text-primary underline-offset-4 hover:underline shadow-none active:scale-100",
      },
      size: {
        default: "h-[var(--ws-control-height)] px-3 py-1",
        sm: "h-[var(--ws-control-height-sm)] px-2.5 text-xs",
        lg: "h-[var(--ws-control-height-lg)] px-5 text-base",
        icon: "h-[var(--ws-control-height)] w-[var(--ws-control-height)]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export type ButtonVariantProps = VariantProps<typeof buttonVariants>
