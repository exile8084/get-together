import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Bot, CircleAlert, LoaderCircle, RefreshCw, Send, Trash2, X } from 'lucide-react';
import { ApiError, createFeedback, deleteFeedback, getFeedbacks, updateFeedbackStatus } from '../api';
import { PHRASES } from '../phrases';
import type { Feedback, FeedbackStatus, Me } from '../types';
import { ReportIssueButton } from './IssueReportModal';

interface FeedbackModalProps {
  me: Me;
  onClose: () => void;
  onToast: (message: string, type?: 'success' | 'error') => void;
  onError: (error: unknown) => void;
  /** 목록이 갱신될 때마다 '검토 필요' 요청 수를 알린다 (관리자 헤더 배지 동기화용) */
  onNeedsReviewCountChange?: (count: number) => void;
  /** 헤더의 오류 신고 버튼을 눌렀을 때 */
  onReportIssue: (targetName: string) => void;
  /** 이 창이 열린 동안 오류 신고로 새로 등록된 요청 (목록에 바로 반영) */
  latestFeedback: Feedback | null;
}

const MAX_TITLE_LEN = 80;
const MAX_CONTENT_LEN = 2000;
const POLL_INTERVAL_MS = 5000;

const STATUS_BADGES: Record<FeedbackStatus, { label: string; className: string }> = {
  open: { label: PHRASES.feedback.status.open, className: 'bg-orange-100 text-orange-700' },
  reviewing: { label: PHRASES.feedback.status.reviewing, className: 'bg-amber-100 text-amber-800' },
  in_progress: { label: PHRASES.feedback.status.in_progress, className: 'bg-blue-100 text-blue-700' },
  done: { label: PHRASES.feedback.status.done, className: 'bg-emerald-100 text-emerald-700' },
  needs_review: { label: PHRASES.feedback.status.needs_review, className: 'bg-purple-100 text-purple-700' },
  rejected: { label: PHRASES.feedback.status.rejected, className: 'bg-stone-200 text-stone-600' },
};

// 관리자가 직접 지정할 수 있는 상태 ('판단 중'·'처리 중'은 자동 처리 전용)
const ADMIN_STATUSES: FeedbackStatus[] = ['open', 'done', 'needs_review', 'rejected'];

const inputClass =
  'w-full min-w-0 rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-base text-ink outline-none transition placeholder:text-stone-400 focus:border-accent-400 focus:ring-4 focus:ring-accent-100 disabled:bg-stone-100';
const labelClass = 'mb-1.5 block text-sm font-semibold text-stone-700';
const cardClass = 'rounded-2xl border border-stone-200/80 bg-white p-4 sm:p-5';

function isAuthError(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 401 || err.status === 403);
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
}

