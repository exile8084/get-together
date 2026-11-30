import { CalendarDays, Camera, MapPin, UtensilsCrossed } from 'lucide-react';
import { getPhotoUrl } from '../api';
import { PHRASES } from '../phrases';
import type { Gathering } from '../types';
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
  onOpen: (gathering: Gathering) => void;
}

export default function GatheringCard({ gathering, onOpen }: GatheringCardProps) {
  const cover = gathering.photos[0];
  const extraPhotos = gathering.photos.length - 1;
  const parsed = parseMetAt(gathering.metAt);
  const places: { key: string; name: string; averageRating: number | null; ratingCount: number }[] =
    gathering.places && gathering.places.length > 0
      ? gathering.places.map((p) => ({ key: String(p.id), name: p.name, averageRating: p.averageRating, ratingCount: p.ratingCount }))
      : gathering.place
        ? [{ key: 'place', name: gathering.place, averageRating: null, ratingCount: 0 }]
        : [];
  const coverPlace = places[0] ? PHRASES.card.coverPlaces(places[0].name, places.length - 1) : gathering.place;

  return (
    <article className="min-w-0">
      <button
        type="button"
        onClick={() => onOpen(gathering)}
        className="group flex h-full w-full flex-col overflow-hidden rounded-2xl border border-stone-200/80 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-4 focus-visible:ring-accent-100 focus-visible:outline-none"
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
    </article>
  );
}
