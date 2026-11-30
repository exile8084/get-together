import { useEffect, useMemo } from 'react';
import { UserRound, X } from 'lucide-react';
import { getAvatarUrl } from '../api';
import { PHRASES } from '../phrases';
import type { Gathering, Me, Member } from '../types';
import { ReportIssueButton } from './IssueReportModal';

/** `YYYY-MM-DD` → `M월 D일` (형식이 다르면 빈 문자열) */
function formatBirthday(birthday: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(birthday);
  return m ? PHRASES.memberList.birthdayDate(Number(m[1]), Number(m[2])) : '';
}

interface MemberListModalProps {
  me: Me;
  members: Member[];
  gatherings: Gathering[];
  onClose: () => void;
  /** 헤더의 오류 신고 버튼을 눌렀을 때 */
  onReportIssue: (targetName: string) => void;
}

export default function MemberListModal({ me, members, gatherings, onClose, onReportIssue }: MemberListModalProps) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const activeMembers = useMemo(
    () => members.filter((m) => m.isActive).sort((a, b) => a.name.localeCompare(b.name, 'ko')),
    [members],
  );

  const attendCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of gatherings) {
      for (const name of g.attendees) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return counts;
  }, [gatherings]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-stone-900/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="member-list-title"
    >
      <div className="animate-sheet-in flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-paper shadow-xl sm:rounded-3xl">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3.5 sm:px-6">
          <h2 id="member-list-title" className="flex min-w-0 items-baseline gap-2 text-lg font-bold text-ink">
            {PHRASES.memberList.title}
            <span className="text-xs font-medium text-stone-400">{PHRASES.common.countPeople(activeMembers.length)}</span>
          </h2>
          <div className="flex shrink-0 items-center gap-1">
            <ReportIssueButton onClick={() => onReportIssue(PHRASES.memberList.title)} />
            <button
              type="button"
              onClick={onClose}
              className="-mr-1 flex size-9 shrink-0 items-center justify-center rounded-full text-stone-500 transition hover:bg-stone-100"
              aria-label={PHRASES.common.close}
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        <div className="scrollbar-thin min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-5">
          <ul className="space-y-2.5">
            {activeMembers.map((member) => (
              <li key={member.id}>
                <div className="flex w-full min-w-0 items-center gap-3 rounded-2xl border border-stone-200/80 bg-white p-3 sm:px-4">
                  <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-100 text-accent-600">
                    {member.avatarId ? (
                      <img
                        src={getAvatarUrl(member.avatarId)}
                        alt=""
                        loading="lazy"
                        className="size-10 rounded-full object-cover"
                      />
                    ) : (
                      <UserRound className="size-5" aria-hidden="true" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="min-w-0 truncate font-bold text-ink">{member.name}</span>
                      {member.nickname && (
                        <span className="min-w-0 shrink-[2] truncate text-sm text-stone-500">({member.nickname})</span>
                      )}
                      {member.id === me.id && (
                        <span className="shrink-0 rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold text-white">
                          {PHRASES.common.me}
                        </span>
                      )}
                      {member.isAdmin && (
                        <span className="shrink-0 rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-semibold text-accent-600">
                          {PHRASES.common.admin}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-stone-500">
                      {PHRASES.memberList.attendCount(attendCounts.get(member.name) ?? 0)}
                      {formatBirthday(member.birthday) && ` · ${PHRASES.memberList.birthday(formatBirthday(member.birthday))}`}
                    </span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