export default function FeedbackModal({
  me,
  onClose,
  onToast,
  onError,
  onNeedsReviewCountChange,
  onReportIssue,
  latestFeedback,
}: FeedbackModalProps) {
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  // 등록·삭제·상태 변경 전에 보낸 폴링 응답이 변경 결과를 덮어쓰지 않도록 구분한다
  const mutationVersionRef = useRef(0);

  const loadFeedbacks = useCallback(async () => {
    setLoading(true);
    setListError('');
    try {
      setFeedbacks(await getFeedbacks());
    } catch (err) {
      if (isAuthError(err)) onError(err);
      else setListError(err instanceof Error ? err.message : PHRASES.feedback.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void loadFeedbacks();
  }, [loadFeedbacks]);

  // 오류 신고로 등록된 요청을 목록에 한 번만 반영한다 (불러오는 중이면 끝난 뒤에 반영)
  const mergedIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!latestFeedback || loading || mergedIdRef.current === latestFeedback.id) return;
    mergedIdRef.current = latestFeedback.id;
    mutationVersionRef.current += 1;
    setFeedbacks((prev) => (prev.some((f) => f.id === latestFeedback.id) ? prev : [latestFeedback, ...prev]));
  }, [latestFeedback, loading]);

  const hasActive = feedbacks.some(
    (f) => f.status === 'open' || f.status === 'reviewing' || f.status === 'in_progress',
  );
  const needsReviewCount = feedbacks.filter((f) => f.status === 'needs_review').length;

  // 목록을 정상적으로 불러온 뒤의 '검토 필요' 건수를 헤더 배지에 반영한다
  const countChangeRef = useRef(onNeedsReviewCountChange);
  countChangeRef.current = onNeedsReviewCountChange;
  useEffect(() => {
    if (loading || listError || !me.isAdmin) return;
    countChangeRef.current?.(needsReviewCount);
  }, [loading, listError, me.isAdmin, needsReviewCount]);

  // 처리 대기·진행 중인 요청이 있는 동안 목록을 조용히 갱신한다
  useEffect(() => {
    if (loading || !hasActive) return;
    let cancelled = false;
    let inFlight = false;

    async function poll() {
      if (inFlight || document.hidden) return;
      inFlight = true;
      const version = mutationVersionRef.current;
      try {
        const next = await getFeedbacks();
        if (!cancelled && version === mutationVersionRef.current) setFeedbacks(next);
      } catch (err) {
        if (!cancelled && isAuthError(err)) onError(err);
      } finally {
        inFlight = false;
      }
    }

    function onVisibilityChange() {
      void poll();
    }

    const timer = window.setInterval(() => void poll(), POLL_INTERVAL_MS);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [loading, hasActive, onError]);

  function requestClose() {
    if (saving) return;
    const dirty = title.trim() !== '' || content.trim() !== '';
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || loading) return;
    if (content.trim() === '') return setFormError(PHRASES.feedback.contentRequired);
    setSaving(true);
    setFormError('');
    try {
      const created = await createFeedback(title.trim(), content.trim());
      mutationVersionRef.current += 1;
      // 폴링이 먼저 가져온 경우의 중복을 막는다
      setFeedbacks((prev) => [created, ...prev.filter((f) => f.id !== created.id)]);
      setTitle('');
      setContent('');
      onToast(PHRASES.feedback.created);
    } catch (err) {
      if (isAuthError(err)) onError(err);
      else setFormError(err instanceof Error ? err.message : PHRASES.feedback.createFailed);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(feedback: Feedback) {
    if (deletingId !== null) return;
    if (!window.confirm(PHRASES.feedback.deleteConfirm(feedback.title))) return;
    setDeletingId(feedback.id);
    try {
      await deleteFeedback(feedback.id);
      mutationVersionRef.current += 1;
      setFeedbacks((prev) => prev.filter((f) => f.id !== feedback.id));
      onToast(PHRASES.feedback.deleted);
    } catch (err) {
      onError(err);
      // 이미 삭제된 요청이면 목록을 다시 불러온다
      if (err instanceof ApiError && err.status === 404) void loadFeedbacks();
    } finally {
      setDeletingId(null);
    }
  }

  async function handleStatusChange(feedback: Feedback, status: FeedbackStatus) {
    if (updatingId !== null || feedback.status === status) return;
    setUpdatingId(feedback.id);
    try {
      const updated = await updateFeedbackStatus(feedback.id, status);
      mutationVersionRef.current += 1;
      setFeedbacks((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
      onToast(PHRASES.feedback.statusChanged(STATUS_BADGES[status].label));
    } catch (err) {
      onError(err);
      // 이미 삭제된 요청이면 목록을 다시 불러온다
      if (err instanceof ApiError && err.status === 404) void loadFeedbacks();
    } finally {
      setUpdatingId(null);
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
      aria-labelledby="feedback-title"
    >
      <div className="animate-sheet-in flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-paper shadow-xl sm:rounded-3xl">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3.5 sm:px-6">
          <h2 id="feedback-title" className="text-lg font-bold text-ink">
            {PHRASES.feedback.title}
          </h2>
          <div className="flex shrink-0 items-center gap-1">
            <ReportIssueButton onClick={() => onReportIssue(PHRASES.feedback.title)} />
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

        <div className="scrollbar-thin min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-5">
          <p className="rounded-2xl border border-accent-200 bg-accent-50 p-3.5 text-sm leading-relaxed text-accent-700">
            {PHRASES.feedback.intro}
          </p>

          <section className={cardClass}>
            <form onSubmit={handleSubmit} noValidate className="space-y-3">
              <div>
                <label htmlFor="fb-title" className={labelClass}>
                  {PHRASES.feedback.titleLabel}
                </label>
                <input
                  id="fb-title"
                  type="text"
                  maxLength={MAX_TITLE_LEN}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={PHRASES.feedback.titlePlaceholder}
                  className={inputClass}
                  disabled={saving}
                />
              </div>
              <div>
                <label htmlFor="fb-content" className={labelClass}>
                  {PHRASES.feedback.contentLabel} <span className="text-accent-500">{PHRASES.common.required}</span>
                </label>
                <textarea
                  id="fb-content"
                  rows={4}
                  required
                  maxLength={MAX_CONTENT_LEN}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder={PHRASES.feedback.contentPlaceholder}
                  className={`${inputClass} resize-y leading-relaxed`}
                  disabled={saving}
                />
                <p className="mt-1 text-right text-xs text-stone-400">
                  {content.length} / {MAX_CONTENT_LEN}
                </p>
              </div>
              {formError && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600" role="alert">
                  {formError}
                </p>
              )}
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving || loading}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-600 disabled:opacity-60"
                >
                  {saving ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="size-4" aria-hidden="true" />
                  )}
                  {PHRASES.feedback.submit}
                </button>
              </div>
            </form>
          </section>

          <section aria-label={PHRASES.feedback.listLabel}>
            <h3 className="mb-2.5 flex items-center gap-2 text-sm font-bold text-stone-500">
              {PHRASES.feedback.listTitle}
              <span className="h-px flex-1 bg-stone-200" aria-hidden="true" />
              {!loading && !listError && (
                <span className="text-xs font-medium text-stone-400">{PHRASES.common.countItems(feedbacks.length)}</span>
              )}
            </h3>

            {loading ? (
              <div className="flex flex-col items-center justify-center gap-2 py-10 text-stone-500">
                <LoaderCircle className="size-6 animate-spin text-accent-500" aria-hidden="true" />
                <p className="text-sm">{PHRASES.common.loading}</p>
              </div>
            ) : listError ? (
              <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
                <CircleAlert className="size-7 text-red-400" aria-hidden="true" />
                <p className="text-sm text-stone-600">{listError}</p>
                <button
                  type="button"
                  onClick={() => void loadFeedbacks()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-100"
                >
                  <RefreshCw className="size-4" aria-hidden="true" />
                  {PHRASES.common.reload}
                </button>
              </div>
            ) : feedbacks.length === 0 ? (
              <p className="py-8 text-center text-sm text-stone-500">{PHRASES.feedback.empty}</p>
            ) : (
              <ul className="space-y-2.5">
                {feedbacks.map((feedback) => (
                  <FeedbackItem
                    key={feedback.id}
                    feedback={feedback}
                    canDelete={
                      me.isAdmin ||
                      (feedback.createdBy === me.id && feedback.status !== 'in_progress' && feedback.status !== 'done')
                    }
                    deleting={deletingId === feedback.id}
                    disabled={deletingId !== null}
                    onDelete={() => void handleDelete(feedback)}
                    canChangeStatus={me.isAdmin}
                    updating={updatingId === feedback.id}
                    onStatusChange={(status) => void handleStatusChange(feedback, status)}
                    showId={me.isAdmin}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

interface FeedbackItemProps {
  feedback: Feedback;
  canDelete: boolean;
  deleting: boolean;
  disabled: boolean;
  onDelete: () => void;
  canChangeStatus: boolean;
  updating: boolean;
  onStatusChange: (status: FeedbackStatus) => void;
  showId?: boolean;
}

function FeedbackItem({
  feedback,
  canDelete,
  deleting,
  disabled,
  onDelete,
  canChangeStatus,
  updating,
  onStatusChange,
  showId,
}: FeedbackItemProps) {
  const badge = STATUS_BADGES[feedback.status];
  const actionTarget = feedback.title || PHRASES.feedback.defaultTarget;
  return (
    <li className={cardClass}>
      <div className="flex min-w-0 items-start gap-2">
        <span
          className={`mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
        >
          {(feedback.status === 'reviewing' || feedback.status === 'in_progress') && (
            <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
          )}
          {badge.label}
        </span>
        {showId && <span className="mt-0.5 shrink-0 font-mono text-xs font-semibold text-stone-400">#{feedback.id}</span>}
        <h4 className="min-w-0 flex-1 font-semibold break-words text-ink">{feedback.title || PHRASES.feedback.titleGenerating}</h4>
      </div>
      <p className="mt-2 text-sm leading-relaxed break-words whitespace-pre-wrap text-stone-700">{feedback.content}</p>

      {feedback.aiNote && (
        <div className="mt-3 rounded-xl border border-stone-200 bg-stone-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-stone-600">
              <Bot className="size-3.5 shrink-0 text-accent-500" aria-hidden="true" />
              {PHRASES.feedback.aiResult}
            </p>
            {feedback.commitSha && (
              <code className="rounded bg-stone-200/70 px-1.5 py-0.5 text-[11px] text-stone-600">
                {feedback.commitSha.slice(0, 7)}
              </code>
            )}
          </div>
          <p className="mt-1.5 text-sm leading-relaxed break-words whitespace-pre-wrap text-stone-700">
            {feedback.aiNote}
          </p>
        </div>
      )}

      <div className="mt-3 flex min-w-0 items-center justify-between gap-2">
        <p className="min-w-0 truncate text-xs text-stone-400">
          {feedback.createdByName} · {formatDate(feedback.createdAt)}
        </p>
        {canDelete && (
          <button
            type="button"
            onClick={onDelete}
            disabled={disabled}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-60"
            aria-label={PHRASES.common.deleteLabel(actionTarget)}
          >
            {deleting ? (
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="size-3.5" aria-hidden="true" />
            )}
            {PHRASES.common.delete}
          </button>
        )}
      </div>

      {canChangeStatus && (
        <div
          className="mt-3 flex min-w-0 flex-wrap items-center gap-1.5 border-t border-stone-100 pt-3"
          role="group"
          aria-label={PHRASES.feedback.statusChangeLabel(actionTarget)}
        >
          <span className="mr-0.5 text-xs font-semibold text-stone-500">{PHRASES.feedback.statusChange}</span>
          {ADMIN_STATUSES.map((status) => {
            const active = feedback.status === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => onStatusChange(status)}
                disabled={updating || deleting}
                aria-pressed={active}
                className={`rounded-lg border px-2 py-1 text-xs font-semibold transition disabled:opacity-60 ${
                  active
                    ? 'cursor-default border-accent-500 bg-accent-500 text-white'
                    : 'border-stone-300 bg-white text-stone-600 hover:bg-stone-100'
                }`}
              >
                {STATUS_BADGES[status].label}
              </button>
            );
          })}
          {updating && <LoaderCircle className="size-3.5 animate-spin text-accent-500" aria-hidden="true" />}
        </div>
      )}
    </li>
  );
}
