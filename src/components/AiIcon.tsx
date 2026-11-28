interface AiIconProps {
  className?: string;
}

/** `AI` 타이포그래피와 4각 별 스파클을 조합한 아이콘 (색상은 currentColor) */
export default function AiIcon({ className }: AiIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {/* A */}
      <path d="M2.5 20 8 6l5.5 14" />
      <path d="M4.8 15h6.4" />
      {/* I */}
      <path d="M18.5 12.5V20" />
      {/* 스파클 */}
      <path
        d="M18.5 1.2c.6 2.7 1.4 3.5 4.1 4.1-2.7.6-3.5 1.4-4.1 4.1-.6-2.7-1.4-3.5-4.1-4.1 2.7-.6 3.5-1.4 4.1-4.1Z"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  );
}
