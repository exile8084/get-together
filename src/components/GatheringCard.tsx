import { useState } from 'react';
import type { FormEvent } from 'react';
import { CalendarDays, Camera, LoaderCircle, MapPin, Send, UtensilsCrossed, X } from 'lucide-react';
import { createComment, deleteComment, getPhotoUrl } from '../api';
import { PHRASES } from '../phrases';
import type { Gathering, GatheringComment, Me } from '../types';
import { formatRating } from './StarRating';

const MAX_CARD_PLACES = 3;

const WEEKDAYS: readonly string[] = PHRASES.card.weekdays;

interface ParsedMetAt {
  year: number;
  month: number;
  day: number;
  weekday: string;
  time: string | null;
}

export function parseMetAt(metAt: string): ParsedMetAt | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(metAt);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()] ?? '';
  const time = m[4] !== undefined && m[5] !== undefined ? `${m[4]}:${m[5]}` : null;
  return { year, month, day, weekday, time };
}

/**
 * 예: `2026년 11월 28일 (토) 19:00 ~ 22:30`, 헤어진 시간만 있으면 `2026년 11월 28일 (토) ~ 22:30`,
 * 만난 시간만 있으면 `2026년 11월 28일 (토) 19:00`, 날짜만 있으면 `2026년 11월 28일 (토)`
 */
export function formatMetAt(metAt: string, endedAt?: string): string {
  const p = parseMetAt(metAt);
  if (!p) return metAt;
  const date = PHRASES.card.dateWithWeekday(p.year, p.month, p.day, p.weekday);
  const end = endedAt && /^\d{2}:\d{2}$/.test(endedAt) ? endedAt : null;
  if (end) return p.time ? `${date} ${p.time} ~ ${end}` : `${date} ~ ${end}`;
  return p.time ? `${date} ${p.time}` : date;
}

interface GatheringCardProps {
  gathering: Gathering;
  /** 로그인한 멤버 (커멘트 삭제 권한 판단용) */
  me: Pick<Me, 'id' | 'isAdmin'>;
  onOpen: (gathering: Gathering) => void;
  /** 커멘트가 추가·삭제되었을 때 (최신순 목록) */
  onCommentsChange: (gatheringId: number, comments: GatheringComment[]) => void;
  onToast: (message: string, type?: 'success' | 'error') => void;
  onError: (error: unknown) => void;
}

