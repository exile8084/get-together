import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Trash2, X } from 'lucide-react';
import { ApiError, updateNextGathering } from '../api';
import { PHRASES } from '../phrases';
import type { NextGathering, NextGatheringInput } from '../types';
import { ReportIssueButton } from './IssueReportModal';

interface NextGatheringModalProps {
  /** 현재 설정된 다음 모임 예정 정보 (없으면 새로 설정) */
  nextGathering: NextGathering | null;
  onClose: () => void;
  onChange: (nextGathering: NextGathering | null, message: string) => void;
  onError: (error: unknown) => void;
  /** 헤더의 오류 신고 버튼을 눌렀을 때 */
  onReportIssue: (targetName: string) => void;
}

const MAX_PLACE_LEN = 100;
const MAX_MEMO_LEN = 200;

function splitScheduledAt(scheduledAt: string): { date: string; time: string } {
  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?$/.exec(scheduledAt);
  if (!m) return { date: '', time: '' };
  return { date: m[1] ?? '', time: m[2] ?? '' };
}

export default function NextGatheringModal({ nextGathering, onClose, onChange, onError, onReportIssue }: NextGatheringModalProps) {
  const isEdit = nextGathering !== null;
  const initial = useMemo(() => splitScheduledAt(nextGathering?.scheduledAt ?? ''), [nextGathering]);

  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [place, setPlace] = useState(nextGathering?.place ?? '');
  const [memo, setMemo] = useState(nextGathering?.memo ?? '');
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

  function markDirty() {
    if (!dirty) setDirty(true);
  }

  async function save(input: NextGatheringInput, successMessage: string, failMessage: string) {
    setSaving(true);
    setError('');
    try {
      const result = await updateNextGathering(input);
      onChange(result, successMessage);
    } catch (err) {
      setSaving(false);
      if (err instanceof ApiError && err.status === 401) {
        onError(err);
        return;
      }
      setError(err instanceof Error ? err.message : failMessage);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (date === '') {
      setError(PHRASES.nextGathering.dateRequired);
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError(PHRASES.nextGathering.dateInvalid);
      return;
    }
    void save(
      {
        scheduledAt: time ? `${date}T${time.slice(0, 5)}` : date,
        place: place.trim(),
        memo: memo.trim(),
      },
      PHRASES.nextGathering.saved,
      PHRASES.nextGathering.saveFailed,
    );
  }

  function handleRemove() {
    if (saving) return;
    if (!window.confirm(PHRASES.nextGathering.removeConfirm)) return;
    void save(
      { scheduledAt: '', place: '', memo: '' },
      PHRASES.nextGathering.removed,
      PHRASES.nextGathering.removeFailed,
    );
  }

  const inputClass =
    'w-full min-w-0 rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-base text-ink outline-none transition placeholder:text-stone-400 focus:border-accent-400 focus:ring-4 focus:ring-accent-100 disabled:bg-stone-100';
  const labelClass = 'mb-1.5 block text-sm font-semibold text-stone-700';

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-stone-900/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="next-gathering-title"
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        className="animate-sheet-in flex max-h-[94dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-paper shadow-xl sm:rounded-3xl"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3.5 sm:px-6">
          <h2 id="next-gathering-title" className="min-w-0 truncate text-lg font-bold text-ink">
            {isEdit ? PHRASES.nextGathering.modalTitleEdit : PHRASES.nextGathering.modalTitleSet}
          </h2>
          <div className="flex shrink-0 items-center gap-1">
            <ReportIssueButton
              onClick={() =>
                onReportIssue(isEdit ? PHRASES.nextGathering.modalTitleEdit : PHRASES.nextGathering.modalTitleSet)
              }
            />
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
        <fieldset disabled={saving} className="min-w-0 space-y-5">
          {/* 일시 */}
          <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor="ng-date" className={labelClass}>
                {PHRASES.nextGathering.dateLabel} <span className="text-accent-500">{PHRASES.common.required}</span>
              </label>
              <input
                id="ng-date"
                type="date"
                required
                value={date}
                min="1900-01-01"
                max="2999-12-31"
                onChange={(e) => {
                  markDirty();
                  setDate(e.target.value);
                }}
                className={inputClass}
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="ng-time" className={labelClass}>
                {PHRASES.nextGathering.timeLabel}{' '}
                <span className="text-xs font-normal text-stone-400">{PHRASES.common.optional}</span>
              </label>
              <div className="flex min-w-0 gap-1.5">
                <input
                  id="ng-time"
                  type="time"
                  value={time}
                  onChange={(e) => {
                    markDirty();
                    setTime(e.target.value);
                  }}
                  className={inputClass}
                />
                {time && (
                  <button
                    type="button"
                    onClick={() => {
                      markDirty();
                      setTime('');
                    }}
                    className="flex shrink-0 items-center justify-center rounded-xl border border-stone-300 bg-white px-2.5 text-stone-500 transition hover:bg-stone-100"
                    aria-label={PHRASES.nextGathering.clearTime}
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 장소 */}
          <div>
            <label htmlFor="ng-place" className={labelClass}>
              {PHRASES.nextGathering.placeLabel}{' '}
              <span className="text-xs font-normal text-stone-400">{PHRASES.common.optional}</span>
            </label>
            <input
              id="ng-place"
              type="text"
              maxLength={MAX_PLACE_LEN}
              value={place}
              onChange={(e) => {
                markDirty();
                setPlace(e.target.value);
              }}
              placeholder={PHRASES.nextGathering.placePlaceholder}
              className={inputClass}
            />
          </div>

          {/* 메모 */}
          <div>
            <label htmlFor="ng-memo" className={labelClass}>
              {PHRASES.nextGathering.memoLabel}{' '}
              <span className="text-xs font-normal text-stone-400">{PHRASES.common.optional}</span>
            </label>
            <textarea
              id="ng-memo"
              rows={3}
              maxLength={MAX_MEMO_LEN}
              value={memo}
              onChange={(e) => {
                markDirty();
                setMemo(e.target.value);
              }}
              placeholder={PHRASES.nextGathering.memoPlaceholder}
              className={`${inputClass} resize-y leading-relaxed`}
            />
            <p className="mt-1 text-right text-xs text-stone-400">
              {memo.length} / {MAX_MEMO_LEN}
            </p>
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600" role="alert">
              {error}
            </p>
          )}
        </fieldset>
        </div>

        <div className="flex shrink-0 items-center gap-2 border-t border-stone-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
          {isEdit ? (
            <button
              type="button"
              onClick={handleRemove}
              disabled={saving}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-red-200 px-3 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-60"
            >
              <Trash2 className="size-4" aria-hidden="true" />
              {PHRASES.nextGathering.remove}
            </button>
          ) : (
            <button
              type="button"
              onClick={requestClose}
              disabled={saving}
              className="shrink-0 rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-600 transition hover:bg-stone-100 disabled:opacity-60"
            >
              {PHRASES.common.cancel}
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="ml-auto inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-600 disabled:opacity-60 sm:max-w-[12rem]"
          >
            {saving ? PHRASES.nextGathering.saving : PHRASES.nextGathering.submit}
          </button>
        </div>
      </form>
    </div>
  );
}
