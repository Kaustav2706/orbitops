export function BrandMark({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle cx="14" cy="14" r="6.5" stroke="#F0ECE6" strokeWidth="1.7" />
      <ellipse
        cx="14"
        cy="14"
        rx="12"
        ry="4.8"
        transform="rotate(-32 14 14)"
        stroke="#F0ECE6"
        strokeWidth="1.5"
      />
      <circle cx="22.5" cy="9.2" r="2" fill="#D95D39" />
    </svg>
  );
}
