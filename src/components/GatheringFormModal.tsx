import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Check, Image as ImageIcon, ImagePlus, LoaderCircle, Plus, Star, Undo2, UserPlus, X } from 'lucide-react';
import { ApiError, MAX_ORIGINAL_BYTES, createGathering, deletePhoto, getPhotoUrl, updateGathering, uploadPhoto } from '../api';
import { PHRASES } from '../phrases';
import type { Gathering, GatheringInput, Member, Photo } from '../types';
import { ReportIssueButton } from './IssueReportModal';

interface GatheringFormModalProps {
  /** 수정할 모임 (없으면 새 모임 작성) */
  gathering: Gathering | null;
  members: Member[];
  onClose: () => void;
  onSaved: (gathering: Gathering, message: string, type: 'success' | 'error') => void;
  onError: (error: unknown) => void;
  /** 헤더의 오류 신고 버튼을 눌렀을 때 */
  onReportIssue: (targetName: string) => void;
}

interface PendingFile {
  key: string;
  file: File;
  previewUrl: string;
}

const MAX_ATTENDEE_LEN = 30;
const MAX_MENU_LEN = 50;
const MAX_LIST_COUNT = 50;
const MAX_PLACES = 20;
const MAX_PLACE_LEN = 100;

interface PlaceDraft {
  key: string;
  /** 기존 장소 id (새 장소는 undefined) */
  id?: number;
  name: string;
  /** 대표 장소 여부 */
  isPrimary: boolean;
}

let placeSeq = 0;

function newPlaceDraft(name = '', id?: number, isPrimary = false): PlaceDraft {
  placeSeq += 1;
  return id === undefined ? { key: `pl${placeSeq}`, name, isPrimary } : { key: `pl${placeSeq}`, id, name, isPrimary };
}

/** 대표 장소가 정확히 1곳이 되도록 맞춘다. (지정이 없으면 첫 번째 장소) */
function normalizePrimary(list: PlaceDraft[]): PlaceDraft[] {
  const primaryIndex = Math.max(0, list.findIndex((p) => p.isPrimary));
  return list.map((p, i) => (p.isPrimary === (i === primaryIndex) ? p : { ...p, isPrimary: i === primaryIndex }));
}

function initialPlaces(gathering: Gathering | null): PlaceDraft[] {
  if (gathering?.places && gathering.places.length > 0) {
    return normalizePrimary(gathering.places.map((p) => newPlaceDraft(p.name, p.id, p.isPrimary === true)));
  }
  return [newPlaceDraft(gathering?.place ?? '', undefined, true)];
}

