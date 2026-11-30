import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { ApiError, updateMyDesiredDates } from '../api';
import { PHRASES } from '../phrases';
import type { DesiredDates } from '../types';
import { ReportIssueButton } from './IssueReportModal';

interface DesiredDatesModalProps {
  /** 내가 등록해 둔 희망일 (`YYYY-MM-DD`) */
  myDates: string[];
  onClose: () => void;
  onSaved: (desiredDates: DesiredDates[], message: string) => void;
  onError: (error: unknown) => void;
  /** 헤더의 오류 신고 버튼을 눌렀을 때 */
  onReportIssue: (targetName: string) => void;
}

/** 서버 MAX_DESIRED_DATES와 동일 */
const MAX_DESIRED_DATES = 31;
/** 이번 달부터 앞으로 이동할 수 있는 개월 수 */
const MAX_MONTH_OFFSET = 12;

const WEEKDAYS: readonly string[] = PHRASES.card.weekdays;

const pad = (n: number) => String(n).padStart(2, '0');

function toDateString(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** 오늘 날짜(로컬) `YYYY-MM-DD` */
export function todayDateString(): string {
  const d = new Date();
  return toDateString(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/** `YYYY-MM-DD`를 `11월 28일 (토)` 형식으로 표시한다. */
export function formatDesiredDate(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return date;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  return PHRASES.desiredDates.dateLabel(month, day, WEEKDAYS[new Date(year, month - 1, day).getDay()] ?? '');
}

/** 연·월(1~12)을 0부터 세는 월 인덱스로 바꾼다. */
function monthIndex(year: number, month: number): number {
  return year * 12 + (month - 1);
}

export default function DesiredDatesModal({ myDates, onClose, onSaved, onError, onReportIssue }: DesiredDatesModalProps) {
  const today = useMemo(() => todayDateString(), []);
  const now = new Date();
  const minMonth = monthIndex(now.getFullYear(), now.getMonth() + 1);
  const maxMonth = minMonth + MAX_MONTH_OFFSET;

  // 지난 날짜는 선택 대상에서 제외하고 시작한다
  const [selected, setSelected] = useState<string[]>(() =>
    [...new Set(myDates.filter((d) => d >= today))].sort().slice(0, MAX_DESIRED_DATES),
  );
  const [viewMonth, setViewMonth] = useState(() => {
    const first = selected[0];
    if (!first) return minMonth;
    const idx = monthIndex(Number(first.slice(0, 4)), Number(first.slice(5, 7)));
    return Math.min(Math.max(idx, minMonth), maxMonth);
  });
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function requestClose() {
    if (saving) return;
    if (dirty && !window.confirm(PHRASES.common.unsavedConfirm)) return;
    onClose();
  }

  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') requestCloseRef.current();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const viewYear = Math.floor(viewMonth / 12);
  const viewMonthNumber = (viewMonth % 12) + 1;
  const daysInMonth = new Date(viewYear, viewMonthNumber, 0).getDate();
  const leadingBlanks = new Date(viewYear, viewMonthNumber - 1, 1).getDay();

  function toggleDate(date: string) {
    setDirty(true);
    if (selectedSet.has(date)) {
      setError('');
      setSelected((prev) => prev.filter((d) => d !== date));
      return;
    }
    if (selected.length >= MAX_DESIRED_DATES) {
      setError(PHRASES.desiredDates.limitReached(MAX_DESIRED_DATES));
      return;
    }
    setError('');
    setSelected((prev) => [...prev, date].sort());
  }

  function clearAll() {
    setDirty(true);
    setError('');
    setSelected([]);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const result = await updateMyDesiredDates(selected);
      onSaved(result, selected.length > 0 ? PHRASES.desiredDates.saved : PHRASES.desiredDates.cleared);
    } catch (err) {
      setSaving(false);
      if (err instanceof ApiError && err.status === 401) {
        onError(err);
        return;
      }
      setError(err instanceof Error ? err.message : PHRASES.desiredDates.saveFailed);
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-stone-900/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="desired-dates-title"
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        className="animate-sheet-in flex max-h-[94dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-paper shadow-xl sm:rounded-3xl"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3.5 sm:px-6">
          <h2 id="desired-dates-title" className="min-w-0 truncate text-lg font-bold text-ink">
            {PHRASES.desiredDates.modalTitle}
          </h2>
          <div className="flex shrink-0 items-center gap-1">
            <ReportIssueButton onClick={() => onReportIssue(PHRASES.desiredDates.modalTitle)} />
            <button
              type="button"
              onClick={requestClose}
              disabled={saving}
              className="-mr-1 flex size-9 shrink-0 items-center justify-center rounded-full text-stone-500 transition hover:bg-stone-100 disabled:opacity-40"
              aria-label={PHRASES.common.close}
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        <div className="scrollbar-thin min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
          <fieldset disabled={saving} className="min-w-0 space-y-4">
            <p className="text-sm text-stone-600">{PHRASES.desiredDates.modalGuide}</p>

            {/* 달력 */}
            <div className="rounded-2xl border border-stone-200/80 bg-white p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setViewMonth((m) => Math.max(minMonth, m - 1))}
                  disabled={viewMonth <= minMonth}
                  className="flex size-9 shrink-0 items-center justify-center rounded-full text-stone-600 transition hover:bg-stone-100 disabled:opacity-30"
                  aria-label={PHRASES.desiredDates.prevMonth}
                >
                  <ChevronLeft className="size-5" />
                </button>
                <p className="min-w-0 truncate text-base font-bold text-ink" aria-live="polite">
                  {PHRASES.desiredDates.monthTitle(viewYear, viewMonthNumber)}
                </p>
                <button
                  type="button"
                  onClick={() => setViewMonth((m) => Math.min(maxMonth, m + 1))}
                  disabled={viewMonth >= maxMonth}
                  className="flex size-9 shrink-0 items-center justify-center rounded-full text-stone-600 transition hover:bg-stone-100 disabled:opacity-30"
                  aria-label={PHRASES.desiredDates.nextMonth}
                >
                  <ChevronRight className="size-5" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center" aria-hidden="true">
                {WEEKDAYS.map((w, i) => (
                  <span
                    key={w}
                    className={`py-1 text-xs font-semibold ${i === 0 ? 'text-red-500' : i === 6 ? 'text-blue-500' : 'text-stone-500'}`}
                  >
                    {w}
                  </span>
                ))}
              </div>
              <div className="mt-1 grid grid-cols-7 gap-1">
                {Array.from({ length: leadingBlanks }, (_, i) => (
                  <span key={`blank-${i}`} aria-hidden="true" />
                ))}
                {Array.from({ length: daysInMonth }, (_, i) => {
                  const day = i + 1;
                  const date = toDateString(viewYear, viewMonthNumber, day);
                  const weekdayIndex = (leadingBlanks + i) % 7;
                  const isSelected = selectedSet.has(date);
                  const isPast = date < today;
                  const isToday = date === today;
                  return (
                    <button
                      key={date}
                      type="button"
                      onClick={() => toggleDate(date)}
                      disabled={isPast}
                      aria-pressed={isSelected}
                      aria-label={PHRASES.desiredDates.dayLabel(
                        viewMonthNumber,
                        day,
                        WEEKDAYS[weekdayIndex] ?? '',
                        isSelected,
                      )}
                      className={`flex h-10 min-w-0 items-center justify-center rounded-lg text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-30 ${
                        isSelected
                          ? 'bg-accent-500 text-white shadow-sm hover:bg-accent-600'
                          : `hover:bg-accent-50 ${
                              weekdayIndex === 0 ? 'text-red-500' : weekdayIndex === 6 ? 'text-blue-500' : 'text-stone-700'
                            } ${isToday ? 'ring-1 ring-accent-300' : ''}`
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 선택한 날짜 */}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-stone-700">
                  {PHRASES.desiredDates.selectedTitle(selected.length, MAX_DESIRED_DATES)}
                </p>
                {selected.length > 0 && (
                  <button
                    type="button"
                    onClick={clearAll}
                    className="shrink-0 text-xs font-semibold text-stone-500 hover:text-red-600 hover:underline"
                  >
                    {PHRASES.desiredDates.clearAll}
                  </button>
                )}
              </div>
              {selected.length === 0 ? (
                <p className="rounded-xl border border-dashed border-stone-300 bg-white/60 px-3 py-3 text-center text-sm text-stone-400">
                  {PHRASES.desiredDates.selectedEmpty}
                </p>
              ) : (
                <ul className="flex flex-wrap gap-1.5">
                  {selected.map((date) => {
                    const label = formatDesiredDate(date);
                    return (
                      <li
                        key={date}
                        className="inline-flex max-w-full items-center gap-1 rounded-full bg-accent-50 py-1 pr-1 pl-3 text-sm font-medium text-accent-700 ring-1 ring-accent-200"
                      >
                        <span className="truncate">{label}</span>
                        <button
                          type="button"
                          onClick={() => toggleDate(date)}
                          className="flex size-5 shrink-0 items-center justify-center rounded-full text-accent-500 hover:bg-accent-100"
                          aria-label={PHRASES.desiredDates.removeDate(label)}
                        >
                          <X className="size-3" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600" role="alert">
                {error}
              </p>
            )}
          </fieldset>
        </div>

        <div className="flex shrink-0 items-center gap-2 border-t border-stone-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
          <button
            type="button"
            onClick={requestClose}
            disabled={saving}
            className="shrink-0 rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-600 transition hover:bg-stone-100 disabled:opacity-60"
          >
            {PHRASES.common.cancel}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="ml-auto inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-600 disabled:opacity-60 sm:max-w-[12rem]"
          >
            {saving ? PHRASES.desiredDates.saving : PHRASES.desiredDates.submit}
          </button>
        </div>
      </form>
    </div>
  );
}
