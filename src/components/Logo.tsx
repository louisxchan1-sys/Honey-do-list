/** Placeholder mark: a little house with a tick. Swap for the final icon later. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#E2725B" />
      <path d="M14 31 32 16l18 15v17a2 2 0 0 1-2 2H16a2 2 0 0 1-2-2Z" fill="#FBF6EF" />
      <path d="m24 36 6 6 11-12" fill="none" stroke="#E2725B" strokeWidth="4.5"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
