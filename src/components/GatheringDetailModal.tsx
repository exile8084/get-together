import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  ImagePlus,
  LoaderCircle,
  MapPin,
  Pencil,
  Trash2,
  UserRound,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { ApiError, deleteGathering, deletePhoto, getPhotoUrl, ratePlace, uploadPhoto } from '../api';
import { PHRASES } from '../phrases';
import type { Gathering, GatheringPlace, Photo } from '../types';
import { formatMetAt } from './GatheringCard';
import { ReportIssueButton } from './IssueReportModal';
import StarRating, { formatRating } from './StarRating';

interface GatheringDetailModalProps {
  gathering: Gathering;
  onClose: () => void;
  onEdit: (gathering: Gathering) => void;
  onChange: (gathering: Gathering) => void;
  onDeleted: (id: number) => void;
  onToast: (message: string, type?: 'success' | 'error') => void;
  onError: (error: unknown) => void;
  /** 헤더의 오류 신고 버튼을 눌렀을 때 */
  onReportIssue: (targetName: string) => void;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatIsoDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface UploadState {
  done: number;
  total: number;
  current: number;
}

export default function GatheringDetailModal({
  gathering,
  onClose,
  onEdit,
  onChange,
  onDeleted,
  onToast,
  onError,
  onReportIssue,
}: GatheringDetailModalProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [upload, setUpload] = useState<UploadState | null>(null);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [ratingSave, setRatingSave] = useState<{ placeId: number; value: number | null } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const gatheringRef = useRef(gathering);
  gatheringRef.current = gathering;

  const photos = gathering.photos;
  const places = gathering.places ?? [];
  const busy = upload !== null || deleting;

  useEffect(() => {
    if (lightboxIndex !== null && lightboxIndex >= photos.length) {
      setLightboxIndex(photos.length > 0 ? photos.length - 1 : null);
    }
  }, [lightboxIndex, photos.length]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && lightboxIndex === null && !busy) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIndex, busy, onClose]);

  async function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    setUpload({ done: 0, total: files.length, current: 0 });
    let success = 0;
    const failures: string[] = [];
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      if (!file) continue;
      setUpload({ done: i, total: files.length, current: 0 });
      try {
        const photo = await uploadPhoto(gathering.id, file, (ratio) =>
          setUpload({ done: i, total: files.length, current: ratio }),
        );
        success += 1;
        const latest = gatheringRef.current;
        onChange({ ...latest, photos: [...latest.photos, photo] });
      } catch (err) {
        failures.push(err instanceof Error ? err.message : PHRASES.common.uploadFailed(file.name));
        if (err instanceof ApiError && err.status === 401) {
          onError(err);
          break;
        }
      }
    }
    setUpload(null);
    if (failures.length === 0) {
      onToast(PHRASES.detail.photosAdded(success));
    } else {
      onToast(PHRASES.detail.photosPartiallyAdded(success, failures.length, failures[0] ?? ''), 'error');
    }
  }

  async function handleDeletePhoto(photo: Photo) {
    if (!window.confirm(PHRASES.detail.deletePhotoConfirm)) return;
    setDeletingPhotoId(photo.id);
    try {
      await deletePhoto(photo.id);
      const latest = gatheringRef.current;
      onChange({ ...latest, photos: latest.photos.filter((p) => p.id !== photo.id) });
      onToast(PHRASES.detail.photoDeleted);
    } catch (err) {
      onError(err);
    } finally {
      setDeletingPhotoId(null);
    }
  }

  async function handleRate(place: GatheringPlace, value: number | null) {
    if (ratingSave !== null) return;
    setRatingSave({ placeId: place.id, value });
    try {
      const updated = await ratePlace(place.id, value);
      const latest = gatheringRef.current;
      onChange({ ...latest, places: updated.places });
      onToast(value === null ? PHRASES.rating.cleared(place.name) : PHRASES.rating.saved(place.name, formatRating(value)));
    } catch (err) {
      onError(err);
    } finally {
      setRatingSave(null);
    }
  }

  async function handleDeleteGathering() {
    const label = gathering.title || gathering.place;
    if (!window.confirm(PHRASES.detail.deleteConfirm(label, photos.length))) return;
    setDeleting(true);
    try {
      await deleteGathering(gathering.id);
      onDeleted(gathering.id);
    } catch (err) {
      onError(err);
      setDeleting(false);
    }
  }

  const uploadPercent = upload ? Math.round(((upload.done + upload.current) / upload.total) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-stone-900/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="gathering-detail-title"
    >
      <div className="animate-sheet-in flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-paper shadow-xl sm:rounded-3xl">
        {/* 헤더 */}
        <div className="flex shrink-0 items-start gap-3 border-b border-stone-200 bg-white px-4 py-3.5 sm:px-6">
          <div className="min-w-0 flex-1">
            <p className="flex items-start gap-1.5 text-xs font-medium text-accent-600">
              <CalendarDays className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">{formatMetAt(gathering.metAt, gathering.endedAt)}</span>
            </p>
            <h2 id="gathering-detail-title" className="mt-1 text-lg font-bold break-words text-ink">
              {gathering.title || gathering.place}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <ReportIssueButton onClick={() => onReportIssue(PHRASES.detail.title)} />
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="-mr-1 flex size-9 shrink-0 items-center justify-center rounded-full text-stone-500 transition hover:bg-stone-100 disabled:opacity-40"
              aria-label={PHRASES.common.close}
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        {/* 본문 */}
        <div className="scrollbar-thin min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
          <section className="space-y-3 rounded-2xl border border-stone-200/80 bg-white p-4">
            {places.length === 0 && (
              <p className="flex items-start gap-2 text-sm text-stone-700">
                <MapPin className="mt-0.5 size-4 shrink-0 text-accent-500" aria-hidden="true" />
                <span className="min-w-0 break-words">{gathering.place}</span>
              </p>
            )}
            {places.length > 0 && (
              <div className="min-w-0">
                <h3 className="mb-2 text-xs font-semibold text-stone-500">{PHRASES.rating.sectionTitle}</h3>
                <ol className="space-y-2.5">
                  {places.map((place, index) => {
                    const saving = ratingSave !== null && ratingSave.placeId === place.id;
                    const myValue = ratingSave !== null && ratingSave.placeId === place.id ? ratingSave.value : place.myRating;
                    return (
                      <li key={place.id} className="min-w-0 rounded-xl border border-stone-100 bg-stone-50/60 p-3">
                        <div className="flex min-w-0 items-start gap-2">
                          {places.length > 1 ? (
                            <span className="mt-px flex size-5 shrink-0 items-center justify-center rounded-full bg-accent-500 text-[11px] font-bold text-white">
                              {PHRASES.form.placeOrder(index + 1)}
                            </span>
                          ) : (
                            <MapPin className="mt-0.5 size-4 shrink-0 text-accent-500" aria-hidden="true" />
                          )}
                          <p className="min-w-0 flex-1 text-sm font-semibold break-words text-stone-800">
                            {places.length > 1 && place.isPrimary && (
                              <span className="mr-1.5 inline-block rounded-md bg-accent-100 px-1.5 py-px align-[1px] text-[11px] font-bold whitespace-nowrap text-accent-700">
                                {PHRASES.card.primaryPlace}
                              </span>
                            )}
                            {place.name}
                            {place.averageRating !== null ? (
                              <span
                                className="ml-1.5 inline-block text-xs font-semibold whitespace-nowrap text-amber-600"
                                aria-label={PHRASES.rating.averageLabel(formatRating(place.averageRating), place.ratingCount)}
                              >
                                {PHRASES.rating.average(formatRating(place.averageRating), place.ratingCount)}
                              </span>
                            ) : (
                              <span className="ml-1.5 inline-block text-xs font-normal whitespace-nowrap text-stone-400">
                                {PHRASES.rating.noRating}
                              </span>
                            )}
                          </p>
                        </div>

                        <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                          <StarRating
                            value={myValue}
                            onChange={(v) => handleRate(place, v)}
                            disabled={ratingSave !== null}
                            label={PHRASES.rating.inputLabel(place.name)}
                          />
                          <span className="text-xs text-stone-500" aria-live="polite">
                            {saving ? (
                              <span className="inline-flex items-center gap-1">
                                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                                {PHRASES.rating.saving}
                              </span>
                            ) : myValue !== null ? (
                              `${PHRASES.rating.myRating} ${PHRASES.rating.myRatingValue(formatRating(myValue))}`
                            ) : (
                              PHRASES.rating.notRated
                            )}
                          </span>
                          {!saving && place.myRating !== null && (
                            <button
                              type="button"
                              onClick={() => handleRate(place, null)}
                              disabled={ratingSave !== null}
                              className="rounded-full px-2 py-0.5 text-xs font-medium text-stone-500 underline-offset-2 transition hover:bg-stone-200/70 hover:text-stone-700 disabled:opacity-50"
                              aria-label={PHRASES.rating.clearLabel(place.name)}
                            >
                              {PHRASES.rating.clear}
                            </button>
                          )}
                        </div>

                        {place.ratings.length > 0 && (
                          <ul className="mt-2 flex min-w-0 flex-wrap gap-1.5" aria-label={PHRASES.rating.ratersLabel(place.name)}>
                            {place.ratings.map((r) => (
                              <li
                                key={r.memberId}
                                className="inline-flex max-w-full items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs text-stone-600 ring-1 ring-stone-200"
                              >
                                <span className="truncate font-medium">{r.memberName}</span>
                                <span className="shrink-0 font-semibold text-amber-600">
                                  {PHRASES.rating.memberRating(formatRating(r.rating))}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}

            {gathering.attendees.length > 0 && (
              <div className="flex items-start gap-2">
                <Users className="mt-1 size-4 shrink-0 text-accent-500" aria-hidden="true" />
                <ul className="flex min-w-0 flex-wrap gap-1.5" aria-label={PHRASES.card.attendees}>
                  {gathering.attendees.map((name) => (
                    <li
                      key={name}
                      className="max-w-full truncate rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-700"
                    >
                      {name}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {gathering.menus.length > 0 && (
              <div className="flex items-start gap-2">
                <UtensilsCrossed className="mt-1 size-4 shrink-0 text-accent-500" aria-hidden="true" />
                <ul className="flex min-w-0 flex-wrap gap-1.5" aria-label={PHRASES.card.menus}>
                  {gathering.menus.map((menu) => (
                    <li
                      key={menu}
                      className="max-w-full truncate rounded-md bg-accent-50 px-2 py-1 text-xs font-medium text-accent-700"
                    >
                      #{menu}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {gathering.memo && (
              <p className="border-t border-stone-100 pt-3 text-sm leading-relaxed break-words whitespace-pre-wrap text-stone-700">
                {gathering.memo}
              </p>
            )}
          </section>

          {/* 사진 갤러리 */}
          <section className="mt-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-stone-700">
                {PHRASES.detail.photos} <span className="text-stone-400">{photos.length}</span>
              </h3>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-full bg-accent-500 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-accent-600 disabled:opacity-50"
              >
                <ImagePlus className="size-3.5" aria-hidden="true" />
                {PHRASES.detail.addPhotos}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.heic,.heif"
                multiple
                className="hidden"
                onChange={handleFiles}
              />
            </div>

            {upload && (
              <div className="mb-3 rounded-xl border border-accent-100 bg-accent-50 px-3 py-2.5" aria-live="polite">
                <div className="flex items-center justify-between gap-2 text-xs font-medium text-accent-700">
                  <span className="flex items-center gap-1.5">
                    <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                    {PHRASES.detail.uploading(Math.min(upload.done + 1, upload.total), upload.total)}
                  </span>
                  <span>{uploadPercent}%</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-accent-100">
                  <div
                    className="h-full rounded-full bg-accent-500 transition-[width] duration-200"
                    style={{ width: `${uploadPercent}%` }}
                  />
                </div>
              </div>
            )}

            {photos.length === 0 ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={busy}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-stone-300 bg-white py-8 text-sm text-stone-500 transition hover:border-accent-300 hover:text-accent-600"
              >
                <ImagePlus className="size-6" aria-hidden="true" />
                {PHRASES.detail.noPhotos}
              </button>
            ) : (
              <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 sm:gap-2">
                {photos.map((photo, index) => (
                  <li key={photo.id} className="group relative aspect-square overflow-hidden rounded-xl bg-stone-200">
                    <button
                      type="button"
                      onClick={() => setLightboxIndex(index)}
                      className="size-full"
                      aria-label={PHRASES.detail.viewPhoto(index + 1)}
                    >
                      <img
                        src={getPhotoUrl(photo.id, 'thumb')}
                        alt={photo.caption || photo.originalName}
                        loading="lazy"
                        decoding="async"
                        className="size-full object-cover transition group-hover:scale-[1.04]"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePhoto(photo)}
                      disabled={busy || deletingPhotoId !== null}
                      className="absolute top-1 right-1 flex size-7 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition hover:bg-red-600 disabled:opacity-50"
                      aria-label={PHRASES.detail.deletePhoto}
                    >
                      {deletingPhotoId === photo.id ? (
                        <LoaderCircle className="size-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="size-3.5" />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 작성 정보 */}
          <section className="mt-4 space-y-1 text-xs text-stone-400">
            {gathering.createdByName && (
              <p className="flex items-center gap-1.5">
                <UserRound className="size-3.5 shrink-0" aria-hidden="true" />
                {PHRASES.detail.createdBy(gathering.createdByName)}
                {formatIsoDateTime(gathering.createdAt) && ` · ${formatIsoDateTime(gathering.createdAt)}`}
              </p>
            )}
            {gathering.updatedByName && gathering.updatedAt !== gathering.createdAt && (
              <p className="flex items-center gap-1.5">
                <Pencil className="size-3.5 shrink-0" aria-hidden="true" />
                {PHRASES.detail.updatedBy(gathering.updatedByName)}
                {formatIsoDateTime(gathering.updatedAt) && ` · ${formatIsoDateTime(gathering.updatedAt)}`}
              </p>
            )}
          </section>
        </div>

        {/* 하단 버튼 */}
        <div className="flex shrink-0 gap-2 border-t border-stone-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
          <button
            type="button"
            onClick={handleDeleteGathering}
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
          >
            {deleting ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="size-4" aria-hidden="true" />
            )}
            {PHRASES.common.delete}
          </button>
          <button
            type="button"
            onClick={() => onEdit(gathering)}
            disabled={busy}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:opacity-50"
          >
            <Pencil className="size-4" aria-hidden="true" />
            {PHRASES.detail.edit}
          </button>
        </div>
      </div>

      {lightboxIndex !== null && photos[lightboxIndex] && (
        <Lightbox
          photos={photos}
          index={lightboxIndex}
          onIndexChange={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </div>
  );
}

interface LightboxProps {
  photos: Photo[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}

function Lightbox({ photos, index, onIndexChange, onClose }: LightboxProps) {
  const photo = photos[index];
  const total = photos.length;
  const touchStartX = useRef<number | null>(null);
  const [loaded, setLoaded] = useState(false);

  const prev = useCallback(() => {
    if (total > 1) onIndexChange((index - 1 + total) % total);
  }, [index, total, onIndexChange]);

  const next = useCallback(() => {
    if (total > 1) onIndexChange((index + 1) % total);
  }, [index, total, onIndexChange]);

  useEffect(() => {
    setLoaded(false);
  }, [photo?.id]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      } else if (event.key === 'ArrowLeft') {
        prev();
      } else if (event.key === 'ArrowRight') {
        next();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prev, next, onClose]);

  if (!photo) return null;

  const resolution = photo.width > 0 && photo.height > 0 ? `${photo.width} × ${photo.height}` : PHRASES.lightbox.noResolution;

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex flex-col bg-black/95 text-white"
      role="dialog"
      aria-modal="true"
      aria-label={PHRASES.lightbox.label}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))]">
        <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium tabular-nums">
          {index + 1} / {total}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="flex size-10 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20"
          aria-label={PHRASES.common.close}
        >
          <X className="size-5" />
        </button>
      </div>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-2"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const start = touchStartX.current;
          const end = e.changedTouches[0]?.clientX;
          touchStartX.current = null;
          if (start === null || end === undefined) return;
          const dx = end - start;
          if (Math.abs(dx) > 50) {
            if (dx > 0) prev();
            else next();
          }
        }}
      >
        {!loaded && (
          <LoaderCircle className="absolute size-8 animate-spin text-white/50" aria-hidden="true" />
        )}
        <img
          key={photo.id}
          src={getPhotoUrl(photo.id, 'thumb')}
          alt={photo.caption || photo.originalName}
          onLoad={() => setLoaded(true)}
          onError={() => setLoaded(true)}
          className={`max-h-full max-w-full object-contain transition-opacity duration-200 select-none ${loaded ? 'opacity-100' : 'opacity-0'}`}
          draggable={false}
        />

        {total > 1 && (
          <>
            <button
              type="button"
              onClick={prev}
              className="absolute top-1/2 left-2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 transition hover:bg-black/60 sm:left-4"
              aria-label={PHRASES.lightbox.prev}
            >
              <ChevronLeft className="size-6" />
            </button>
            <button
              type="button"
              onClick={next}
              className="absolute top-1/2 right-2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 transition hover:bg-black/60 sm:right-4"
              aria-label={PHRASES.lightbox.next}
            >
              <ChevronRight className="size-6" />
            </button>
          </>
        )}
      </div>

      <div className="px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-2xl flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 text-xs text-white/70">
            <p className="truncate font-medium text-white/90">{photo.originalName}</p>
            <p className="mt-0.5">
              {PHRASES.lightbox.originalInfo(resolution, formatFileSize(photo.fileSize))}
              {photo.uploadedByName && ` · ${photo.uploadedByName}`}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <a
              href={getPhotoUrl(photo.id, 'original')}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-sm font-medium transition hover:bg-white/20 sm:flex-none"
            >
              <ExternalLink className="size-4" aria-hidden="true" />
              {PHRASES.lightbox.viewOriginal}
            </a>
            <a
              href={getPhotoUrl(photo.id, 'original', true)}
              download={photo.originalName}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent-500 px-3.5 py-2 text-sm font-semibold transition hover:bg-accent-600 sm:flex-none"
            >
              <Download className="size-4" aria-hidden="true" />
              {PHRASES.lightbox.downloadOriginal}
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