export default function GatheringCard({ gathering, me, onOpen, onCommentsChange, onToast, onError }: GatheringCardProps) {
  const cover = gathering.photos[0];
  const extraPhotos = gathering.photos.length - 1;
  const parsed = parseMetAt(gathering.metAt);
  const allPlaces: { key: string; name: string; isPrimary: boolean; averageRating: number | null; ratingCount: number }[] =
    gathering.places && gathering.places.length > 0
      ? gathering.places.map((p) => ({
          key: String(p.id),
          name: p.name,
          isPrimary: p.isPrimary === true,
          averageRating: p.averageRating,
          ratingCount: p.ratingCount,
        }))
      : gathering.place
        ? [{ key: 'place', name: gathering.place, isPrimary: true, averageRating: null, ratingCount: 0 }]
        : [];
  // 대표 장소를 맨 앞에 두고 나머지는 다녀간 순서를 유지한다
  const places = [...allPlaces.filter((p) => p.isPrimary), ...allPlaces.filter((p) => !p.isPrimary)];
  const coverPlace = places[0] ? PHRASES.card.coverPlaces(places[0].name, places.length - 1) : gathering.place;

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
      <button
        type="button"
        onClick={() => onOpen(gathering)}
        className="group flex w-full flex-1 flex-col text-left focus-visible:ring-4 focus-visible:ring-accent-100 focus-visible:outline-none focus-visible:ring-inset"
      >
        {cover ? (
          <div className="relative aspect-[4/3] w-full overflow-hidden bg-stone-100">
            <img
              src={getPhotoUrl(cover.id, 'thumb')}
              alt={gathering.title || gathering.place}
              loading="lazy"
              decoding="async"
              className="size-full object-cover transition duration-300 group-hover:scale-[1.03]"
            />
            {extraPhotos > 0 && (
              <span className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-sm">
                <Camera className="size-3.5" aria-hidden="true" />+{extraPhotos}
              </span>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-3 border-b border-accent-100 bg-linear-to-br from-accent-50 to-amber-50 px-4 py-4">
            <div className="flex size-14 shrink-0 flex-col items-center justify-center rounded-xl bg-white text-accent-600 shadow-sm">
              {parsed ? (
                <>
                  <span className="text-[11px] leading-none font-medium text-accent-500">{PHRASES.card.month(parsed.month)}</span>
                  <span className="mt-0.5 text-xl leading-none font-bold">{parsed.day}</span>
                </>
              ) : (
                <CalendarDays className="size-6" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-accent-600">
                {parsed ? PHRASES.card.yearWeekday(parsed.year, parsed.weekday) : gathering.metAt}
              </p>
              <p className="mt-0.5 truncate font-semibold text-ink">{coverPlace}</p>
            </div>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col gap-2.5 p-4">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-medium text-stone-500">
              <CalendarDays className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{formatMetAt(gathering.metAt, gathering.endedAt)}</span>
            </p>
            {gathering.title && (
              <h3 className="mt-1.5 line-clamp-2 text-base font-bold text-ink">{gathering.title}</h3>
            )}
            {places.length > 0 && (
              <ul className="mt-1 space-y-0.5" aria-label={PHRASES.card.places}>
                {places.slice(0, MAX_CARD_PLACES).map((place) => (
                  <li key={place.key} className="flex min-w-0 items-center gap-1.5 text-sm text-stone-700">
                    <MapPin className="size-4 shrink-0 text-accent-500" aria-hidden="true" />
                    {places.length > 1 && place.isPrimary && (
                      <span className="shrink-0 rounded bg-accent-100 px-1 py-px text-[10px] font-bold text-accent-700">
                        {PHRASES.card.primaryPlace}
                      </span>
                    )}
                    <span className="min-w-0 truncate">{place.name}</span>
                    {place.averageRating !== null && (
                      <span
                        className="shrink-0 text-xs font-semibold text-amber-600"
                        aria-label={PHRASES.rating.averageLabel(formatRating(place.averageRating), place.ratingCount)}
                      >
                        {PHRASES.rating.average(formatRating(place.averageRating), place.ratingCount)}
                      </span>
                    )}
                  </li>
                ))}
                {places.length > MAX_CARD_PLACES && (
                  <li className="pl-5.5 text-xs text-stone-500">{PHRASES.card.morePlaces(places.length - MAX_CARD_PLACES)}</li>
                )}
              </ul>
            )}
          </div>

          {gathering.attendees.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label={PHRASES.card.attendees}>
              {gathering.attendees.slice(0, 8).map((name) => (
                <li
                  key={name}
                  className="max-w-full truncate rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700"
                >
                  {name}
                </li>
              ))}
              {gathering.attendees.length > 8 && (
                <li className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs text-stone-500">
                  +{gathering.attendees.length - 8}
                </li>
              )}
            </ul>
          )}

          {gathering.menus.length > 0 && (
            <ul className="flex flex-wrap items-center gap-1.5" aria-label={PHRASES.card.menus}>
              <li aria-hidden="true">
                <UtensilsCrossed className="size-3.5 text-accent-500" />
              </li>
              {gathering.menus.slice(0, 6).map((menu) => (
                <li
                  key={menu}
                  className="max-w-full truncate rounded-md bg-accent-50 px-2 py-0.5 text-xs font-medium text-accent-700"
                >
                  #{menu}
                </li>
              ))}
              {gathering.menus.length > 6 && (
                <li className="text-xs text-stone-500">{PHRASES.card.moreMenus(gathering.menus.length - 6)}</li>
              )}
            </ul>
          )}

          {gathering.memo && (
            <p className="line-clamp-2 text-sm leading-relaxed whitespace-pre-line text-stone-500">
              {gathering.memo}
            </p>
          )}
        </div>
      </button>
      <CardComments
        gatheringId={gathering.id}
        comments={gathering.comments ?? []}
        me={me}
        onCommentsChange={onCommentsChange}
        onToast={onToast}
        onError={onError}
      />
    </article>
  );
}

const MAX_COMMENT_LEN = 500;
const COLLAPSED_COMMENTS = 3;

/** ISO 시각을 로컬 `M/D HH:MM`으로 표시한다. */
function formatCommentTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return PHRASES.comment.time(d.getMonth() + 1, d.getDate(), pad(d.getHours()), pad(d.getMinutes()));
}

interface CardCommentsProps {
  gatheringId: number;
  /** 최신순 */
  comments: GatheringComment[];
  me: Pick<Me, 'id' | 'isAdmin'>;
  onCommentsChange: (gatheringId: number, comments: GatheringComment[]) => void;
  onToast: (message: string, type?: 'success' | 'error') => void;
  onError: (error: unknown) => void;
}

/** 모임 카드 하단 커멘트: 입력창 아래에 최신 커멘트부터 표시한다. */
function CardComments({ gatheringId, comments, me, onCommentsChange, onToast, onError }: CardCommentsProps) {
  const [content, setContent] = useState('');
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);

  const visible = expanded ? comments : comments.slice(0, COLLAPSED_COMMENTS);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (sending) return;
    const trimmed = content.trim();
    if (trimmed === '') return;
    if (Array.from(trimmed).length > MAX_COMMENT_LEN) {
      onToast(PHRASES.comment.tooLong(MAX_COMMENT_LEN), 'error');
      return;
    }
    setSending(true);
    try {
      const comment = await createComment(gatheringId, trimmed);
      onCommentsChange(gatheringId, [comment, ...comments.filter((c) => c.id !== comment.id)]);
      setContent('');
    } catch (err) {
      onError(err);
    } finally {
      setSending(false);
    }
  }

  async function handleDelete(comment: GatheringComment) {
    if (deletingId !== null) return;
    if (!window.confirm(PHRASES.comment.deleteConfirm)) return;
    setDeletingId(comment.id);
    try {
      await deleteComment(comment.id);
      onCommentsChange(
        gatheringId,
        comments.filter((c) => c.id !== comment.id),
      );
      onToast(PHRASES.comment.deleted);
    } catch (err) {
      onError(err);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div
      className="min-w-0 border-t border-stone-100 px-4 pt-3 pb-3.5"
      onClick={(e) => e.stopPropagation()}
      aria-label={PHRASES.comment.sectionLabel}
      role="group"
    >
      <form onSubmit={handleSubmit} className="flex min-w-0 gap-1.5">
        <input
          type="text"
          value={content}
          maxLength={MAX_COMMENT_LEN}
          onChange={(e) => setContent(e.target.value)}
          onClick={(e) => e.stopPropagation()}
          placeholder={PHRASES.comment.inputPlaceholder}
          aria-label={PHRASES.comment.inputLabel}
          disabled={sending}
          className="min-w-0 flex-1 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 text-base text-ink outline-none transition placeholder:text-stone-400 focus:border-accent-400 focus:bg-white focus:ring-2 focus:ring-accent-100 disabled:opacity-60 sm:text-sm"
        />
        <button
          type="submit"
          onClick={(e) => e.stopPropagation()}
          disabled={sending || content.trim() === ''}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-accent-500 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-accent-600 disabled:opacity-50"
          aria-label={sending ? PHRASES.comment.sending : PHRASES.comment.send}
        >
          {sending ? (
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="size-3.5" aria-hidden="true" />
          )}
          <span>{PHRASES.comment.send}</span>
        </button>
      </form>

      {visible.length > 0 && (
        <ul className="mt-2.5 space-y-1.5">
          {visible.map((c) => {
            const canDelete = c.createdBy === me.id || me.isAdmin;
            return (
              <li key={c.id} className="flex min-w-0 items-start gap-1.5 text-sm leading-snug">
                <span className="max-w-[6rem] shrink-0 truncate font-semibold text-stone-700">{c.createdByName}</span>
                <span className="min-w-0 flex-1 break-words whitespace-pre-line text-stone-600">{c.content}</span>
                <time dateTime={c.createdAt} className="shrink-0 pt-px text-[11px] text-stone-400">
                  {formatCommentTime(c.createdAt)}
                </time>
                {canDelete && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDelete(c);
                    }}
                    disabled={deletingId !== null}
                    className="-mr-1 flex size-5 shrink-0 items-center justify-center rounded text-stone-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                    aria-label={PHRASES.comment.delete}
                    title={PHRASES.comment.delete}
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {comments.length > COLLAPSED_COMMENTS && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded((v) => !v);
          }}
          className="mt-1.5 text-xs font-semibold text-accent-600 hover:underline"
        >
          {expanded ? PHRASES.comment.collapse : PHRASES.comment.showAll(comments.length)}
        </button>
      )}
    </div>
  );
}
