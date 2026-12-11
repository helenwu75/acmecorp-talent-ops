export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

export const th = 'border-b border-rule px-3 py-2 text-left text-[11px] font-semibold tracking-[0.04em] whitespace-nowrap text-muted uppercase'
export const td = 'border-b border-rule px-3 py-2 align-top'
export const tdNum = cx(td, 'text-right tabular')
export const thNum = cx(th, 'text-right')
