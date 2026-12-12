export default function Logomark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={className}>
      <rect x="2" y="2" width="20" height="20" rx="4" fill="currentColor" />
      <path d="M12 6.5L17.2 17.5H14.7L13.6 15H10.4L9.3 17.5H6.8L12 6.5ZM12 10.3L11.15 12.8H12.85L12 10.3Z" fill="var(--color-paper, #F6F4EE)" />
    </svg>
  )
}
