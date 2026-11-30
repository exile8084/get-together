import { useId, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { PHRASES } from '../phrases';

const STAR_COUNT = 5;
const STAR_PATH =
  'M12 2.5l2.94 5.96 6.58.96-4.76 4.64 1.12 6.55L12 17.52l-5.88 3.09 1.12-6.55L2.48 9.42l6.58-.96L12 2.5z';

/** 별점 표시용 문자열 (예: 4.5, 4.3) */
export function formatRating(value: number): string {
  return (Math.round(value * 10) / 10).toFixed(1);
}

interface StarRatingProps {
  /** 0.5~5.0 (0.5 단위), 없으면 null */
  value: number | null;
  /** 값을 바꿀 때 호출 (null이면 별점 취소). 없으면 읽기 전용 */
  onChange?: (value: number | null) => void;
  disabled?: boolean;
  /** 접근성 라벨 */
  label: string;
  size?: 'sm' | 'md';
}

function clampRating(v: number): number {
  return Math.min(STAR_COUNT, Math.max(0, Math.round(v * 2) / 2));
}

export default function StarRating({ value, onChange, disabled = false, label, size = 'md' }: StarRatingProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [hover, setHover] = useState<number | null>(null);
  const interactive = onChange !== undefined && !disabled;
  const current = value ?? 0;
  const shown = interactive && hover !== null ? hover : current;
  const starClass = size === 'sm' ? 'size-4' : 'size-8';

  function pointValue(event: ReactMouseEvent<HTMLSpanElement> | ReactPointerEvent<HTMLSpanElement>, index: number): number {
    const rect = event.currentTarget.getBoundingClientRect();
    const isLeftHalf = event.clientX - rect.left < rect.width / 2;
    return index + (isLeftHalf ? 0.5 : 1);
  }

  function commit(next: number) {
    if (!interactive || !onChange) return;
    const v = clampRating(next);
    onChange(v <= 0 ? null : v);
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (!interactive) return;
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = current + 0.5;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = current - 0.5;
    else if (event.key === 'Home') next = 0.5;
    else if (event.key === 'End') next = STAR_COUNT;
    else if (event.key === 'Delete' || event.key === 'Backspace') next = 0;
    if (next === null) return;
    event.preventDefault();
    const clamped = clampRating(next);
    if (clamped === current) return;
    commit(clamped);
  }

  const valueText = current > 0 ? PHRASES.rating.valueText(formatRating(current)) : PHRASES.rating.valueTextEmpty;

  return (
    <div
      role={onChange ? 'slider' : 'img'}
      aria-label={label}
      aria-valuemin={onChange ? 0 : undefined}
      aria-valuemax={onChange ? STAR_COUNT : undefined}
      aria-valuenow={onChange ? current : undefined}
      aria-valuetext={onChange ? valueText : undefined}
      aria-disabled={onChange && disabled ? true : undefined}
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={handleKeyDown}
      onPointerLeave={() => setHover(null)}
      className={`inline-flex max-w-full items-center rounded-lg outline-none focus-visible:ring-4 focus-visible:ring-accent-100 ${
        interactive ? 'cursor-pointer touch-manipulation' : ''
      } ${disabled ? 'opacity-60' : ''}`}
    >
      {Array.from({ length: STAR_COUNT }, (_, index) => {
        const fill = Math.min(1, Math.max(0, shown - index));
        const clipId = `${uid}-star-${index}`;
        return (
          <span
            key={index}
            className={size === 'sm' ? 'p-px' : 'p-0.5'}
            onPointerMove={(e) => {
              if (interactive && e.pointerType === 'mouse') setHover(pointValue(e, index));
            }}
            onClick={(e) => {
              if (!interactive) return;
              const next = pointValue(e, index);
              setHover(null);
              // 현재 별점과 같은 지점을 다시 누르면 별점 취소
              commit(next === current ? 0 : next);
            }}
          >
            <svg viewBox="0 0 24 24" className={`${starClass} block`} aria-hidden="true">
              <defs>
                <clipPath id={clipId}>
                  <rect x="0" y="0" width={24 * fill} height="24" />
                </clipPath>
              </defs>
              <path d={STAR_PATH} className="fill-stone-200 stroke-stone-300" strokeWidth="1" strokeLinejoin="round" />
              {fill > 0 && (
                <path
                  d={STAR_PATH}
                  clipPath={`url(#${clipId})`}
                  className="fill-amber-400 stroke-amber-500"
                  strokeWidth="1"
                  strokeLinejoin="round"
                />
              )}
            </svg>
          </span>
        );
      })}
    </div>
  );
}