function todayString(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function splitMetAt(metAt: string): { date: string; time: string } {
  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?$/.exec(metAt);
  if (!m) return { date: todayString(), time: '' };
  return { date: m[1] ?? todayString(), time: m[2] ?? '' };
}

function addUnique(list: string[], items: string[], maxLen: number): string[] {
  const out = [...list];
  for (const raw of items) {
    const item = Array.from(raw.trim()).slice(0, maxLen).join('');
    if (item === '' || out.includes(item)) continue;
    if (out.length >= MAX_LIST_COUNT) break;
    out.push(item);
  }
  return out;
}

let pendingSeq = 0;

export default function GatheringFormModal({ gathering, members, onClose, onSaved, onError, onReportIssue }: GatheringFormModalProps) {
  const isEdit = gathering !== null;
  const initial = useMemo(() => splitMetAt(gathering?.metAt ?? ''), [gathering]);

  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [endTime, setEndTime] = useState(() =>
    /^\d{2}:\d{2}$/.test(gathering?.endedAt ?? '') ? (gathering?.endedAt ?? '') : '',
  );
  const [places, setPlaces] = useState<PlaceDraft[]>(() => initialPlaces(gathering));
  const placeListRef = useRef<HTMLOListElement>(null);
  const [title, setTitle] = useState(gathering?.title ?? '');
  const [attendees, setAttendees] = useState<string[]>(gathering?.attendees ?? []);
  const [attendeeInput, setAttendeeInput] = useState('');
  const [menus, setMenus] = useState<string[]>(gathering?.menus ?? []);
  const [menuInput, setMenuInput] = useState('');
  const [memo, setMemo] = useState(gathering?.memo ?? '');
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [removedPhotoIds, setRemovedPhotoIds] = useState<Set<string>>(() => new Set());
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef<PendingFile[]>([]);
  pendingRef.current = pendingFiles;

  // 관리자는 후보에서 제외한다. 기록에 이미 있는 이름은 아래 guestAttendees로 계속 표시된다.
  const memberNames = useMemo(() => members.filter((m) => m.isActive && !m.isAdmin).map((m) => m.name), [members]);
  const guestAttendees = attendees.filter((name) => !memberNames.includes(name));
  const existingPhotos: Photo[] = gathering?.photos ?? [];

  // 모달이 닫힐 때 미리보기 URL 해제
  useEffect(() => {
    return () => {
      for (const p of pendingRef.current) URL.revokeObjectURL(p.previewUrl);
    };
  }, []);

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

  // ---- 장소 ----
  function changePlace(key: string, name: string) {
    markDirty();
    setPlaces((prev) => prev.map((p) => (p.key === key ? { ...p, name } : p)));
  }

  function addPlace() {
    if (places.length >= MAX_PLACES) {
      setError(PHRASES.form.placeLimitReached(MAX_PLACES));
      return;
    }
    markDirty();
    setPlaces((prev) => [...prev, newPlaceDraft()]);
    // 새로 추가한 입력창으로 포커스 이동
    window.setTimeout(() => {
      const inputs = placeListRef.current?.querySelectorAll('input');
      inputs?.[inputs.length - 1]?.focus();
    }, 0);
  }

  function removePlace(key: string) {
    if (places.length <= 1) return;
    markDirty();
    // 대표 장소를 삭제하면 남은 첫 번째 장소가 대표 장소가 된다
    setPlaces((prev) => normalizePrimary(prev.filter((p) => p.key !== key)));
  }

  function setPrimaryPlace(key: string) {
    markDirty();
    setPlaces((prev) => prev.map((p) => (p.isPrimary === (p.key === key) ? p : { ...p, isPrimary: p.key === key })));
  }

  // ---- 참석자 ----
  function toggleMember(name: string) {
    markDirty();
    setAttendees((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : addUnique(prev, [name], MAX_ATTENDEE_LEN)));
  }

  function addGuest() {
    const value = attendeeInput.trim();
    if (value === '') return;
    markDirty();
    setAttendees((prev) => addUnique(prev, value.split(','), MAX_ATTENDEE_LEN));
    setAttendeeInput('');
  }

  function removeAttendee(name: string) {
    markDirty();
    setAttendees((prev) => prev.filter((n) => n !== name));
  }

  // ---- 메뉴 ----
  function commitMenus(raw: string) {
    const parts = raw.split(/[,，]/);
    if (parts.every((p) => p.trim() === '')) return;
    markDirty();
    setMenus((prev) => addUnique(prev, parts, MAX_MENU_LEN));
  }

  function handleMenuChange(value: string) {
    if (/[,，]/.test(value)) {
      const parts = value.split(/[,，]/);
      const last = parts.pop() ?? '';
      commitMenus(parts.join(','));
      setMenuInput(last);
    } else {
      setMenuInput(value);
    }
  }

  function handleMenuKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      commitMenus(menuInput);
      setMenuInput('');
    } else if (event.key === 'Backspace' && menuInput === '' && menus.length > 0) {
      markDirty();
      setMenus((prev) => prev.slice(0, -1));
    }
  }

  function handleGuestKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      addGuest();
    }
  }

  // ---- 사진 ----
  function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    const tooLarge = files.filter((f) => f.size > MAX_ORIGINAL_BYTES);
    const accepted = files.filter((f) => f.size <= MAX_ORIGINAL_BYTES);
    if (tooLarge.length > 0) {
      setError(PHRASES.form.tooLargeExcluded(tooLarge.length));
    }
    if (accepted.length === 0) return;
    markDirty();
    setPendingFiles((prev) => [
      ...prev,
      ...accepted.map((file) => {
        pendingSeq += 1;
        return { key: `p${pendingSeq}`, file, previewUrl: URL.createObjectURL(file) };
      }),
    ]);
  }

  function removePending(key: string) {
    setPendingFiles((prev) => {
      const target = prev.find((p) => p.key === key);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.key !== key);
    });
  }

  function toggleRemoveExisting(id: string) {
    markDirty();
    setRemovedPhotoIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // ---- 저장 ----
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    if (date === '') {
      setError(PHRASES.form.dateRequired);
      return;
    }
    const filledPlaces = places
      .map((p) => ({ id: p.id, name: p.name.trim(), isPrimary: p.isPrimary }))
      .filter((p) => p.name !== '');
    // 대표로 지정한 장소의 이름이 비어 있으면 남은 첫 번째 장소를 대표 장소로 보낸다
    const primaryIndex = Math.max(0, filledPlaces.findIndex((p) => p.isPrimary));
    const finalPlaces = filledPlaces.map((p, i) =>
      p.id === undefined
        ? { name: p.name, isPrimary: i === primaryIndex }
        : { id: p.id, name: p.name, isPrimary: i === primaryIndex },
    );
    const primaryPlace = finalPlaces[primaryIndex];
    if (!primaryPlace) {
      setError(PHRASES.form.placeRequired);
      return;
    }

    // 입력창에 남아 있는 값도 함께 반영
    const finalAttendees = attendeeInput.trim() ? addUnique(attendees, attendeeInput.split(','), MAX_ATTENDEE_LEN) : attendees;
    const finalMenus = menuInput.trim() ? addUnique(menus, menuInput.split(/[,，]/), MAX_MENU_LEN) : menus;

    const input: GatheringInput = {
      metAt: time ? `${date}T${time.slice(0, 5)}` : date,
      endedAt: endTime ? endTime.slice(0, 5) : '',
      place: primaryPlace.name,
      places: finalPlaces,
      title: title.trim(),
      memo: memo.trim(),
      attendees: finalAttendees,
      menus: finalMenus,
    };

    setSaving(true);
    setError('');
    setProgressText(PHRASES.form.progressSaving);

    let saved: Gathering;
    try {
      saved = gathering ? await updateGathering(gathering.id, input) : await createGathering(input);
    } catch (err) {
      setSaving(false);
      setProgressText('');
      if (err instanceof ApiError && err.status === 401) {
        onError(err);
        return;
      }
      setError(err instanceof Error ? err.message : PHRASES.form.saveFailed);
      return;
    }

    const failures: string[] = [];

    // 삭제 표시한 기존 사진 삭제
    let photos = saved.photos;
    const toRemove = photos.filter((p) => removedPhotoIds.has(p.id));
    for (let i = 0; i < toRemove.length; i += 1) {
      const photo = toRemove[i];
      if (!photo) continue;
      setProgressText(PHRASES.form.progressDeletingPhoto(i + 1, toRemove.length));
      try {
        await deletePhoto(photo.id);
        photos = photos.filter((p) => p.id !== photo.id);
      } catch (err) {
        failures.push(err instanceof Error ? err.message : PHRASES.form.photoDeleteFailed);
      }
    }

    // 새 사진 순차 업로드
    const files = pendingFiles;
    let uploaded = 0;
    for (let i = 0; i < files.length; i += 1) {
      const pending = files[i];
      if (!pending) continue;
      setProgressText(PHRASES.form.progressUploading(i + 1, files.length, 0));
      try {
        const photo = await uploadPhoto(saved.id, pending.file, (ratio) =>
          setProgressText(PHRASES.form.progressUploading(i + 1, files.length, Math.round(ratio * 100))),
        );
        photos = [...photos, photo];
        uploaded += 1;
      } catch (err) {
        failures.push(err instanceof Error ? err.message : PHRASES.common.uploadFailed(pending.file.name));
      }
    }

    const result: Gathering = { ...saved, photos };
    const base = isEdit ? PHRASES.form.savedEdit : PHRASES.form.savedCreate;
    if (failures.length > 0) {
      onSaved(result, PHRASES.form.savedWithFailures(base, failures.length, failures[0] ?? ''), 'error');
    } else {
      onSaved(result, uploaded > 0 ? PHRASES.form.savedWithPhotos(base, uploaded) : base, 'success');
    }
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
      aria-labelledby="gathering-form-title"
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        className="animate-sheet-in flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-paper shadow-xl sm:max-h-[min(94dvh,calc(100dvh-2rem))] sm:rounded-3xl"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3.5 sm:px-6">
          <h2 id="gathering-form-title" className="min-w-0 truncate text-lg font-bold text-ink">
            {isEdit ? PHRASES.form.titleEdit : PHRASES.form.titleCreate}
          </h2>
          <div className="flex shrink-0 items-center gap-1">
            <ReportIssueButton
              onClick={() => onReportIssue(isEdit ? PHRASES.form.titleEdit : PHRASES.form.titleCreate)}
            />
            <button
              type="button"
              onClick={requestClose}
              disabled={saving}
              className="-mr-1 flex size-9 items-center justify-center rounded-full text-stone-500 transition hover:bg-stone-100 disabled:opacity-40"
              aria-label={PHRASES.common.close}
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        <div className="scrollbar-thin min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
        <fieldset disabled={saving} className="min-w-0 space-y-5">
          {/* 일시 */}
          <div className="space-y-3">
            <div className="min-w-0">
              <label htmlFor="gf-date" className={labelClass}>
                {PHRASES.form.dateLabel} <span className="text-accent-500">{PHRASES.common.required}</span>
              </label>
              <input
                id="gf-date"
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
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
              <div className="min-w-0">
                <label htmlFor="gf-time" className={labelClass}>
                  {PHRASES.form.metTimeLabel} <span className="text-xs font-normal text-stone-400">{PHRASES.common.optional}</span>
                </label>
                <div className="flex min-w-0 gap-1.5">
                  <input
                    id="gf-time"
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
                      aria-label={PHRASES.form.clearMetTime}
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </div>
              </div>
              <div className="min-w-0">
                <label htmlFor="gf-end-time" className={labelClass}>
                  {PHRASES.form.endTimeLabel} <span className="text-xs font-normal text-stone-400">{PHRASES.common.optional}</span>
                </label>
                <div className="flex min-w-0 gap-1.5">
                  <input
                    id="gf-end-time"
                    type="time"
                    value={endTime}
                    onChange={(e) => {
                      markDirty();
                      setEndTime(e.target.value);
                    }}
                    className={inputClass}
                  />
                  {endTime && (
                    <button
                      type="button"
                      onClick={() => {
                        markDirty();
                        setEndTime('');
                      }}
                      className="flex shrink-0 items-center justify-center rounded-xl border border-stone-300 bg-white px-2.5 text-stone-500 transition hover:bg-stone-100"
                      aria-label={PHRASES.form.clearEndTime}
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 장소 */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor={`gf-place-${places[0]?.key ?? ''}`} className="text-sm font-semibold text-stone-700">
                {PHRASES.form.placeLabel} <span className="text-accent-500">{PHRASES.common.required}</span>
              </label>
              {places.length > 1 && (
                <span className="text-xs text-stone-400">{PHRASES.form.placeCount(places.length, MAX_PLACES)}</span>
              )}
            </div>
            <ol ref={placeListRef} className="space-y-2">
              {places.map((p, index) => (
                <li key={p.key} className="flex min-w-0 items-center gap-1.5">
                  {places.length > 1 && (
                    <span
                      className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-50 text-xs font-bold text-accent-600"
                      aria-hidden="true"
                    >
                      {PHRASES.form.placeOrder(index + 1)}
                    </span>
                  )}
                  <input
                    id={`gf-place-${p.key}`}
                    type="text"
                    required={index === 0}
                    maxLength={MAX_PLACE_LEN}
                    value={p.name}
                    onChange={(e) => changePlace(p.key, e.target.value)}
                    placeholder={index === 0 ? PHRASES.form.placePlaceholder : PHRASES.form.placeMorePlaceholder}
                    aria-label={places.length > 1 ? PHRASES.form.placeInputLabel(index + 1) : undefined}
                    className={inputClass}
                  />
                  {places.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setPrimaryPlace(p.key)}
                      aria-pressed={p.isPrimary}
                      aria-label={PHRASES.form.primaryPlaceLabel(index + 1)}
                      className={`inline-flex h-10 shrink-0 items-center gap-0.5 rounded-xl border px-2 text-xs font-semibold transition ${
                        p.isPrimary
                          ? 'border-accent-500 bg-accent-500 text-white shadow-sm'
                          : 'border-stone-300 bg-white text-stone-500 hover:border-accent-300 hover:text-accent-600'
                      }`}
                    >
                      <Star className={`size-3.5 shrink-0 ${p.isPrimary ? 'fill-current' : ''}`} aria-hidden="true" />
                      {PHRASES.form.primaryPlace}
                    </button>
                  )}
                  {places.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removePlace(p.key)}
                      className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-stone-300 bg-white text-stone-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                      aria-label={PHRASES.form.placeRemoveLabel(index + 1)}
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </li>
              ))}
            </ol>
            <div className="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 flex-1 text-xs text-stone-400">
                {places.length > 1 ? `${PHRASES.form.placeHint} ${PHRASES.form.primaryPlaceHint}` : ''}
              </p>
              <button
                type="button"
                onClick={addPlace}
                disabled={places.length >= MAX_PLACES}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-accent-200 bg-accent-50 px-3 py-1.5 text-xs font-semibold text-accent-700 transition hover:bg-accent-100 disabled:opacity-50"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                {PHRASES.form.addPlace}
              </button>
            </div>
          </div>

          {/* 제목 */}
          <div>
            <label htmlFor="gf-title" className={labelClass}>
              {PHRASES.form.titleLabel} <span className="text-xs font-normal text-stone-400">{PHRASES.common.optional}</span>
            </label>
            <input
              id="gf-title"
              type="text"
              maxLength={80}
              value={title}
              onChange={(e) => {
                markDirty();
                setTitle(e.target.value);
              }}
              placeholder={PHRASES.form.titlePlaceholder}
              className={inputClass}
            />
          </div>

          {/* 참석자 */}
          <div>
            <p className={labelClass}>
              {PHRASES.form.attendeesLabel}{' '}
              <span className="text-xs font-normal text-stone-400">{PHRASES.common.countPeople(attendees.length)}</span>
            </p>
            {memberNames.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {memberNames.map((name) => {
                  const selected = attendees.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => toggleMember(name)}
                      aria-pressed={selected}
                      className={`inline-flex max-w-full items-center gap-1 rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                        selected
                          ? 'border-accent-500 bg-accent-500 text-white shadow-sm'
                          : 'border-stone-300 bg-white text-stone-600 hover:border-accent-300 hover:text-accent-600'
                      }`}
                    >
                      {selected && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                      <span className="truncate">{name}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {guestAttendees.length > 0 && (
              <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label={PHRASES.form.guestAttendees}>
                {guestAttendees.map((name) => (
                  <li
                    key={name}
                    className="inline-flex max-w-full items-center gap-1 rounded-full bg-stone-200/70 py-1 pr-1 pl-3 text-sm font-medium text-stone-700"
                  >
                    <span className="truncate">{name}</span>
                    <button
                      type="button"
                      onClick={() => removeAttendee(name)}
                      className="flex size-5 shrink-0 items-center justify-center rounded-full text-stone-500 hover:bg-stone-300"
                      aria-label={PHRASES.common.deleteLabel(name)}
                    >
                      <X className="size-3" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-2.5 flex min-w-0 gap-2">
              <input
                type="text"
                value={attendeeInput}
                maxLength={MAX_ATTENDEE_LEN}
                onChange={(e) => setAttendeeInput(e.target.value)}
                onKeyDown={handleGuestKeyDown}
                placeholder={PHRASES.form.guestPlaceholder}
                aria-label={PHRASES.form.guestInputLabel}
                className={inputClass}
              />
              <button
                type="button"
                onClick={addGuest}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-stone-300 bg-white px-3 text-sm font-medium text-stone-700 transition hover:bg-stone-100"
              >
                <UserPlus className="size-4" aria-hidden="true" />
                {PHRASES.common.add}
              </button>
            </div>
          </div>

          {/* 메뉴 */}
          <div>
            <label htmlFor="gf-menu" className={labelClass}>
              {PHRASES.form.menuLabel} <span className="text-xs font-normal text-stone-400">{PHRASES.form.menuHint}</span>
            </label>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-2.5 py-2 transition focus-within:border-accent-400 focus-within:ring-4 focus-within:ring-accent-100">
              {menus.map((menu) => (
                <span
                  key={menu}
                  className="inline-flex max-w-full items-center gap-1 rounded-md bg-accent-50 py-0.5 pr-0.5 pl-2 text-sm font-medium text-accent-700"
                >
                  <span className="truncate">#{menu}</span>
                  <button
                    type="button"
                    onClick={() => {
                      markDirty();
                      setMenus((prev) => prev.filter((m) => m !== menu));
                    }}
                    className="flex size-5 shrink-0 items-center justify-center rounded text-accent-500 hover:bg-accent-100"
                    aria-label={PHRASES.common.deleteLabel(menu)}
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
              <input
                id="gf-menu"
                type="text"
                value={menuInput}
                onChange={(e) => handleMenuChange(e.target.value)}
                onKeyDown={handleMenuKeyDown}
                onBlur={() => {
                  if (menuInput.trim()) {
                    commitMenus(menuInput);
                    setMenuInput('');
                  }
                }}
                placeholder={menus.length === 0 ? PHRASES.form.menuPlaceholderEmpty : PHRASES.form.menuPlaceholderMore}
                className="min-w-[8rem] flex-1 bg-transparent px-1 py-1 text-base text-ink outline-none placeholder:text-stone-400"
              />
            </div>
          </div>

          {/* 메모 */}
          <div>
            <label htmlFor="gf-memo" className={labelClass}>
              {PHRASES.form.memoLabel} <span className="text-xs font-normal text-stone-400">{PHRASES.common.optional}</span>
            </label>
            <textarea
              id="gf-memo"
              rows={4}
              maxLength={2000}
              value={memo}
              onChange={(e) => {
                markDirty();
                setMemo(e.target.value);
              }}
              placeholder={PHRASES.form.memoPlaceholder}
              className={`${inputClass} resize-y leading-relaxed`}
            />
            <p className="mt-1 text-right text-xs text-stone-400">{memo.length} / 2000</p>
          </div>

          {/* 사진 */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-stone-700">
                {PHRASES.form.photosLabel}{' '}
                <span className="text-xs font-normal text-stone-400">
                  {PHRASES.form.photoCount(existingPhotos.length - removedPhotoIds.size + pendingFiles.length)}
                </span>
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-full border border-accent-200 bg-accent-50 px-3 py-1.5 text-xs font-semibold text-accent-700 transition hover:bg-accent-100"
              >
                <ImagePlus className="size-3.5" aria-hidden="true" />
                {PHRASES.form.selectPhotos}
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

            {existingPhotos.length === 0 && pendingFiles.length === 0 ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-stone-300 bg-white py-6 text-sm text-stone-500 transition hover:border-accent-300 hover:text-accent-600"
              >
                <ImagePlus className="size-6" aria-hidden="true" />
                {PHRASES.form.photoPickHint}
                <span className="text-xs text-stone-400">{PHRASES.form.photoPickNote}</span>
              </button>
            ) : (
              <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 sm:gap-2">
                {existingPhotos.map((photo) => {
                  const removed = removedPhotoIds.has(photo.id);
                  return (
                    <li key={photo.id} className="relative aspect-square overflow-hidden rounded-xl bg-stone-200">
                      <img
                        src={getPhotoUrl(photo.id, 'thumb')}
                        alt={photo.originalName}
                        loading="lazy"
                        decoding="async"
                        className={`size-full object-cover transition ${removed ? 'opacity-30 grayscale' : ''}`}
                      />
                      {removed && (
                        <span className="absolute inset-x-0 bottom-0 bg-red-600/85 py-0.5 text-center text-[11px] font-semibold text-white">
                          {PHRASES.form.pendingDelete}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleRemoveExisting(photo.id)}
                        className={`absolute top-1 right-1 flex size-7 items-center justify-center rounded-full text-white backdrop-blur-sm transition ${
                          removed ? 'bg-stone-700/80 hover:bg-stone-800' : 'bg-black/55 hover:bg-red-600'
                        }`}
                        aria-label={removed ? PHRASES.form.undoDelete : PHRASES.form.deletePhoto}
                      >
                        {removed ? <Undo2 className="size-3.5" /> : <X className="size-3.5" />}
                      </button>
                    </li>
                  );
                })}
                {pendingFiles.map((pending) => (
                  <li key={pending.key} className="relative aspect-square overflow-hidden rounded-xl bg-stone-200">
                    <PendingPreview pending={pending} />
                    <span className="absolute bottom-1 left-1 rounded-md bg-accent-500/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      {PHRASES.form.newPhoto}
                    </span>
                    <button
                      type="button"
                      onClick={() => removePending(pending.key)}
                      className="absolute top-1 right-1 flex size-7 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition hover:bg-red-600"
                      aria-label={PHRASES.form.cancelSelection}
                    >
                      <X className="size-3.5" />
                    </button>
                  </li>
                ))}
                <li className="aspect-square">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex size-full items-center justify-center rounded-xl border-2 border-dashed border-stone-300 text-stone-400 transition hover:border-accent-300 hover:text-accent-500"
                    aria-label={PHRASES.form.addMorePhotos}
                  >
                    <Plus className="size-6" />
                  </button>
                </li>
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
          {saving ? (
            <p className="flex min-w-0 flex-1 items-center gap-2 text-sm text-stone-600" aria-live="polite">
              <LoaderCircle className="size-4 shrink-0 animate-spin text-accent-500" aria-hidden="true" />
              <span className="truncate">{progressText}</span>
            </p>
          ) : (
            <button
              type="button"
              onClick={requestClose}
              className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-600 transition hover:bg-stone-100"
            >
              {PHRASES.common.cancel}
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="ml-auto inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-600 disabled:opacity-60 sm:max-w-[12rem]"
          >
            {saving ? PHRASES.form.saving : isEdit ? PHRASES.form.submitEdit : PHRASES.form.submitCreate}
          </button>
        </div>
      </form>
    </div>
  );
}

function PendingPreview({ pending }: { pending: PendingFile }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="flex size-full flex-col items-center justify-center gap-1 p-1 text-stone-500">
        <ImageIcon className="size-5" aria-hidden="true" />
        <span className="w-full truncate text-center text-[10px]">{pending.file.name}</span>
      </div>
    );
  }
  return (
    <img
      src={pending.previewUrl}
      alt={pending.file.name}
      onError={() => setFailed(true)}
      className="size-full object-cover"
    />
  );
}
