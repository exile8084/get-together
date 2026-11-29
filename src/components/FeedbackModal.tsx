import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Bot, CircleAlert, LoaderCircle, RefreshCw, Send, Trash2, X } from 'lucide-react';
import { ApiError, createFeedback, deleteFeedback, getFeedbacks, updateFeedbackStatus } from '../api';
import type { Feedback, FeedbackStatus, Me } from '../types';

interface FeedbackModalProps {
  me: Me;
  onClose: () => void;
  onToast: (message: string, type?: 'success' | 'error') => void;
  onError: (error: unknown) => void;
  /** 목록이 갱신될 때마다 '검토 필요' 요청 수를 알린다 (관리자 헤더 배지 동기화용) */
  onNeedsReviewCountChange?: (count: number) => void;
}

const MAX_TITLE_LEN = 80;
const MAX_CONTENT_LEN = 2000;
const POLL_INTERVAL_MS = 5000;

const STATUS_BADGES: Record<FeedbackStatus, { label: string; className: string }> = {
  open: { label: '접수됨', className: 'bg-orange-100 text-orange-700' },
  in_progress: { label: '처리 중', className: 'bg-blue-100 text-blue-700' },
  done: { label: '반영 완료', className: 'bg-emerald-100 text-emerald-700' },
  needs_review: { label: '검토 필요', className: 'bg-purple-100 text-purple-700' },
  rejected: { label: '보류', className: 'bg-stone-200 text-stone-600' },
};

// 관리자가 직접 지정할 수 있는 상태 ('처리 중'은 자동 처리 전용)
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
      else setListError(err instanceof Error ? err.message : '개선 요청 목록을 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void loadFeedbacks();
  }, [loadFeedbacks]);

  const hasActive = feedbacks.some((f) => f.status === 'open' || f.status === 'in_progress');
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
    if (dirty && !window.confirm('작성 중인 내용이 저장되지 않습니다. 닫을까요?')) return;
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
    if (title.trim() === '') return setFormError('제목을 입력해 주세요.');
    if (content.trim() === '') return setFormError('내용을 입력해 주세요.');
    setSaving(true);
    setFormError('');
    try {
      const created = await createFeedback(title.trim(), content.trim());
      mutationVersionRef.current += 1;
      // 폴링이 먼저 가져온 경우의 중복을 막는다
      setFeedbacks((prev) => [created, ...prev.filter((f) => f.id !== created.id)]);
      setTitle('');
      setContent('');
      onToast('개선 요청을 등록했습니다.');
    } catch (err) {
      if (isAuthError(err)) onError(err);
      else setFormError(err instanceof Error ? err.message : '개선 요청 등록에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(feedback: Feedback) {
    if (deletingId !== null) return;
    if (!window.confirm(`'${feedback.title}' 요청을 삭제할까요?`)) return;
    setDeletingId(feedback.id);
    try {
      await deleteFeedback(feedback.id);
      mutationVersionRef.current += 1;
      setFeedbacks((prev) => prev.filter((f) => f.id !== feedback.id));
      onToast('개선 요청을 삭제했습니다.');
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
      onToast(`요청 상태를 '${STATUS_BADGES[status].label}'로 변경했습니다.`);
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
        <div className="flex items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3.5 sm:px-6">
          <h2 id="feedback-title" className="text-lg font-bold text-ink">
            개선 요청
          </h2>
          <button
            type="button"
            onClick={requestClose}
            disabled={saving}
            className="-mr-1 flex size-9 shrink-0 items-center justify-center rounded-full text-stone-500 transition hover:bg-stone-100 disabled:opacity-40"
            aria-label="닫기"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="scrollbar-thin flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-5">
          <p className="rounded-2xl border border-accent-200 bg-accent-50 p-3.5 text-sm leading-relaxed text-accent-700">
            원하는 기능이나 개선점을 자유롭게 적어주세요. 기능 추가·개선은 AI가 곧바로 확인해 자동으로 반영하며,
            개인정보·보안 변경이나 기능 삭제는 관리자 검토 후 진행됩니다.
          </p>

          <section className={cardClass}>
            <form onSubmit={handleSubmit} noValidate className="space-y-3">
              <div>
                <label htmlFor="fb-title" className={labelClass}>
                  제목 <span className="text-accent-500">*</span>
                </label>
                <input
                  id="fb-title"
                  type="text"
                  required
                  maxLength={MAX_TITLE_LEN}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="예: 모임 목록을 월별로 보고 싶어요"
                  className={inputClass}
                  disabled={saving}
                />
              </div>
              <div>
                <label htmlFor="fb-content" className={labelClass}>
                  내용 <span className="text-accent-500">*</span>
                </label>
                <textarea
                  id="fb-content"
                  rows={4}
                  required
                  maxLength={MAX_CONTENT_LEN}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="어떤 점이 불편한지, 어떻게 바뀌면 좋을지 적어주세요."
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
                  등록
                </button>
              </div>
            </form>
          </section>

          <section aria-label="개선 요청 목록">
            <h3 className="mb-2.5 flex items-center gap-2 text-sm font-bold text-stone-500">
              요청 목록
              <span className="h-px flex-1 bg-stone-200" aria-hidden="true" />
              {!loading && !listError && (
                <span className="text-xs font-medium text-stone-400">{feedbacks.length}개</span>
              )}
            </h3>

            {loading ? (
              <div className="flex flex-col items-center justify-center gap-2 py-10 text-stone-500">
                <LoaderCircle className="size-6 animate-spin text-accent-500" aria-hidden="true" />
                <p className="text-sm">불러오는 중...</p>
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
                  다시 불러오기
                </button>
              </div>
            ) : feedbacks.length === 0 ? (
              <p className="py-8 text-center text-sm text-stone-500">아직 등록된 요청이 없어요.</p>
            ) : (
              <ul className="space-y-2.5">
                {feedbacks.map((feedback) => (
                  <FeedbackItem
                    key={feedback.id}
                    feedback={feedback}
                    canDelete={me.isAdmin || feedback.createdBy === me.id}
                    deleting={deletingId === feedback.id}
                    disabled={deletingId !== null}
                    onDelete={() => void handleDelete(feedback)}
                    canChangeStatus={me.isAdmin}
                    updating={updatingId === feedback.id}
                    onStatusChange={(status) => void handleStatusChange(feedback, status)}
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
}: FeedbackItemProps) {
  const badge = STATUS_BADGES[feedback.status];
  return (
    <li className={cardClass}>
      <div className="flex min-w-0 items-start gap-2">
        <span
          className={`mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
        >
          {feedback.status === 'in_progress' && <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />}
          {badge.label}
        </span>
        <h4 className="min-w-0 flex-1 font-semibold break-words text-ink">{feedback.title}</h4>
      </div>
      <p className="mt-2 text-sm leading-relaxed break-words whitespace-pre-wrap text-stone-700">{feedback.content}</p>

      {feedback.aiNote && (
        <div className="mt-3 rounded-xl border border-stone-200 bg-stone-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-stone-600">
              <Bot className="size-3.5 shrink-0 text-accent-500" aria-hidden="true" />
              AI 처리 결과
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
            aria-label={`${feedback.title} 삭제`}
          >
            {deleting ? (
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="size-3.5" aria-hidden="true" />
            )}
            삭제
          </button>
        )}
      </div>

      {canChangeStatus && (
        <div
          className="mt-3 flex min-w-0 flex-wrap items-center gap-1.5 border-t border-stone-100 pt-3"
          role="group"
          aria-label={`${feedback.title} 상태 변경`}
        >
          <span className="mr-0.5 text-xs font-semibold text-stone-500">상태 변경</span>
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
