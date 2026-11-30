import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookHeart,
  CalendarHeart,
  CalendarPlus,
  Camera,
  CircleAlert,
  CircleCheck,
  Hammer,
  LoaderCircle,
  LogOut,
  NotebookPen,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { ApiError, getAvatarUrl, getGatherings, getSession, logout } from './api';
import AiChatModal from './components/AiChatModal';
import AiIcon from './components/AiIcon';
import DesiredDatesModal, { formatDesiredDate, todayDateString } from './components/DesiredDatesModal';
import FeedbackModal from './components/FeedbackModal';
import GatheringCard from './components/GatheringCard';
import GatheringDetailModal from './components/GatheringDetailModal';
import GatheringFormModal from './components/GatheringFormModal';
import IssueReportModal from './components/IssueReportModal';
import LoginView from './components/LoginView';
import MemberListModal from './components/MemberListModal';
import SettingsModal from './components/SettingsModal';
import { PHRASES } from './phrases';
import type { AuthenticatedSession, DesiredDates, Feedback, Gathering, GatheringComment } from './types';

type ToastType = 'success' | 'error';

interface Toast {
  id: number;
  message: string;
  type: ToastType;
}

type FormState = { mode: 'create' } | { mode: 'edit'; gathering: Gathering } | null;

const DEFAULT_TITLE: string = PHRASES.common.defaultAppTitle;

function normalize(text: string): string {
  return text.toLocaleLowerCase('ko-KR').normalize('NFC');
}

/** 희망일 카드에 표시할 최대 날짜 수 (최다 득표 동률도 이 수를 넘지 않음) */
const MAX_TOP_DESIRED_DATES = 5;
/** 최다 득표 동률이 아니면 표시할 기본 날짜 수 */
const BASE_TOP_DESIRED_DATES = 3;

/** 희망일(`YYYY-MM-DD`)과 오늘(로컬 날짜)의 차이로 D-Day 문구를 만든다. */
function formatDDay(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return '';
  const target = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((target - today) / 86400000);
  if (diff === 0) return PHRASES.desiredDates.dDayToday;
  return diff > 0 ? PHRASES.desiredDates.dDayBefore(diff) : '';
}

interface DesiredDateRank {
  date: string;
  names: string[];
}

