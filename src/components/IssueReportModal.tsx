import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Hammer, LoaderCircle, Send, X } from 'lucide-react';
import { ApiError, createFeedback } from '../api';
import { PHRASES } from '../phrases';
import type { Feedback } from '../types';

// 서버 검증 한도와 동일
const MAX_TITLE_LEN = 80;
const MAX_CONTENT_LEN = 2000;

/** 모달 헤더의 오류 신고 버튼 */
export function ReportIssueButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex size-9 shrink-0 items-center justify-center rounded-full text-stone-500 transition hover:bg-stone-100"
      aria-label={PHRASES.issueReport.buttonLabel}
      title={PHRASES.issueReport.buttonTitle}
    >
      <Hammer className="size-5" aria-hidden="true" />
    </button>
  );
}

interface IssueReportModalProps {
  /** 신고 대상 모달 이름 */
  targetName: string;
  onClose: () => void;
  onSubmitted: (feedback: Feedback) => void;
  onError: (error: unknown) => void;
}

type ReportType = keyof typeof PHRASES.issueReport.types;

const REPORT_TYPES: ReportType[] = ['bug', 'improvement'];

export default function IssueReportModal({ targetName, onClose, onSubmitted, onError }: IssueReportModalProps) {
  const [reportType, setReportType] = useState<ReportType>('bug');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const typePhrases = PHRASES.issueReport.types[reportType];

  // 전송 시 붙는 접두어를 포함해도 서버 한도를 넘지 않도록 입력 길이를 제한한다
  const maxInputLength =
    MAX_CONTENT_LEN - Array.from(PHRASES.issueReport.formatContent(typePhrases.label, targetName, '')).length;

  function requestClose() {
    if (saving) return;
    if (content.trim() !== '' && !window.confirm(PHRASES.common.unsavedConfirm)) return;
    onClose();
  }

  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;

  // 아래에 열린 모달까지 닫히지 않도록 캡처 단계에서 Escape를 가로챈다
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.stopImmediatePropagation();
      if (!event.isComposing) requestCloseRef.current();
    }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const trimmed = content.trim();
    if (trimmed === '') {
      setError(typePhrases.contentRequired);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const title = Array.from(PHRASES.issueReport.formatTitle(typePhrases.label, targetName))
        .slice(0, MAX_TITLE_LEN)
        .join('');
      const feedback = await createFeedback(
        title,
        PHRASES.issueReport.formatContent(typePhrases.label, targetName, trimmed),
      );
      onSubmitted(feedback);
      onClose();
    } catch (err) {
      setSaving(false);
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) onError(err);
      else setError(err instanceof Error ? err.message : PHRASES.issueReport.submitFailed);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="issue-report-title"
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        className="animate-sheet-in flex max-h-[94dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-paper shadow-xl sm:max-h-[min(94dvh,calc(100dvh-2rem))] sm:rounded-3xl"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3.5 sm:px-6">
          <h2 id="issue-report-title" className="flex min-w-0 items-center gap-2 text-lg font-bold text-ink">
            <Hammer className="size-5 shrink-0 text-accent-500" aria-hidden="true" />
            <span className="truncate">{PHRASES.issueReport.modalTitle}</span>
          </h2>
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

        <div className="scrollbar-thin min-h-0 flex-1 space-y-3 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
          <div className="rounded-2xl border border-accent-200 bg-accent-50 p-3 text-sm leading-relaxed text-accent-700">
            <p className="inline-block max-w-full rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold break-words ring-1 ring-accent-200">
              {PHRASES.issueReport.targetBadge(targetName)}
            </p>
            <p className="mt-1.5">{typePhrases.guide}</p>
          </div>

          <div
            className="grid grid-cols-2 gap-1 rounded-xl bg-stone-200/60 p-1"
            role="group"
            aria-label={PHRASES.issueReport.typeGroupLabel}
          >
            {REPORT_TYPES.map((type) => {
              const active = reportType === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => {
                    setReportType(type);
                    setError('');
                  }}
                  disabled={saving}
                  aria-pressed={active}
                  className={`min-w-0 truncate rounded-lg px-3 py-2 text-sm font-semibold transition disabled:opacity-60 ${
                    active ? 'bg-white text-accent-700 shadow-sm' : 'text-stone-500 hover:text-stone-700'
                  }`}
                >
                  {PHRASES.issueReport.types[type].label}
                </button>
              );
            })}
          </div>

          <div>
            <label htmlFor="issue-report-content" className="mb-1.5 block text-sm font-semibold text-stone-700">
              {typePhrases.contentLabel} <span className="text-accent-500">{PHRASES.common.required}</span>
            </label>
            <textarea
              id="issue-report-content"
              rows={5}
              required
              autoFocus
              maxLength={maxInputLength}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={typePhrases.contentPlaceholder}
              className="w-full min-w-0 resize-y rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-base leading-relaxed text-ink outline-none transition placeholder:text-stone-400 focus:border-accent-400 focus:ring-4 focus:ring-accent-100 disabled:bg-stone-100"
              disabled={saving}
            />
            <p className="mt-1 text-right text-xs text-stone-400">
              {content.length} / {maxInputLength}
            </p>
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600" role="alert">
              {error}
            </p>
          )}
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
            {saving ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="size-4" aria-hidden="true" />
            )}
            {saving ? PHRASES.issueReport.submitting : typePhrases.submit}
          </button>
        </div>
      </form>
    </div>
  );
}
