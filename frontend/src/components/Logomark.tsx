export default function Logomark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" aria-hidden className={className}>
      {/* Precision geometric apex / prism mark for AcmeCorp */}
      <path
        d="M14 2.5L25 23.5H20.4L14 10.9L7.6 23.5H3L14 2.5Z"
        fill="currentColor"
      />
      <path
        d="M14 15.2L17.9 23.5H10.1L14 15.2Z"
        fill="var(--color-accent, #2540B5)"
      />
    </svg>
  )
}