/** 오늘 이후 희망일을 득표 내림차순 → 날짜 오름차순으로 정렬해 상위 날짜만 돌려준다. */
function rankDesiredDates(desiredDates: DesiredDates[]): DesiredDateRank[] {
  const today = todayDateString();
  const byDate = new Map<string, string[]>();
  for (const entry of desiredDates) {
    for (const date of entry.dates) {
      if (date < today) continue;
      const names = byDate.get(date) ?? [];
      names.push(entry.memberName);
      byDate.set(date, names);
    }
  }
  const sorted = [...byDate.entries()]
    .map(([date, names]) => ({ date, names }))
    .sort((a, b) => b.names.length - a.names.length || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const topCount = sorted[0]?.names.length ?? 0;
  return sorted
    .filter((item, index) => index < BASE_TOP_DESIRED_DATES || item.names.length === topCount)
    .slice(0, MAX_TOP_DESIRED_DATES);
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState('');
  const [session, setSession] = useState<AuthenticatedSession | null>(null);
  const [appTitle, setAppTitle] = useState(DEFAULT_TITLE);

  const [gatherings, setGatherings] = useState<Gathering[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState('');

  const [search, setSearch] = useState('');
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);

  const [detailId, setDetailId] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [desiredDatesOpen, setDesiredDatesOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'account' | 'admin'>('account');
  /** 오류 신고 대상 모달 이름 (null이면 신고 창 닫힘) */
  const [reportTarget, setReportTarget] = useState<string | null>(null);
  const [latestFeedback, setLatestFeedback] = useState<Feedback | null>(null);

  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastSeq = useRef(0);

  // ---- 토스트 ----
  const showToast = useCallback((message: string, type: ToastType = 'success') => {
    toastSeq.current += 1;
    const id = toastSeq.current;
    setToasts((prev) => [...prev.slice(-2), { id, message, type }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), type === 'error' ? 5000 : 3000);
  }, []);

  const resetToLogin = useCallback(() => {
    setSession(null);
    setGatherings([]);
    setDetailId(null);
    setForm(null);
    setSettingsOpen(false);
    setFeedbackOpen(false);
    setMembersOpen(false);
    setAiOpen(false);
    setDesiredDatesOpen(false);
    setReportTarget(null);
    setLatestFeedback(null);
    setSearch('');
    setSelectedMembers([]);
  }, []);

  // ---- 세션 ----
  const loadSession = useCallback(async () => {
    const data = await getSession();
    setAppTitle(data.appTitle || DEFAULT_TITLE);
    if (data.authenticated) {
      setSession(data);
    } else {
      resetToLogin();
    }
    return data;
  }, [resetToLogin]);

  const handleError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        resetToLogin();
        showToast(PHRASES.app.sessionExpired, 'error');
        return;
      }
      if (err instanceof ApiError && err.status === 403) {
        void loadSession().catch(() => undefined);
      }
      showToast(err instanceof Error ? err.message : PHRASES.app.requestError, 'error');
    },
    [resetToLogin, showToast, loadSession],
  );

  const boot = useCallback(async () => {
    setBooting(true);
    setBootError('');
    try {
      await loadSession();
    } catch (err) {
      setBootError(err instanceof Error ? err.message : PHRASES.app.serverUnreachable);
    } finally {
      setBooting(false);
    }
  }, [loadSession]);

  useEffect(() => {
    void boot();
  }, [boot]);

  useEffect(() => {
    document.title = appTitle;
  }, [appTitle]);

  // ---- 모임 목록 ----
  const loadGatherings = useCallback(async () => {
    setListLoading(true);
    setListError('');
    try {
      setGatherings(await getGatherings());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleError(err);
      } else {
        setListError(err instanceof Error ? err.message : PHRASES.list.loadFailed);
      }
    } finally {
      setListLoading(false);
    }
  }, [handleError]);

  const sessionMemberId = session?.me.id ?? null;
  useEffect(() => {
    if (sessionMemberId !== null) void loadGatherings();
  }, [sessionMemberId, loadGatherings]);

  // ---- 모달이 열려 있으면 배경 스크롤 잠금 ----
  const anyModalOpen =
    detailId !== null ||
    form !== null ||
    settingsOpen ||
    feedbackOpen ||
    membersOpen ||
    aiOpen ||
    desiredDatesOpen ||
    reportTarget !== null;
  useEffect(() => {
    if (!anyModalOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [anyModalOpen]);

  // ---- 파생 데이터 ----
  const totalPhotos = useMemo(() => gatherings.reduce((sum, g) => sum + g.photos.length, 0), [gatherings]);

  const activeMembers = useMemo(
    () => (session?.members.filter((m) => m.isActive && !m.isAdmin) ?? []).sort((a, b) => a.name.localeCompare(b.name, 'ko')),
    [session?.members],
  );

  const attendCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of gatherings) {
      for (const name of g.attendees) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return counts;
  }, [gatherings]);

  const filtered = useMemo(() => {
    const tokens = normalize(search).split(/\s+/).filter(Boolean);
    return gatherings.filter((g) => {
      if (!selectedMembers.every((name) => g.attendees.includes(name))) return false;
      if (tokens.length === 0) return true;
      const haystack = normalize(
        [g.place, ...(g.places ?? []).map((p) => p.name), g.title, g.memo, g.metAt, g.endedAt, ...g.menus, ...g.attendees].join('\n'),
      );
      return tokens.every((t) => haystack.includes(t));
    });
  }, [gatherings, search, selectedMembers]);

  const groupedByYear = useMemo(() => {
    const groups: { year: string; items: Gathering[] }[] = [];
    for (const g of filtered) {
      const year = g.metAt.slice(0, 4);
      const last = groups[groups.length - 1];
      if (last && last.year === year) last.items.push(g);
      else groups.push({ year, items: [g] });
    }
    return groups;
  }, [filtered]);

  const topDesiredDates = useMemo(() => rankDesiredDates(session?.desiredDates ?? []), [session?.desiredDates]);
  const desiredMemberCount = session?.desiredDates?.length ?? 0;
  const sessionDesiredDates = session?.desiredDates;
  const myDesiredDates = useMemo(
    () => sessionDesiredDates?.find((d) => d.memberId === sessionMemberId)?.dates ?? [],
    [sessionDesiredDates, sessionMemberId],
  );

  const detailGathering = detailId !== null ? (gatherings.find((g) => g.id === detailId) ?? null) : null;

  useEffect(() => {
    if (detailId !== null && !listLoading && !gatherings.some((g) => g.id === detailId)) setDetailId(null);
  }, [detailId, gatherings, listLoading]);

  // ---- 핸들러 ----
  function toggleMember(name: string) {
    setSelectedMembers((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]));
  }

  function upsertGathering(updated: Gathering) {
    setGatherings((prev) => {
      const exists = prev.some((g) => g.id === updated.id);
      const next = exists ? prev.map((g) => (g.id === updated.id ? updated : g)) : [updated, ...prev];
      return [...next].sort((a, b) => (a.metAt === b.metAt ? b.id - a.id : a.metAt < b.metAt ? 1 : -1));
    });
  }

  const handleCommentsChange = useCallback((gatheringId: number, comments: GatheringComment[]) => {
    setGatherings((prev) => prev.map((g) => (g.id === gatheringId ? { ...g, comments } : g)));
  }, []);

  async function handleLogout() {
    try {
      await logout();
    } catch {
      // 서버 오류여도 화면은 로그인으로 전환
    }
    resetToLogin();
    showToast(PHRASES.app.loggedOut);
  }

  const closeDetail = useCallback(() => setDetailId(null), []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const closeFeedback = useCallback(() => {
    setFeedbackOpen(false);
    setLatestFeedback(null);
  }, []);
  const closeMembers = useCallback(() => setMembersOpen(false), []);
  const closeAi = useCallback(() => setAiOpen(false), []);
  const closeDesiredDates = useCallback(() => setDesiredDatesOpen(false), []);
  const closeReport = useCallback(() => setReportTarget(null), []);

  const handleDesiredDatesSaved = useCallback(
    (desiredDates: DesiredDates[], message: string) => {
      setSession((prev) => (prev ? { ...prev, desiredDates } : prev));
      setDesiredDatesOpen(false);
      showToast(message);
    },
    [showToast],
  );

  const handleGeminiKeyChange = useCallback((hasGeminiKey: boolean) => {
    setSession((prev) => (prev ? { ...prev, hasGeminiKey } : prev));
  }, []);

  const handleNeedsReviewCountChange = useCallback((needsReviewCount: number) => {
    setSession((prev) => (prev && prev.needsReviewCount !== needsReviewCount ? { ...prev, needsReviewCount } : prev));
  }, []);

  const refreshMembers = useCallback(async () => {
    try {
      const data = await loadSession();
      if (!data.authenticated) showToast(PHRASES.app.loginAgain, 'error');
    } catch (err) {
      handleError(err);
    }
  }, [loadSession, handleError, showToast]);

  // ---- 렌더링 ----
  if (booting) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-paper text-stone-500">
        <LoaderCircle className="size-7 animate-spin text-accent-500" aria-hidden="true" />
        <p className="text-sm">{PHRASES.common.loading}</p>
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-paper px-6 text-center">
        <CircleAlert className="size-10 text-red-400" aria-hidden="true" />
        <p className="text-sm text-stone-600">{bootError}</p>
        <button
          type="button"
          onClick={() => void boot()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-accent-600"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          {PHRASES.common.retry}
        </button>
      </div>
    );
  }

  const toastLayer = (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`animate-toast-in pointer-events-auto flex w-full max-w-sm items-start gap-2 rounded-xl px-4 py-3 text-sm font-medium shadow-lg ${
            t.type === 'error' ? 'bg-red-600 text-white' : 'bg-ink text-white'
          }`}
          role={t.type === 'error' ? 'alert' : 'status'}
        >
          {t.type === 'error' ? (
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          ) : (
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-300" aria-hidden="true" />
          )}
          <span className="min-w-0 flex-1 break-words">{t.message}</span>
          <button
            type="button"
            onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
            className="-mr-1 shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"
            aria-label={PHRASES.app.toastClose}
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );

  if (!session) {
    return (
      <>
        <LoginView
          appTitle={appTitle}
          onLoggedIn={(data) => {
            setAppTitle(data.appTitle || DEFAULT_TITLE);
            setSession(data);
            showToast(PHRASES.app.welcome(data.me.name));
          }}
        />
        {toastLayer}
      </>
    );
  }

  const filtering = search.trim() !== '' || selectedMembers.length > 0;
  const reviewCount = session.me.isAdmin ? session.needsReviewCount : 0;
  const hasMyDesiredDates = myDesiredDates.length > 0;

  return (
    <div className="min-h-dvh bg-paper">
      {/* 상단 헤더 */}
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-paper/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center gap-1 px-3 py-3 min-[400px]:gap-1.5 min-[400px]:px-4 sm:gap-2 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 min-[400px]:gap-2">
            <BookHeart className="size-5 shrink-0 text-accent-500 min-[400px]:size-6" aria-hidden="true" />
            <h1 className="truncate text-base font-bold tracking-tight text-ink min-[400px]:text-lg">{appTitle}</h1>
          </div>
          <span className="hidden max-w-[8rem] shrink-0 items-center gap-1 truncate rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-stone-600 ring-1 ring-stone-200 min-[520px]:inline-flex">
            {session.me.avatarId ? (
              <img
                src={getAvatarUrl(session.me.avatarId)}
                alt=""
                className="size-4 shrink-0 rounded-full object-cover"
              />
            ) : (
              <UserRound className="size-3.5 shrink-0 text-accent-500" aria-hidden="true" />
            )}
            <span className="truncate">{session.me.name}</span>
          </span>
          <div className="flex shrink-0 items-center">
            <button
              type="button"
              onClick={() => setAiOpen(true)}
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-stone-600 transition hover:bg-stone-200/60 min-[400px]:size-9"
              aria-label={PHRASES.header.aiChat}
              title={PHRASES.header.aiChatTitle}
            >
              <AiIcon className="size-5" />
            </button>
            <button
              type="button"
              onClick={() => setMembersOpen(true)}
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-stone-600 transition hover:bg-stone-200/60 min-[400px]:size-9"
              aria-label={PHRASES.header.members}
              title={PHRASES.header.members}
            >
              <Users className="size-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setSettingsTab('account');
                setSettingsOpen(true);
              }}
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-stone-600 transition hover:bg-stone-200/60 min-[400px]:size-9"
              aria-label={PHRASES.header.settings}
              title={PHRASES.header.settings}
            >
              <Settings className="size-5" />
            </button>
            <button
              type="button"
              onClick={() => setFeedbackOpen(true)}
              className="relative flex size-8 shrink-0 items-center justify-center rounded-full text-stone-600 transition hover:bg-stone-200/60 min-[400px]:size-9"
              aria-label={reviewCount > 0 ? PHRASES.header.feedbackWithReviewLabel(reviewCount) : PHRASES.header.feedback}
              title={reviewCount > 0 ? PHRASES.header.feedbackWithReviewTitle(reviewCount) : PHRASES.header.feedback}
            >
              <Hammer className="size-5" />
              {reviewCount > 0 && (
                <span
                  className="pointer-events-none absolute top-0 right-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-purple-600 px-1 text-[10px] leading-none font-bold text-white ring-2 ring-paper"
                  aria-hidden="true"
                >
                  {reviewCount > 9 ? '9+' : reviewCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-stone-600 transition hover:bg-stone-200/60 min-[400px]:size-9"
              aria-label={PHRASES.header.logout}
              title={PHRASES.header.logout}
            >
              <LogOut className="size-5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setForm({ mode: 'create' })}
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent-500 py-2 pr-2.5 pl-2 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-600 min-[400px]:pr-3.5 min-[400px]:pl-2.5"
            aria-label={PHRASES.header.newGathering}
          >
            <Plus className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">{PHRASES.header.newGathering}</span>
            <span className="sm:hidden">{PHRASES.header.newGatheringShort}</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-4 pb-24 sm:px-6 sm:pt-6">
        {/* 다음 모임 희망일 */}
        <section
          className="mb-4 rounded-2xl border border-accent-200 bg-accent-50 p-4 shadow-sm"
          aria-label={PHRASES.desiredDates.cardTitle}
        >
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white text-accent-600 ring-1 ring-accent-200">
              <CalendarHeart className="size-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-bold text-accent-700">{PHRASES.desiredDates.cardTitle}</h2>
              <p className="mt-0.5 text-xs break-words text-stone-500">
                {desiredMemberCount > 0
                  ? PHRASES.desiredDates.cardSubtitle(desiredMemberCount)
                  : PHRASES.desiredDates.emptyHint}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDesiredDatesOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-accent-200 bg-white px-3 py-1.5 text-xs font-semibold text-accent-700 transition hover:bg-accent-100"
            >
              {hasMyDesiredDates ? (
                <Pencil className="size-3.5" aria-hidden="true" />
              ) : (
                <CalendarPlus className="size-3.5" aria-hidden="true" />
              )}
              {hasMyDesiredDates ? PHRASES.desiredDates.change : PHRASES.desiredDates.register}
            </button>
          </div>

          {topDesiredDates.length > 0 ? (
            <ol className="mt-3 space-y-1.5" aria-label={PHRASES.desiredDates.rankingLabel}>
              {topDesiredDates.map((item) => {
                const isTop = item.names.length === topDesiredDates[0]?.names.length;
                const dDay = formatDDay(item.date);
                return (
                  <li
                    key={item.date}
                    className="flex min-w-0 items-start gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-accent-100"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        {isTop && (
                          <span className="shrink-0 rounded-md bg-accent-500 px-1.5 py-px text-[11px] font-bold text-white">
                            {PHRASES.desiredDates.topBadge}
                          </span>
                        )}
                        <span className="text-sm font-bold text-ink">{formatDesiredDate(item.date)}</span>
                        {dDay && <span className="text-xs font-semibold text-accent-600">{dDay}</span>}
                      </div>
                      <p className="mt-0.5 text-xs break-words text-stone-500">
                        {PHRASES.desiredDates.voterNames(item.names)}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-accent-100 px-2 py-0.5 text-xs font-bold text-accent-700">
                      {PHRASES.desiredDates.voteCount(item.names.length)}
                    </span>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="mt-3 rounded-xl bg-white/70 px-3 py-3 text-center text-sm text-stone-500">
              {desiredMemberCount > 0 ? PHRASES.desiredDates.noUpcoming : PHRASES.desiredDates.empty}
            </p>
          )}
        </section>

        {/* 요약 · 검색 */}
        <section className="rounded-2xl border border-stone-200/80 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-stone-600">
            <span className="flex items-center gap-1.5">
              <NotebookPen className="size-4 text-accent-500" aria-hidden="true" />
              {PHRASES.search.totalGatherings.before}{' '}
              <strong className="text-ink">{gatherings.length}</strong>
              {PHRASES.search.totalGatherings.after}
            </span>
            <span className="flex items-center gap-1.5">
              <Camera className="size-4 text-accent-500" aria-hidden="true" />
              {PHRASES.search.totalPhotos.before} <strong className="text-ink">{totalPhotos}</strong>
              {PHRASES.search.totalPhotos.after}
            </span>
            {filtering && <span className="text-accent-600">{PHRASES.search.resultCount(filtered.length)}</span>}
          </div>

          <div className="relative mt-3">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-stone-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={PHRASES.search.placeholder}
              aria-label={PHRASES.search.inputLabel}
              className="w-full rounded-xl border border-stone-200 bg-stone-50 py-2.5 pr-10 pl-9 text-base text-ink outline-none transition placeholder:text-stone-400 focus:border-accent-400 focus:bg-white focus:ring-4 focus:ring-accent-100"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute top-1/2 right-1.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-600"
                aria-label={PHRASES.search.clearInput}
              >
                <X className="size-4" />
              </button>
            )}
          </div>

          {activeMembers.length > 0 && (
            <div className="scrollbar-thin -mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
              <button
                type="button"
                onClick={() => setSelectedMembers([])}
                aria-pressed={selectedMembers.length === 0}
                className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  selectedMembers.length === 0
                    ? 'border-ink bg-ink text-white'
                    : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                }`}
              >
                {PHRASES.search.allMembers}
              </button>
              {activeMembers.map(({ id, name }) => {
                const active = selectedMembers.includes(name);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggleMember(name)}
                    aria-pressed={active}
                    className={`inline-flex max-w-[10rem] shrink-0 items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? 'border-accent-500 bg-accent-500 text-white'
                        : 'border-stone-200 bg-white text-stone-600 hover:border-accent-300 hover:text-accent-600'
                    }`}
                  >
                    <span className="truncate">{name}</span>
                    <span className={active ? 'text-white/80' : 'text-stone-400'}>{attendCounts.get(name) ?? 0}</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 모임 목록 */}
        <section className="mt-5" aria-label={PHRASES.list.sectionLabel}>
          {listLoading && gatherings.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-20 text-stone-500">
              <LoaderCircle className="size-7 animate-spin text-accent-500" aria-hidden="true" />
              <p className="text-sm">{PHRASES.list.loading}</p>
            </div>
          ) : listError ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <CircleAlert className="size-8 text-red-400" aria-hidden="true" />
              <p className="text-sm text-stone-600">{listError}</p>
              <button
                type="button"
                onClick={() => void loadGatherings()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-100"
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                {PHRASES.common.reload}
              </button>
            </div>
          ) : gatherings.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-stone-300 bg-white/60 px-6 py-16 text-center">
              <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-accent-100 text-accent-600">
                <NotebookPen className="size-8" aria-hidden="true" />
              </div>
              <p className="text-lg font-bold text-ink">{PHRASES.list.emptyTitle}</p>
              <p className="mt-1.5 text-sm text-stone-500">{PHRASES.list.emptyDescription}</p>
              <button
                type="button"
                onClick={() => setForm({ mode: 'create' })}
                className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-accent-500 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-600"
              >
                <Plus className="size-4" aria-hidden="true" />
                {PHRASES.list.emptyAction}
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
              <Search className="size-8 text-stone-300" aria-hidden="true" />
              <p className="text-sm text-stone-600">
                {search.trim() === '' && selectedMembers.length > 1
                  ? PHRASES.list.noMatchAllMembers
                  : PHRASES.list.noMatch}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSelectedMembers([]);
                }}
                className="mt-1 text-sm font-semibold text-accent-600 hover:underline"
              >
                {PHRASES.list.resetFilters}
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {groupedByYear.map((group) => (
                <div key={group.year}>
                  <h2 className="mb-2.5 flex items-center gap-2 text-sm font-bold text-stone-500">
                    {PHRASES.list.yearHeading(group.year)}
                    <span className="h-px flex-1 bg-stone-200" aria-hidden="true" />
                    <span className="text-xs font-medium text-stone-400">{PHRASES.common.countItems(group.items.length)}</span>
                  </h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {group.items.map((g) => (
                      <GatheringCard
                        key={g.id}
                        gathering={g}
                        me={session.me}
                        onOpen={(item) => setDetailId(item.id)}
                        onCommentsChange={handleCommentsChange}
                        onToast={showToast}
                        onError={handleError}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* 모달 */}
      {detailGathering && form === null && (
        <GatheringDetailModal
          gathering={detailGathering}
          onClose={closeDetail}
          onEdit={(g) => setForm({ mode: 'edit', gathering: g })}
          onChange={upsertGathering}
          onDeleted={(id) => {
            setGatherings((prev) => prev.filter((g) => g.id !== id));
            setDetailId(null);
            showToast(PHRASES.list.deleted);
          }}
          onToast={showToast}
          onError={handleError}
          onReportIssue={(targetName) => setReportTarget(targetName)}
        />
      )}

      {form && (
        <GatheringFormModal
          gathering={form.mode === 'edit' ? form.gathering : null}
          members={session.members}
          onClose={() => setForm(null)}
          onSaved={(saved, message, type) => {
            upsertGathering(saved);
            setForm(null);
            setDetailId(saved.id);
            showToast(message, type);
          }}
          onError={handleError}
          onReportIssue={(targetName) => setReportTarget(targetName)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          me={session.me}
          appTitle={appTitle}
          members={session.members}
          hasGeminiKey={session.hasGeminiKey}
          initialTab={settingsTab}
          onClose={closeSettings}
          onAppTitleChange={setAppTitle}
          onGeminiKeyChange={handleGeminiKeyChange}
          onMembersChanged={refreshMembers}
          onToast={showToast}
          onError={handleError}
          onReportIssue={(targetName) => setReportTarget(targetName)}
        />
      )}

      {feedbackOpen && (
        <FeedbackModal
          me={session.me}
          onClose={closeFeedback}
          onToast={showToast}
          onError={handleError}
          onNeedsReviewCountChange={handleNeedsReviewCountChange}
          onReportIssue={(targetName) => setReportTarget(targetName)}
          latestFeedback={latestFeedback}
        />
      )}

      {membersOpen && (
        <MemberListModal
          me={session.me}
          members={session.members}
          gatherings={gatherings}
          onClose={closeMembers}
          onReportIssue={(targetName) => setReportTarget(targetName)}
        />
      )}

      {aiOpen && (
        <AiChatModal
          hasGeminiKey={session.hasGeminiKey}
          isAdmin={session.me.isAdmin}
          onClose={closeAi}
          onOpenSettings={() => {
            setAiOpen(false);
            setSettingsTab('admin');
            setSettingsOpen(true);
          }}
          onError={handleError}
          onReportIssue={(targetName) => setReportTarget(targetName)}
        />
      )}

      {desiredDatesOpen && (
        <DesiredDatesModal
          myDates={myDesiredDates}
          onClose={closeDesiredDates}
          onSaved={handleDesiredDatesSaved}
          onError={handleError}
          onReportIssue={(targetName) => setReportTarget(targetName)}
        />
      )}

      {reportTarget !== null && (
        <IssueReportModal
          targetName={reportTarget}
          onClose={closeReport}
          onSubmitted={(feedback) => {
            if (feedbackOpen) setLatestFeedback(feedback);
            showToast(PHRASES.issueReport.submitted);
          }}
          onError={handleError}
        />
      )}

      {toastLayer}
    </div>
  );
}
