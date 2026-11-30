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
import { PHRASES } from '../phrases';
import type { Me, Member } from '../types';
import AiIcon from './AiIcon';
import { ReportIssueButton } from './IssueReportModal';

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
  /** 헤더의 오류 신고 버튼을 눌렀을 때 */
  onReportIssue: (targetName: string) => void;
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
  onReportIssue,
}: SettingsModalProps) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const currentTabLabel = tab === 'account' || !me.isAdmin ? PHRASES.settings.tabAccount : PHRASES.settings.tabAdmin;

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
        <div className="shrink-0 border-b border-stone-200 bg-white px-4 pt-3.5 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <h2 id="settings-title" className="text-lg font-bold text-ink">
              {PHRASES.settings.title}
            </h2>
            <div className="flex shrink-0 items-center gap-1">
              <ReportIssueButton
                onClick={() => onReportIssue(PHRASES.issueReport.settingsTarget(currentTabLabel))}
              />
              <button
                type="button"
                onClick={onClose}
                className="-mr-1 flex size-9 items-center justify-center rounded-full text-stone-500 transition hover:bg-stone-100"
                aria-label={PHRASES.common.close}
              >
                <X className="size-5" />
              </button>
            </div>
          </div>
          {me.isAdmin && (
            <div className="mt-2 flex gap-1" role="tablist">
              {(
                [
                  ['account', PHRASES.settings.tabAccount],
                  ['admin', PHRASES.settings.tabAdmin],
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

        <div className="scrollbar-thin min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-5">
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
    if (current === '') return setError(PHRASES.settings.currentPasswordRequired);
    if (Array.from(next).length < 4) return setError(PHRASES.settings.newPasswordTooShort);
    if (next !== confirm) return setError(PHRASES.settings.passwordMismatch);
    if (next === current) return setError(PHRASES.settings.passwordSameAsCurrent);
    setSaving(true);
    try {
      await changeMyPassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      onToast(PHRASES.settings.passwordChanged);
    } catch (err) {
      if (isAuthError(err)) onError(err);
      else setError(errorMessage(err, PHRASES.settings.passwordChangeFailed));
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
            <p className="text-xs text-stone-500">{PHRASES.settings.loggedInMember}</p>
            <p className="flex items-center gap-1.5 font-bold text-ink">
              <span className="truncate">{me.name}</span>
              {me.isAdmin && (
                <span className="shrink-0 rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-semibold text-accent-600">
                  {PHRASES.common.admin}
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
          {PHRASES.settings.passwordTitle}
        </h3>
        <form onSubmit={handleSubmit} noValidate className="space-y-2.5">
          <input
            type="password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            autoComplete="current-password"
            placeholder={PHRASES.settings.currentPassword}
            aria-label={PHRASES.settings.currentPassword}
            className={inputClass}
            disabled={saving}
          />
          <input
            type="password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            autoComplete="new-password"
            placeholder={PHRASES.settings.newPasswordPlaceholder}
            aria-label={PHRASES.settings.newPassword}
            className={inputClass}
            disabled={saving}
          />
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="new-password"
            placeholder={PHRASES.settings.confirmPassword}
            aria-label={PHRASES.settings.confirmPassword}
            className={inputClass}
            disabled={saving}
          />
          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600" role="alert">
              {error}
            </p>
          )}
          <p className="text-xs leading-relaxed text-stone-400">
            {PHRASES.settings.passwordHint}
          </p>
          <div className="flex justify-end">
            <button type="submit" disabled={saving} className={primaryButton}>
              {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
              {PHRASES.settings.changePassword}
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
    if (Array.from(nickname.trim()).length > 30) return setError(PHRASES.settings.nicknameTooLong);
    setSaving(true);
    setError('');
    try {
      const saved = await updateMyProfile(nickname.trim(), birthday);
      setNickname(saved.nickname);
      setBirthday(saved.birthday);
      onToast(PHRASES.settings.profileSaved);
      await onMembersChanged();
    } catch (err) {
      handleFailure(err, PHRASES.settings.profileSaveFailed);
    } finally {
      setSaving(false);
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy) return;
    if (file.type !== '' && !file.type.startsWith('image/')) return setError(PHRASES.settings.imageOnly);
    setPhotoBusy(true);
    setError('');
    try {
      await uploadMyAvatar(file);
      onToast(PHRASES.settings.photoChanged);
      await onMembersChanged();
    } catch (err) {
      handleFailure(err, PHRASES.settings.photoChangeFailed);
    } finally {
      setPhotoBusy(false);
    }
  }

  async function handleRemovePhoto() {
    if (busy || !window.confirm(PHRASES.settings.deletePhotoConfirm)) return;
    setPhotoBusy(true);
    setError('');
    try {
      await deleteMyAvatar();
      onToast(PHRASES.settings.photoDeleted);
      await onMembersChanged();
    } catch (err) {
      handleFailure(err, PHRASES.settings.photoDeleteFailed);
    } finally {
      setPhotoBusy(false);
    }
  }

  return (
    <section className={cardClass}>
      <h3 className="mb-3 flex items-center gap-1.5 font-semibold text-ink">
        <UserRound className="size-4 text-accent-500" aria-hidden="true" />
        {PHRASES.settings.profileTitle}
      </h3>

      <div className="flex min-w-0 items-center gap-4">
        <div className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-100 text-accent-600 ring-1 ring-stone-200">
          {me.avatarId ? (
            <img src={getAvatarUrl(me.avatarId)} alt={PHRASES.settings.profilePhotoAlt} className="size-20 rounded-full object-cover" />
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
            {PHRASES.settings.changePhoto}
          </button>
          {me.avatarId && (
            <button
              type="button"
              onClick={() => void handleRemovePhoto()}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-60"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              {PHRASES.settings.deletePhoto}
            </button>
          )}
          <p className="w-full text-xs leading-relaxed text-stone-400">{PHRASES.settings.photoHint}</p>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => void handleFileChange(e)}
          aria-label={PHRASES.settings.selectProfilePhoto}
        />
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-3">
        <div>
          <label htmlFor="profile-nickname" className="mb-1.5 block text-sm font-semibold text-stone-700">
            {PHRASES.settings.nicknameLabel}
          </label>
          <input
            id="profile-nickname"
            type="text"
            value={nickname}
            maxLength={30}
            onChange={(e) => setNickname(e.target.value)}
            placeholder={PHRASES.settings.nicknamePlaceholder}
            className={inputClass}
            disabled={busy}
          />
        </div>
        <div>
          <label htmlFor="profile-birthday" className="mb-1.5 block text-sm font-semibold text-stone-700">
            {PHRASES.settings.birthdayLabel}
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
                {PHRASES.common.clear}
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
            {PHRASES.common.save}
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
        {PHRASES.admin.notice.before}{' '}
        <code className="rounded bg-amber-100 px-1 font-semibold">{PHRASES.admin.notice.defaultPassword}</code>
        {PHRASES.admin.notice.middle} <strong>{PHRASES.settings.tabAccount}</strong> {PHRASES.admin.notice.after}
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
    if (title === '') return setError(PHRASES.admin.appTitleRequired);
    setSaving(true);
    setError('');
    try {
      const saved = await updateAppTitle(title);
      setValue(saved);
      onAppTitleChange(saved);
      onToast(PHRASES.admin.appTitleChanged);
    } catch (err) {
      if (isAuthError(err)) onError(err);
      else setError(errorMessage(err, PHRASES.admin.appTitleChangeFailed));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={cardClass}>
      <h3 className="mb-3 font-semibold text-ink">{PHRASES.admin.appTitleLabel}</h3>
      <form onSubmit={handleSubmit} noValidate className="flex min-w-0 gap-2">
        <input
          type="text"
          value={value}
          maxLength={30}
          onChange={(e) => setValue(e.target.value)}
          placeholder={PHRASES.admin.appTitlePlaceholder}
          aria-label={PHRASES.admin.appTitleLabel}
          className={inputClass}
          disabled={saving}
        />
        <button type="submit" disabled={saving || value.trim() === appTitle} className={`${primaryButton} shrink-0`}>
          {saving ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
          {PHRASES.common.save}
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
    if (key === '') return setError(PHRASES.admin.geminiKeyRequired);
    void save(key, PHRASES.admin.geminiKeySaved, PHRASES.admin.geminiKeySaveFailed);
  }

  function handleRemove() {
    if (saving) return;
    if (!window.confirm(PHRASES.admin.geminiRemoveConfirm)) return;
    void save('', PHRASES.admin.geminiRemoved, PHRASES.admin.geminiRemoveFailed);
  }

  return (
    <section className={cardClass}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="flex min-w-0 items-center gap-1.5 font-semibold text-ink">
          <AiIcon className="size-4 shrink-0 text-accent-500" />
          {PHRASES.admin.geminiTitle}
        </h3>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            hasGeminiKey ? 'bg-emerald-100 text-emerald-700' : 'bg-stone-200 text-stone-600'
          }`}
        >
          {hasGeminiKey ? PHRASES.admin.geminiConnected : PHRASES.admin.geminiNotSet}
        </span>
      </div>
      <p className="mb-3 text-xs leading-relaxed text-stone-400">
        {PHRASES.admin.geminiNotice}
      </p>
      <form onSubmit={handleSubmit} noValidate className="flex min-w-0 gap-2">
        <input
          type="password"
          value={apiKey}
          maxLength={200}
          onChange={(e) => setApiKey(e.target.value)}
          autoComplete="new-password"
          placeholder={PHRASES.admin.geminiKeyPlaceholder}
          aria-label={PHRASES.admin.geminiKeyLabel}
          className={inputClass}
          disabled={saving}
        />
        <button type="submit" disabled={saving || apiKey.trim() === ''} className={`${primaryButton} shrink-0`}>
          {saving ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
          {PHRASES.common.save}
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
            {PHRASES.admin.geminiRemove}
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
        {PHRASES.admin.membersTitle}
        <span className="text-xs font-normal text-stone-400">
          {PHRASES.admin.memberCounts(activeCount, members.length)}
        </span>
      </h3>
      <p className="mb-3 text-xs text-stone-400">{PHRASES.admin.membersHint}</p>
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
    if (trimmed === '') return setError(PHRASES.admin.nameRequired);
    if (isMe && !isActive && !window.confirm(PHRASES.admin.deactivateSelfConfirm)) return;
    if (isMe && !isAdmin && !window.confirm(PHRASES.admin.revokeSelfAdminConfirm)) return;
    void run(
      async () => {
        await updateMember({ id: member.id, name: trimmed, isAdmin, isActive });
      },
      PHRASES.admin.memberSaved(trimmed),
      PHRASES.admin.memberSaveFailed,
    );
  }

  function handleReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (Array.from(resetPassword).length < 4) return setError(PHRASES.admin.newPasswordTooShort);
    if (!window.confirm(PHRASES.admin.resetConfirm(member.name))) return;
    void run(
      async () => {
        await updateMember({ id: member.id, password: resetPassword });
        setResetPassword('');
        setResetOpen(false);
      },
      PHRASES.admin.resetDone(member.name),
      PHRASES.admin.resetFailed,
    );
  }

  function handleDelete() {
    if (!window.confirm(PHRASES.admin.deleteConfirm(member.name))) return;
    void run(
      async () => {
        await deleteMember(member.id);
      },
      PHRASES.admin.deleted(member.name),
      PHRASES.admin.deleteFailed,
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
          aria-label={PHRASES.admin.memberNameLabel}
          disabled={busy}
          className="min-w-0 flex-1 basis-32 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base text-ink outline-none focus:border-accent-400 focus:ring-4 focus:ring-accent-100"
        />
        {isMe && (
          <span className="shrink-0 rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold text-white">{PHRASES.common.me}</span>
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
          {isAdmin ? PHRASES.admin.roleAdmin : PHRASES.admin.roleMember}
        </button>
        <button
          type="button"
          onClick={() => setIsActive((v) => !v)}
          disabled={busy}
          aria-pressed={isActive}
          className={toggleClass(isActive)}
        >
          {isActive ? PHRASES.admin.active : PHRASES.admin.inactive}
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
              {PHRASES.common.save}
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
            {PHRASES.admin.resetPassword}
          </button>
          {!isMe && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-60"
              aria-label={PHRASES.common.deleteLabel(member.name)}
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              {PHRASES.common.delete}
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
            placeholder={PHRASES.admin.resetPasswordPlaceholder}
            aria-label={PHRASES.admin.resetPasswordLabel}
            disabled={busy}
            className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base text-ink outline-none focus:border-accent-400 focus:ring-4 focus:ring-accent-100"
          />
          <button
            type="submit"
            disabled={busy}
            className="shrink-0 rounded-lg bg-ink px-3 py-2 text-xs font-semibold text-white transition hover:bg-stone-700 disabled:opacity-60"
          >
            {PHRASES.admin.resetSubmit}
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
    if (trimmed === '') return setError(PHRASES.admin.nameRequired);
    if (Array.from(password).length < 4) return setError(PHRASES.admin.initialPasswordTooShort);
    setSaving(true);
    setError('');
    try {
      const member = await createMember(trimmed, password, isAdmin);
      setName('');
      setPassword('');
      setIsAdmin(false);
      onToast(PHRASES.admin.added(member.name));
      await onMembersChanged();
    } catch (err) {
      if (isAuthError(err)) onError(err);
      else setError(errorMessage(err, PHRASES.admin.addFailed));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={cardClass}>
      <h3 className="mb-3 flex items-center gap-1.5 font-semibold text-ink">
        <UserPlus className="size-4 text-accent-500" aria-hidden="true" />
        {PHRASES.admin.addTitle}
      </h3>
      <form onSubmit={handleSubmit} noValidate className="space-y-2.5">
        <input
          type="text"
          value={name}
          maxLength={30}
          onChange={(e) => setName(e.target.value)}
          placeholder={PHRASES.admin.addNamePlaceholder}
          aria-label={PHRASES.admin.addNameLabel}
          className={inputClass}
          disabled={saving}
        />
        <input
          type="text"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="off"
          placeholder={PHRASES.admin.addPasswordPlaceholder}
          aria-label={PHRASES.admin.addPasswordLabel}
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
          {PHRASES.admin.grantAdmin}
        </label>
        {error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600" role="alert">
            {error}
          </p>
        )}
        <div className="flex justify-end">
          <button type="submit" disabled={saving} className={primaryButton}>
            {saving ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <UserPlus className="size-4" aria-hidden="true" />}
            {PHRASES.admin.addSubmit}
          </button>
        </div>
      </form>
    </section>
  );
}
