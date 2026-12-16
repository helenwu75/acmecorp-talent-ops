export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

export const th = 'border-b border-rule px-3 py-2 text-left text-[12px] font-medium whitespace-nowrap text-muted'
export const thNum = cx(th, 'text-right')
export const cell = 'px-3 py-2 align-top'
export const td = cx(cell, 'border-b border-rule')
export const tdNum = cx(td, 'text-right tabular')

const BUTTON = {
  primary: 'bg-button text-button-ink hover:bg-ink disabled:bg-rule-strong disabled:text-muted',
  secondary: 'border border-ink text-ink hover:bg-ink hover:text-paper disabled:border-rule-strong disabled:bg-transparent disabled:text-muted',
  ghost: 'text-ink-2 underline-offset-4 hover:text-ink hover:underline disabled:text-muted',
}
export type ButtonVariant = keyof typeof BUTTON

export function buttonClass(variant: ButtonVariant = 'secondary', className?: string) {
  return cx('inline-flex h-8 items-center justify-center gap-1.5 px-3 text-[13px] font-medium whitespace-nowrap disabled:cursor-not-allowed', BUTTON[variant], className)
}
