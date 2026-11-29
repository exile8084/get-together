import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import {
  Camera,
  KeyRound,
  LoaderCircle,
  Save,
  Shield,
  ShieldAlert,
  Trash2,
  TriangleAlert,
  UserPlus,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import {
  ApiError,
  changeMyPassword,
  createMember,
  deleteMember,
  deleteMyAvatar,
  getAvatarUrl,
  updateAppTitle,
  updateGeminiKey,
  updateMember,
  updateMyProfile,
  uploadMyAvatar,
} from '../api';
import type { Me, Member } from '../types';
import AiIcon from './AiIcon';

interface SettingsModalProps {
  me: Me;
  appTitle: string;
  members: Member[];
  hasGeminiKey: boolean;
  /** 처음 열 때 보여줄 탭 (관리자 탭은 관리자에게만 표시) */
  initialTab?: Tab;
  onClose: () => void;
  onAppTitleChange: (title: string) => void;
  onGeminiKeyChange: (hasGeminiKey: boolean) => void;
  /** 멤버 변경 후 세션(멤버 목록)을 다시 불러온다 */
  onMembersChanged: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
  onError: (error: unknown) => void;
}

type Tab = 'account' | 'admin';

const inputClass =
  'w-full min-w-0 rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-base text-ink outline-none transition placeholder:text-stone-400 focus:border-accent-400 focus:ring-4 focus:ring-accent-100 disabled:bg-stone-100';
const primaryButton =
  'inline-flex items-center justify-center gap-1.5 rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-600 disabled:opacity-60';
const cardClass = 'rounded-2xl border border-stone-200/80 bg-white p-4 sm:p-5';

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export default function SettingsModal({
  me,
  appTitle,
  members,
  hasGeminiKey,
  initialTab = 'account',
  onClose,
  onAppTitleChange,
  onGeminiKeyChange,
  onMembersChanged,
  onToast,
  onError,
}: SettingsModalProps) {
  const [tab, setTab] = useState<Tab>(initialTab);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-stone-900/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="animate-sheet-in flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-paper shadow-xl sm:rounded-3xl">
        <div className="border-b border-stone-200 bg-white px-4 pt-3.5 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <h2 id="settings-title" className="text-lg font-bold text-ink">
              설정
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="-mr-1 flex size-9 items-center justify-center rounded-full text-stone-500 transition hover:bg-stone-100"
              aria-label="닫기"
            >
              <X className="size-5" />
            </button>
          </div>
          {me.isAdmin && (
            <div className="mt-2 flex gap-1" role="tablist">
              {(
                [
                  ['account', '내 계정'],
                  ['admin', '관리자 설정'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-semibold transition ${
                    tab === key
                      ? 'border-accent-500 text-accent-600'
                      : 'border-transparent text-stone-500 hover:text-stone-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {!me.isAdmin && <div className="h-3" />}
        </div>

        <div className="scrollbar-thin flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-5">
          {tab === 'account' || !me.isAdmin ? (
            <AccountSection me={me} onMembersChanged={onMembersChanged} onToast={onToast} onError={onError} />
          ) : (
            <>
              <AdminNotice />
              <AppTitleSection appTitle={appTitle} onAppTitleChange={onAppTitleChange} onToast={onToast} onError={onError} />
              <GeminiKeySection
                hasGeminiKey={hasGeminiKey}
                onGeminiKeyChange={onGeminiKeyChange}
                onToast={onToast}
                onError={onError}
              />
              <MemberListSection
                me={me}
                members={members}
                onMembersChanged={onMembersChanged}
                onToast={onToast}
                onError={onError}
              />
              <AddMemberSection onMembersChanged={onMembersChanged} onToast={onToast} onError={onError} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 내 계정
// ---------------------------------------------------------------------------

interface SectionCommonProps {
  onToast: (message: string, type?: 'success' | 'error') => void;
  onError: (error: unknown) => void;
}

function isAuthError(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 401 || err.status === 403);
}

function AccountSection({
  me,
  onMembersChanged,
  onToast,
  onError,
}: SectionCommonProps & { me: Me; onMembersChanged: () => Promise<void> }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError('');
    if (current === '') return setError('현재 비밀번호를 입력해 주세요.');
    if (Array.from(next).length < 4) return setError('새 비밀번호는 4자 이상이어야 합니다.');
    if (next !== confirm) return setError('새 비밀번호와 확인이 일치하지 않습니다.');
    if (next === current) return setError('현재 비밀번호와 다른 비밀번호를 입력해 주세요.');
    setSaving(true);
    try {
      await changeMyPassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      onToast('비밀번호를 변경했습니다.');
    } catch (err) {
      if (isAuthError(err)) onError(err);
      else setError(errorMessage(err, '비밀번호 변경에 실패했습니다.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <section className={cardClass}>
        <div className="flex items-center gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent-100 text-accent-600">
            <UserRound className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-stone-500">로그인한 멤버</p>
            <p className="flex items-center gap-1.5 font-bold text-ink">
              <span className="truncate">{me.name}</span>
              {me.isAdmin && (
                <span className="shrink-0 rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-semibold text-accent-600">
                  관리자
                </span>
              )}
            </p>
          </div>
        </div>
      </section>

      <ProfileSection me={me} onMembersChanged={onMembersChanged} onToast={onToast} onError={onError} />

      <section className={cardClass}>
        <h3 className="mb-3 flex items-center gap-1.5 font-semibold text-ink">
          <KeyRound className="size-4 text-accent-500" aria-hidden="true" />
          비밀번호 변경
        </h3>
        <form onSubmit={handleSubmit} noValidate className="space-y-2.5">
          <input
            type="password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            autoComplete="current-password"
            placeholder="현재 비밀번호"
            aria-label="현재 비밀번호"
            className={inputClass}
            disabled={saving}
          />
          <input
            type="password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            autoComplete="new-password"
            placeholder="새 비밀번호 (4자 이상)"
            aria-label="새 비밀번호"
            className={inputClass}
            disabled={saving}
          />
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="new-password"
            placeholder="새 비밀번호 확인"
            aria-label="새 비밀번호 확인"
            className={inputClass}
            disabled={saving}
          />
          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600" role="alert">
              {error}
            </p>
          )}
          <p className="text-xs leading-relaxed text-stone-400">
            비밀번호는 로그인 시 멤버를 구분하는 용도로 쓰이므로 다른 멤버와 겹치지 않아야 합니다.
          </p>
          <div className="flex justify-end">
            <button type="submit" disabled={saving} className={primaryButton}>
              {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
              변경하기
            </button>
          </div>
        </form>
      </section>
    </>
  );
}

function todayString(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function ProfileSection({
  me,
  onMembersChanged,
  onToast,
  onError,
}: SectionCommonProps & { me: Me; onMembersChanged: () => Promise<void> }) {
  const [nickname, setNickname] = useState(me.nickname);
  const [birthday, setBirthday] = useState(me.birthday);
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const changed = nickname.trim() !== me.nickname || birthday !== me.birthday;
  const busy = saving || photoBusy;

  function handleFailure(err: unknown, fallback: string) {
    if (isAuthError(err)) onError(err);
    else setError(errorMessage(err, fallback));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !changed) return;
    if (Array.from(nickname.trim()).length > 30) return setError('닉네임은 30자 이하로 입력해 주세요.');
    setSaving(true);
    setError('');
    try {
      const saved = await updateMyProfile(nickname.trim(), birthday);
      setNickname(saved.nickname);
      setBirthday(saved.birthday);
      onToast('프로필을 저장했습니다.');
      await onMembersChanged();
    } catch (err) {
      handleFailure(err, '프로필 저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy) return;
    if (file.type !== '' && !file.type.startsWith('image/')) return setError('이미지 파일만 선택할 수 있습니다.');
    setPhotoBusy(true);
    setError('');
    try {
      await uploadMyAvatar(file);
      onToast('프로필 사진을 변경했습니다.');
      await onMembersChanged();
    } catch (err) {
      handleFailure(err, '프로필 사진 변경에 실패했습니다.');
    } finally {
      setPhotoBusy(false);
    }
  }

  async function handleRemovePhoto() {
    if (busy || !window.confirm('프로필 사진을 삭제할까요?')) return;
    setPhotoBusy(true);
    setError('');
    try {
      await deleteMyAvatar();
      onToast('프로필 사진을 삭제했습니다.');
      await onMembersChanged();
    } catch (err) {
      handleFailure(err, '프로필 사진 삭제에 실패했습니다.');
    } finally {
      setPhotoBusy(false);
    }
  }

  return (
    <section className={cardClass}>
      <h3 className="mb-3 flex items-center gap-1.5 font-semibold text-ink">
        <UserRound className="size-4 text-accent-500" aria-hidden="true" />
        내 프로필
      </h3>

      <div className="flex min-w-0 items-center gap-4">
        <div className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-100 text-accent-600 ring-1 ring-stone-200">
          {me.avatarId ? (
            <img src={getAvatarUrl(me.avatarId)} alt="내 프로필 사진" className="size-20 rounded-full object-cover" />
          ) : (
            <UserRound className="size-9" aria-hidden="true" />
          )}
          {photoBusy && (
            <span className="absolute inset-0 flex items-center justify-center bg-white/70">
              <LoaderCircle className="size-6 animate-spin text-accent-500" aria-hidden="true" />
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-600 transition hover:bg-stone-100 disabled:opacity-60"
          >
            <Camera className="size-3.5" aria-hidden="true" />
            사진 변경
          </button>
          {me.avatarId && (
            <button
              type="button"
              onClick={() => void handleRemovePhoto()}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-60"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              사진 삭제
            </button>
          )}
          <p className="w-full text-xs leading-relaxed text-stone-400">사진은 가운데를 정사각형으로 잘라 저장해요.</p>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => void handleFileChange(e)}
          aria-label="프로필 사진 선택"
        />
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-3">
        <div>
          <label htmlFor="profile-nickname" className="mb-1.5 block text-sm font-semibold text-stone-700">
            닉네임
          </label>
          <input
            id="profile-nickname"
            type="text"
            value={nickname}
            maxLength={30}
            onChange={(e) => setNickname(e.target.value)}
            placeholder="별명이나 애칭 (선택)"
            className={inputClass}
            disabled={busy}
          />
        </div>
        <div>
          <label htmlFor="profile-birthday" className="mb-1.5 block text-sm font-semibold text-stone-700">
            생일
          </label>
          <div className="flex min-w-0 gap-2">
            <input
              id="profile-birthday"
              type="date"
              value={birthday}
              min="1900-01-01"
              max={todayString()}
              onChange={(e) => setBirthday(e.target.value)}
              className={`${inputClass} appearance-none`}
              disabled={busy}
            />
            {birthday && (
              <button
                type="button"
                onClick={() => setBirthday('')}
                disabled={busy}
                className="shrink-0 rounded-xl border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-600 transition hover:bg-stone-100 disabled:opacity-60"
              >
                지우기
              </button>
            )}
          </div>
        </div>
        {error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600" role="alert">
            {error}
          </p>
        )}
        <div className="flex justify-end">
          <button type="submit" disabled={busy || !changed} className={primaryButton}>
            {saving ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
            저장
          </button>
        </div>
      </form>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 관리자 설정
// ---------------------------------------------------------------------------

function AdminNotice() {
  return (
    <div className="flex gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-sm leading-relaxed text-amber-800">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p className="min-w-0">
        처음 설치 시 기본 관리자 비밀번호는 <code className="rounded bg-amber-100 px-1 font-semibold">admin1234</code>
        입니다. 아직 바꾸지 않았다면 <strong>내 계정</strong> 탭에서 꼭 변경해 주세요.
      </p>
    </div>
  );
}

function AppTitleSection({
  appTitle,
  onAppTitleChange,
  onToast,
  onError,
}: SectionCommonProps & { appTitle: string; onAppTitleChange: (title: string) => void }) {
  const [value, setValue] = useState(appTitle);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const title = value.trim();
    if (title === '') return setError('앱 제목을 입력해 주세요.');
    setSaving(true);
    setError('');
    try {
      const saved = await updateAppTitle(title);
      setValue(saved);
      onAppTitleChange(saved);
      onToast('앱 제목을 변경했습니다.');
    } catch (err) {
      if (isAuthError(err)) onError(err);
      else setError(errorMessage(err, '앱 제목 변경에 실패했습니다.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={cardClass}>
      <h3 className="mb-3 font-semibold text-ink">앱 제목</h3>
      <form onSubmit={handleSubmit} noValidate className="flex min-w-0 gap-2">
        <input
          type="text"
          value={value}
          maxLength={30}
          onChange={(e) => setValue(e.target.value)}
          placeholder="예: 우리들의 모임"
          aria-label="앱 제목"
          className={inputClass}
          disabled={saving}
        />
        <button type="submit" disabled={saving || value.trim() === appTitle} className={`${primaryButton} shrink-0`}>
          {saving ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
          저장
        </button>
      </form>
      {error && (
        <p className="mt-2.5 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function GeminiKeySection({
  hasGeminiKey,
  onGeminiKeyChange,
  onToast,
  onError,
}: SectionCommonProps & { hasGeminiKey: boolean; onGeminiKeyChange: (hasGeminiKey: boolean) => void }) {
  const [apiKey, setApiKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save(value: string, success: string, fallback: string) {
    setSaving(true);
    setError('');
    try {
      onGeminiKeyChange(await updateGeminiKey(value));
      setApiKey('');
      onToast(success);
    } catch (err) {
      if (isAuthError(err)) onError(err);
      else setError(errorMessage(err, fallback));
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const key = apiKey.trim();
    if (key === '') return setError('API 키를 입력해 주세요.');
    void save(key, 'Gemini API 키를 저장했습니다.', 'API 키 저장에 실패했습니다.');
  }

  function handleRemove() {
    if (saving) return;
    if (!window.confirm('Gemini 연동을 해제할까요?\n저장된 API 키가 삭제되고 AI 채팅을 사용할 수 없게 됩니다.')) return;
    void save('', 'Gemini 연동을 해제했습니다.', '연동 해제에 실패했습니다.');
  }

  return (
    <section className={cardClass}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="flex min-w-0 items-center gap-1.5 font-semibold text-ink">
          <AiIcon className="size-4 shrink-0 text-accent-500" />
          Gemini AI 채팅
        </h3>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            hasGeminiKey ? 'bg-emerald-100 text-emerald-700' : 'bg-stone-200 text-stone-600'
          }`}
        >
          {hasGeminiKey ? '연동됨' : '미설정'}
        </span>
      </div>
      <p className="mb-3 text-xs leading-relaxed text-stone-400">
        저장한 API 키는 다시 표시되지 않습니다. AI 채팅을 사용하면 질문과 모임 기록이 Google Gemini API로 전송됩니다.
      </p>
      <form onSubmit={handleSubmit} noValidate className="flex min-w-0 gap-2">
        <input
          type="password"
          value={apiKey}
          maxLength={200}
          onChange={(e) => setApiKey(e.target.value)}
          autoComplete="new-password"
          placeholder="AIza..."
          aria-label="Gemini API 키"
          className={inputClass}
          disabled={saving}
        />
        <button type="submit" disabled={saving || apiKey.trim() === ''} className={`${primaryButton} shrink-0`}>
          {saving ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
          저장
        </button>
      </form>
      {error && (
        <p className="mt-2.5 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      {hasGeminiKey && (
        <div className="mt-2.5 flex justify-end">
          <button
            type="button"
            onClick={handleRemove}
            disabled={saving}
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-60"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            연동 해제
          </button>
        </div>
      )}
    </section>
  );
}

function MemberListSection({
  me,
  members,
  onMembersChanged,
  onToast,
  onError,
}: SectionCommonProps & { me: Me; members: Member[]; onMembersChanged: () => Promise<void> }) {
  const activeCount = members.filter((m) => m.isActive).length;
  return (
    <section className={cardClass}>
      <h3 className="mb-1 flex items-center gap-1.5 font-semibold text-ink">
        <Users className="size-4 text-accent-500" aria-hidden="true" />
        멤버 관리
        <span className="text-xs font-normal text-stone-400">
          활성 {activeCount}명 / 전체 {members.length}명
        </span>
      </h3>
      <p className="mb-3 text-xs text-stone-400">이름·권한·활성 상태를 바꾼 뒤 저장을 눌러 주세요.</p>
      <ul className="space-y-2.5">
        {members.map((member) => (
          <MemberRow
            key={`${member.id}-${member.name}-${member.isAdmin}-${member.isActive}`}
            me={me}
            member={member}
            onMembersChanged={onMembersChanged}
            onToast={onToast}
            onError={onError}
          />
        ))}
      </ul>
    </section>
  );
}

function MemberRow({
  me,
  member,
  onMembersChanged,
  onToast,
  onError,
}: SectionCommonProps & { me: Me; member: Member; onMembersChanged: () => Promise<void> }) {
  const [name, setName] = useState(member.name);
  const [isAdmin, setIsAdmin] = useState(member.isAdmin);
  const [isActive, setIsActive] = useState(member.isActive);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetPassword, setResetPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isMe = member.id === me.id;
  const changed = name.trim() !== member.name || isAdmin !== member.isAdmin || isActive !== member.isActive;

  async function run(action: () => Promise<void>, success: string, fallback: string) {
    setBusy(true);
    setError('');
    try {
      await action();
      onToast(success);
      await onMembersChanged();
    } catch (err) {
      if (isAuthError(err)) onError(err);
      else setError(errorMessage(err, fallback));
    } finally {
      setBusy(false);
    }
  }

  function handleSave() {
    const trimmed = name.trim();
    if (trimmed === '') return setError('이름을 입력해 주세요.');
    if (isMe && !isActive && !window.confirm('본인 계정을 비활성화하면 즉시 로그아웃됩니다. 계속할까요?')) return;
    if (isMe && !isAdmin && !window.confirm('본인의 관리자 권한을 해제하면 관리자 설정을 더 이상 사용할 수 없습니다. 계속할까요?')) return;
    void run(
      async () => {
        await updateMember({ id: member.id, name: trimmed, isAdmin, isActive });
      },
      `'${trimmed}' 멤버 정보를 저장했습니다.`,
      '멤버 정보 저장에 실패했습니다.',
    );
  }

  function handleReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (Array.from(resetPassword).length < 4) return setError('새 비밀번호는 4자 이상이어야 합니다.');
    if (!window.confirm(`'${member.name}' 멤버의 비밀번호를 초기화할까요?\n기존 로그인 세션은 모두 해제됩니다.`)) return;
    void run(
      async () => {
        await updateMember({ id: member.id, password: resetPassword });
        setResetPassword('');
        setResetOpen(false);
      },
      `'${member.name}' 멤버의 비밀번호를 초기화했습니다.`,
      '비밀번호 초기화에 실패했습니다.',
    );
  }

  function handleDelete() {
    if (
      !window.confirm(
        `'${member.name}' 멤버를 삭제할까요?\n기존 모임 기록의 참석자 이름은 그대로 유지됩니다.`,
      )
    )
      return;
    void run(
      async () => {
        await deleteMember(member.id);
      },
      `'${member.name}' 멤버를 삭제했습니다.`,
      '멤버 삭제에 실패했습니다.',
    );
  }

  const toggleClass = (on: boolean) =>
    `inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
      on ? 'border-accent-500 bg-accent-500 text-white' : 'border-stone-300 bg-white text-stone-500 hover:bg-stone-50'
    }`;

  return (
    <li className={`rounded-xl border p-3 ${member.isActive ? 'border-stone-200 bg-stone-50/60' : 'border-stone-200 bg-stone-100/80'}`}>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <input
          type="text"
          value={name}
          maxLength={30}
          onChange={(e) => setName(e.target.value)}
          aria-label="멤버 이름"
          disabled={busy}
          className="min-w-0 flex-1 basis-32 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base text-ink outline-none focus:border-accent-400 focus:ring-4 focus:ring-accent-100"
        />
        {isMe && (
          <span className="shrink-0 rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold text-white">나</span>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setIsAdmin((v) => !v)}
          disabled={busy}
          aria-pressed={isAdmin}
          className={toggleClass(isAdmin)}
        >
          {isAdmin ? <Shield className="size-3.5" aria-hidden="true" /> : <ShieldAlert className="size-3.5" aria-hidden="true" />}
          {isAdmin ? '관리자' : '일반 멤버'}
        </button>
        <button
          type="button"
          onClick={() => setIsActive((v) => !v)}
          disabled={busy}
          aria-pressed={isActive}
          className={toggleClass(isActive)}
        >
          {isActive ? '활성' : '비활성'}
        </button>

        <div className="ml-auto flex flex-wrap gap-1.5">
          {changed && (
            <button
              type="button"
              onClick={handleSave}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-lg bg-accent-500 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-accent-600 disabled:opacity-60"
            >
              {busy ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : <Save className="size-3.5" aria-hidden="true" />}
              저장
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setResetOpen((v) => !v);
              setError('');
            }}
            disabled={busy}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-600 transition hover:bg-stone-100 disabled:opacity-60"
          >
            <KeyRound className="size-3.5" aria-hidden="true" />
            비밀번호 초기화
          </button>
          {!isMe && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-60"
              aria-label={`${member.name} 삭제`}
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              삭제
            </button>
          )}
        </div>
      </div>

      {resetOpen && (
        <form onSubmit={handleReset} noValidate className="mt-2.5 flex min-w-0 gap-2">
          <input
            type="text"
            value={resetPassword}
            onChange={(e) => setResetPassword(e.target.value)}
            autoComplete="off"
            placeholder="새 비밀번호 (4자 이상)"
            aria-label="새 비밀번호"
            disabled={busy}
            className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base text-ink outline-none focus:border-accent-400 focus:ring-4 focus:ring-accent-100"
          />
          <button
            type="submit"
            disabled={busy}
            className="shrink-0 rounded-lg bg-ink px-3 py-2 text-xs font-semibold text-white transition hover:bg-stone-700 disabled:opacity-60"
          >
            초기화
          </button>
        </form>
      )}

      {error && (
        <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

function AddMemberSection({ onMembersChanged, onToast, onError }: SectionCommonProps & { onMembersChanged: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const trimmed = name.trim();
    if (trimmed === '') return setError('이름을 입력해 주세요.');
    if (Array.from(password).length < 4) return setError('초기 비밀번호는 4자 이상이어야 합니다.');
    setSaving(true);
    setError('');
    try {
      const member = await createMember(trimmed, password, isAdmin);
      setName('');
      setPassword('');
      setIsAdmin(false);
      onToast(`'${member.name}' 멤버를 추가했습니다.`);
      await onMembersChanged();
    } catch (err) {
      if (isAuthError(err)) onError(err);
      else setError(errorMessage(err, '멤버 추가에 실패했습니다.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={cardClass}>
      <h3 className="mb-3 flex items-center gap-1.5 font-semibold text-ink">
        <UserPlus className="size-4 text-accent-500" aria-hidden="true" />
        새 멤버 추가
      </h3>
      <form onSubmit={handleSubmit} noValidate className="space-y-2.5">
        <input
          type="text"
          value={name}
          maxLength={30}
          onChange={(e) => setName(e.target.value)}
          placeholder="이름"
          aria-label="새 멤버 이름"
          className={inputClass}
          disabled={saving}
        />
        <input
          type="text"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="off"
          placeholder="초기 비밀번호 (4자 이상, 다른 멤버와 중복 불가)"
          aria-label="초기 비밀번호"
          className={inputClass}
          disabled={saving}
        />
        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input
            type="checkbox"
            checked={isAdmin}
            onChange={(e) => setIsAdmin(e.target.checked)}
            disabled={saving}
            className="size-4 accent-accent-500"
          />
          관리자 권한 부여
        </label>
        {error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600" role="alert">
            {error}
          </p>
        )}
        <div className="flex justify-end">
          <button type="submit" disabled={saving} className={primaryButton}>
            {saving ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <UserPlus className="size-4" aria-hidden="true" />}
            멤버 추가
          </button>
        </div>
      </form>
    </section>
  );
}
