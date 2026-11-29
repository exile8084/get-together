import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Check, Image as ImageIcon, ImagePlus, LoaderCircle, Plus, Undo2, UserPlus, X } from 'lucide-react';
import { ApiError, MAX_ORIGINAL_BYTES, createGathering, deletePhoto, getPhotoUrl, updateGathering, uploadPhoto } from '../api';
import type { Gathering, GatheringInput, Member, Photo } from '../types';

interface GatheringFormModalProps {
  /** 수정할 모임 (없으면 새 모임 작성) */
  gathering: Gathering | null;
  members: Member[];
  onClose: () => void;
  onSaved: (gathering: Gathering, message: string, type: 'success' | 'error') => void;
  onError: (error: unknown) => void;
}

interface PendingFile {
  key: string;
  file: File;
  previewUrl: string;
}

const MAX_ATTENDEE_LEN = 30;
const MAX_MENU_LEN = 50;
const MAX_LIST_COUNT = 50;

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

export default function GatheringFormModal({ gathering, members, onClose, onSaved, onError }: GatheringFormModalProps) {
  const isEdit = gathering !== null;
  const initial = useMemo(() => splitMetAt(gathering?.metAt ?? ''), [gathering]);

  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [endTime, setEndTime] = useState(() =>
    /^\d{2}:\d{2}$/.test(gathering?.endedAt ?? '') ? (gathering?.endedAt ?? '') : '',
  );
  const [place, setPlace] = useState(gathering?.place ?? '');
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

  const memberNames = useMemo(() => members.filter((m) => m.isActive).map((m) => m.name), [members]);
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

  function markDirty() {
    if (!dirty) setDirty(true);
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
      setError(`25MB를 초과한 사진 ${tooLarge.length}장은 제외했습니다.`);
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
      setError('모임 날짜를 입력해 주세요.');
      return;
    }
    if (place.trim() === '') {
      setError('장소를 입력해 주세요.');
      return;
    }

    // 입력창에 남아 있는 값도 함께 반영
    const finalAttendees = attendeeInput.trim() ? addUnique(attendees, attendeeInput.split(','), MAX_ATTENDEE_LEN) : attendees;
    const finalMenus = menuInput.trim() ? addUnique(menus, menuInput.split(/[,，]/), MAX_MENU_LEN) : menus;

    const input: GatheringInput = {
      metAt: time ? `${date}T${time.slice(0, 5)}` : date,
      endedAt: endTime ? endTime.slice(0, 5) : '',
      place: place.trim(),
      title: title.trim(),
      memo: memo.trim(),
      attendees: finalAttendees,
      menus: finalMenus,
    };

    setSaving(true);
    setError('');
    setProgressText('모임을 저장하는 중...');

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
      setError(err instanceof Error ? err.message : '저장에 실패했습니다.');
      return;
    }

    const failures: string[] = [];

    // 삭제 표시한 기존 사진 삭제
    let photos = saved.photos;
    const toRemove = photos.filter((p) => removedPhotoIds.has(p.id));
    for (let i = 0; i < toRemove.length; i += 1) {
      const photo = toRemove[i];
      if (!photo) continue;
      setProgressText(`사진 삭제 중 (${i + 1}/${toRemove.length})`);
      try {
        await deletePhoto(photo.id);
        photos = photos.filter((p) => p.id !== photo.id);
      } catch (err) {
        failures.push(err instanceof Error ? err.message : '사진 삭제 실패');
      }
    }

    // 새 사진 순차 업로드
    const files = pendingFiles;
    let uploaded = 0;
    for (let i = 0; i < files.length; i += 1) {
      const pending = files[i];
      if (!pending) continue;
      setProgressText(`사진 업로드 중 (${i + 1}/${files.length}) 0%`);
      try {
        const photo = await uploadPhoto(saved.id, pending.file, (ratio) =>
          setProgressText(`사진 업로드 중 (${i + 1}/${files.length}) ${Math.round(ratio * 100)}%`),
        );
        photos = [...photos, photo];
        uploaded += 1;
      } catch (err) {
        failures.push(err instanceof Error ? err.message : `'${pending.file.name}' 업로드 실패`);
      }
    }

    const result: Gathering = { ...saved, photos };
    const base = isEdit ? '모임 기록을 수정했습니다.' : '새 모임을 기록했습니다.';
    if (failures.length > 0) {
      onSaved(result, `${base} 단, 사진 처리 ${failures.length}건 실패: ${failures[0]}`, 'error');
    } else {
      onSaved(result, uploaded > 0 ? `${base} (사진 ${uploaded}장 추가)` : base, 'success');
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
        className="animate-sheet-in flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-paper shadow-xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3.5 sm:px-6">
          <h2 id="gathering-form-title" className="text-lg font-bold text-ink">
            {isEdit ? '모임 기록 수정' : '새 모임 기록'}
          </h2>
          <button
            type="button"
            onClick={requestClose}
            disabled={saving}
            className="-mr-1 flex size-9 items-center justify-center rounded-full text-stone-500 transition hover:bg-stone-100 disabled:opacity-40"
            aria-label="닫기"
          >
            <X className="size-5" />
          </button>
        </div>

        <fieldset
          disabled={saving}
          className="scrollbar-thin min-w-0 flex-1 space-y-5 overflow-x-hidden overflow-y-auto px-4 py-4 sm:px-6 sm:py-5"
        >
          {/* 일시 */}
          <div className="space-y-3">
            <div className="min-w-0">
              <label htmlFor="gf-date" className={labelClass}>
                모임 날짜 <span className="text-accent-500">*</span>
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
                  만난 시간 <span className="text-xs font-normal text-stone-400">(선택)</span>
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
                      aria-label="만난 시간 지우기"
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </div>
              </div>
              <div className="min-w-0">
                <label htmlFor="gf-end-time" className={labelClass}>
                  헤어진 시간 <span className="text-xs font-normal text-stone-400">(선택)</span>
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
                      aria-label="헤어진 시간 지우기"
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
            <label htmlFor="gf-place" className={labelClass}>
              장소 <span className="text-accent-500">*</span>
            </label>
            <input
              id="gf-place"
              type="text"
              required
              maxLength={100}
              value={place}
              onChange={(e) => {
                markDirty();
                setPlace(e.target.value);
              }}
              placeholder="예: 강남역 00식당"
              className={inputClass}
            />
          </div>

          {/* 제목 */}
          <div>
            <label htmlFor="gf-title" className={labelClass}>
              모임 제목 <span className="text-xs font-normal text-stone-400">(선택)</span>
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
              placeholder="예: 연말 송년회"
              className={inputClass}
            />
          </div>

          {/* 참석자 */}
          <div>
            <p className={labelClass}>
              참석자 <span className="text-xs font-normal text-stone-400">{attendees.length}명</span>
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
              <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="게스트 참석자">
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
                      aria-label={`${name} 삭제`}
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
                placeholder="직접 이름 입력 (게스트 등)"
                aria-label="참석자 이름 직접 입력"
                className={inputClass}
              />
              <button
                type="button"
                onClick={addGuest}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-stone-300 bg-white px-3 text-sm font-medium text-stone-700 transition hover:bg-stone-100"
              >
                <UserPlus className="size-4" aria-hidden="true" />
                추가
              </button>
            </div>
          </div>

          {/* 메뉴 */}
          <div>
            <label htmlFor="gf-menu" className={labelClass}>
              먹은 메뉴 <span className="text-xs font-normal text-stone-400">(쉼표 또는 Enter로 추가)</span>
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
                    aria-label={`${menu} 삭제`}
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
                placeholder={menus.length === 0 ? '예: 삼겹살, 냉면, 하이볼' : '메뉴 추가'}
                className="min-w-[8rem] flex-1 bg-transparent px-1 py-1 text-base text-ink outline-none placeholder:text-stone-400"
              />
            </div>
          </div>

          {/* 메모 */}
          <div>
            <label htmlFor="gf-memo" className={labelClass}>
              메모 · 후기 <span className="text-xs font-normal text-stone-400">(선택)</span>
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
              placeholder="그날의 이야기, 기억하고 싶은 순간을 남겨보세요."
              className={`${inputClass} resize-y leading-relaxed`}
            />
            <p className="mt-1 text-right text-xs text-stone-400">{memo.length} / 2000</p>
          </div>

          {/* 사진 */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-stone-700">
                사진{' '}
                <span className="text-xs font-normal text-stone-400">
                  {existingPhotos.length - removedPhotoIds.size + pendingFiles.length}장
                </span>
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-full border border-accent-200 bg-accent-50 px-3 py-1.5 text-xs font-semibold text-accent-700 transition hover:bg-accent-100"
              >
                <ImagePlus className="size-3.5" aria-hidden="true" />
                사진 선택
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
                여러 장을 한 번에 선택할 수 있어요
                <span className="text-xs text-stone-400">원본 화질 그대로 저장됩니다 (장당 최대 25MB)</span>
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
                          삭제 예정
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleRemoveExisting(photo.id)}
                        className={`absolute top-1 right-1 flex size-7 items-center justify-center rounded-full text-white backdrop-blur-sm transition ${
                          removed ? 'bg-stone-700/80 hover:bg-stone-800' : 'bg-black/55 hover:bg-red-600'
                        }`}
                        aria-label={removed ? '삭제 취소' : '사진 삭제'}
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
                      새 사진
                    </span>
                    <button
                      type="button"
                      onClick={() => removePending(pending.key)}
                      className="absolute top-1 right-1 flex size-7 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition hover:bg-red-600"
                      aria-label="선택 취소"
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
                    aria-label="사진 더 추가"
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

        <div className="flex items-center gap-2 border-t border-stone-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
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
              취소
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="ml-auto inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-600 disabled:opacity-60 sm:max-w-[12rem]"
          >
            {saving ? '저장 중...' : isEdit ? '수정 완료' : '기록 저장'}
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
